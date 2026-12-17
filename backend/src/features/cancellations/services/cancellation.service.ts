import crypto from 'node:crypto';
import type { Request } from 'express';
import mongoose from 'mongoose';
import type { AuthorizedSubject } from '../../../authorization/types/authorization.types';
import { recordSecurityAuditEvent } from '../../../authorization/utils/authorization.utils';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { UserModel } from '../../../modules/users/models/user.model';
import { ApiError } from '../../../utils/api-error.util';
import { buildPaginationMeta } from '../../../utils/pagination.util';
import { ShipmentModel } from '../../admin-orders/models/shipment.model';
import { notificationService } from '../../notifications/services/notification.service';
import { OrderModel, type IOrderDocument } from '../../orders/models/order.model';
import { OrderRepository } from '../../orders/repositories/order.repository';
import { orderInventoryService } from '../../orders/services/order-inventory.service';
import { executeWithOptionalTransaction } from '../../orders/utils/transaction.util';
import type { PaymentGatewayProvider } from '../../payments/providers/payment-provider.interface';
import { PaymentRepository } from '../../payments/repositories/payment.repository';
import { couponRedemptionService } from '../../promotions/services/coupon-redemption.service';
import { refundService } from '../../refunds/services/refund.service';
import {
  computeOrderItemNetPaidPaise,
  computeProportionalRefundForItemUnits,
} from '../../returns/services/return-eligibility.service';
import { returnPolicyService } from '../../returns/services/return-policy.service';
import {
  CancellationRequestModel,
  mapCancellationRequestToDto,
  type ICancellationItemSubdoc,
  type ICancellationRequestDocument,
} from '../models/cancellation-request.model';
import type {
  AdminCancellationsListResponseDto,
  CancellationRequestDto,
  CancellationRequestStatus,
} from '../types/cancellation.types';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function generateCancellationNumber(): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randomPart = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `CAN-${datePart}-${randomPart}`;
}

export class CancellationService {
  constructor(
    private readonly orderRepository: OrderRepository = new OrderRepository(),
    private readonly paymentRepository: PaymentRepository = new PaymentRepository(),
  ) {}

  private async findCustomerOrder(
    customerId: string,
    orderIdentifier: string,
  ): Promise<IOrderDocument> {
    const trimmed = orderIdentifier.trim();
    const filter = mongoose.isValidObjectId(trimmed)
      ? { _id: new mongoose.Types.ObjectId(trimmed), user: new mongoose.Types.ObjectId(customerId) }
      : { orderNumber: trimmed.toUpperCase(), user: new mongoose.Types.ObjectId(customerId) };
    const order = await OrderModel.findOne(filter).exec();
    if (!order) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Order not found for your account');
    }
    return order;
  }

  private async findCancellationByIdOrNumber(
    identifier: string,
  ): Promise<ICancellationRequestDocument | null> {
    const trimmed = identifier.trim();
    if (!trimmed) return null;
    if (mongoose.isValidObjectId(trimmed)) {
      return CancellationRequestModel.findById(trimmed).exec();
    }
    return CancellationRequestModel.findOne({
      cancellationNumber: trimmed.toUpperCase(),
    }).exec();
  }

  private async hydrateDto(doc: ICancellationRequestDocument): Promise<CancellationRequestDto> {
    const customer = await UserModel.findById(doc.customer)
      .select('firstName lastName email')
      .lean();
    return mapCancellationRequestToDto(doc, {
      name: customer
        ? `${customer.firstName} ${customer.lastName}`.trim() || customer.email
        : 'Customer',
      email: customer?.email ?? '',
    });
  }

  private async computeUnavailableQtyByOrderItem(
    order: IOrderDocument,
  ): Promise<Map<string, number>> {
    const unavailable = new Map<string, number>();

    // Shipped / packed / delivered shipment items cannot be cancelled
    const activeShipments = await ShipmentModel.find({
      order: order._id,
      status: { $nin: ['cancelled', 'returned_to_sender', 'pending'] },
    })
      .select('items status')
      .lean();

    for (const shipment of activeShipments) {
      if (
        [
          'ready_to_ship',
          'packed',
          'shipped',
          'in_transit',
          'out_for_delivery',
          'delivered',
        ].includes(shipment.status)
      ) {
        for (const sItem of shipment.items ?? []) {
          const key = sItem.orderItemId.toString();
          unavailable.set(key, (unavailable.get(key) ?? 0) + sItem.quantity);
        }
      }
    }

    // Existing pending_review or approved cancellation requests already claim those units
    const existingCancellations = await CancellationRequestModel.find({
      order: order._id,
      status: { $in: ['pending_review', 'approved'] },
    })
      .select('items')
      .lean();

    for (const reqDoc of existingCancellations) {
      for (const cItem of reqDoc.items ?? []) {
        const key = cItem.orderItemId.toString();
        unavailable.set(key, (unavailable.get(key) ?? 0) + cItem.requestedQuantity);
      }
    }

    return unavailable;
  }

  public async requestCustomerCancellation(
    actor: AuthorizedSubject,
    orderIdentifier: string,
    input: {
      readonly reason: string;
      readonly items: ReadonlyArray<{
        readonly orderItemId: string;
        readonly quantity: number;
      }> | null;
    },
    req: Request,
  ): Promise<CancellationRequestDto> {
    const order = await this.findCustomerOrder(actor.id, orderIdentifier);

    if (
      order.fulfillmentStatus === 'cancelled' ||
      order.fulfillmentStatus === 'delivered' ||
      order.fulfillmentStatus === 'return_requested' ||
      order.fulfillmentStatus === 'returned'
    ) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        `Orders in "${order.fulfillmentStatus}" status cannot be cancelled.`,
      );
    }

    if (
      order.fulfillmentStatus === 'shipped' ||
      order.fulfillmentStatus === 'out_for_delivery' ||
      order.fulfillmentStatus === 'packed'
    ) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        `Order ${order.orderNumber} is already "${order.fulfillmentStatus}" and is ineligible for cancellation.`,
      );
    }

    const unavailableMap = await this.computeUnavailableQtyByOrderItem(order);

    const requestedTargets =
      input.items && input.items.length > 0
        ? input.items
        : order.items.map((oi) => ({
            orderItemId: oi._id.toString(),
            quantity: Math.max(0, oi.quantity - (unavailableMap.get(oi._id.toString()) ?? 0)),
          }));

    const qtyByItem = new Map<string, number>();
    for (const entry of requestedTargets) {
      qtyByItem.set(entry.orderItemId, (qtyByItem.get(entry.orderItemId) ?? 0) + entry.quantity);
    }

    const builtItems: ICancellationItemSubdoc[] = [];
    for (const [orderItemId, requestedQty] of qtyByItem.entries()) {
      const orderItem = order.items.find((oi) => oi._id.toString() === orderItemId);
      if (!orderItem) {
        throw new ApiError(
          HTTP_STATUS.BAD_REQUEST,
          `Order item "${orderItemId}" was not found on order ${order.orderNumber}.`,
        );
      }
      if (requestedQty <= 0) {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          `No cancellable units remain for "${orderItem.productName}".`,
        );
      }
      const alreadyUnavailable = unavailableMap.get(orderItemId) ?? 0;
      const remainingCancellable = Math.max(0, orderItem.quantity - alreadyUnavailable);
      if (requestedQty > remainingCancellable) {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          `Requested cancellation quantity (${requestedQty}) exceeds remaining cancellable units (${remainingCancellable}) for "${orderItem.productName}".`,
        );
      }

      const lineNetPaid = computeOrderItemNetPaidPaise(order, orderItemId);
      const itemRefundSlice = computeProportionalRefundForItemUnits({
        lineNetPaidPaise: lineNetPaid,
        orderedQuantity: orderItem.quantity,
        alreadyClaimedQuantity: alreadyUnavailable,
        targetQuantity: requestedQty,
        restockingFeePercentage: 0,
      });

      builtItems.push({
        orderItemId: orderItem._id,
        product: orderItem.product,
        productName: orderItem.productName,
        sku: orderItem.sku,
        variantId: orderItem.variantId ?? null,
        orderedQuantity: orderItem.quantity,
        requestedQuantity: requestedQty,
        refundableAmountPaise: itemRefundSlice,
      });
    }

    if (builtItems.length === 0) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        'No eligible items remain available for cancellation on this order.',
      );
    }

    const totalOrderedUnits = order.items.reduce((s, i) => s + i.quantity, 0);
    const totalRequestedUnits = builtItems.reduce((s, i) => s + i.requestedQuantity, 0);
    const isFullOrderCancellation =
      totalRequestedUnits >= totalOrderedUnits &&
      Array.from(unavailableMap.values()).every((v) => v === 0);

    const cancellationType = isFullOrderCancellation ? 'full' : 'partial';

    const totalItemRefundPaise = builtItems.reduce((s, i) => s + i.refundableAmountPaise, 0);
    const estimatedRefundPaise = isFullOrderCancellation
      ? order.pricing.grandTotalPaise
      : totalItemRefundPaise;

    const created = await CancellationRequestModel.create({
      cancellationNumber: generateCancellationNumber(),
      customer: new mongoose.Types.ObjectId(actor.id),
      order: order._id,
      orderNumber: order.orderNumber,
      cancellationType,
      items: builtItems,
      reason: input.reason,
      status: 'pending_review',
      refundAmountPaise: estimatedRefundPaise,
    });

    if (
      isFullOrderCancellation &&
      order.fulfillmentStatus !== 'cancellation_requested' &&
      ['pending_confirmation', 'confirmed', 'processing'].includes(order.fulfillmentStatus)
    ) {
      const prevStatus = order.fulfillmentStatus;
      order.fulfillmentStatus = 'cancellation_requested';
      order.cancellation = {
        ...order.cancellation,
        reason: input.reason,
        requestedAt: new Date(),
        requestedBy: new mongoose.Types.ObjectId(actor.id),
      };
      await this.orderRepository.saveOrder(order);
      await this.orderRepository.recordStatusHistory({
        orderId: order._id.toString(),
        orderNumber: order.orderNumber,
        previousStatus: prevStatus,
        newStatus: 'cancellation_requested',
        description: `Cancellation request ${created.cancellationNumber} submitted (${input.reason}).`,
        occurredAt: new Date(),
        updatedBy: actor.id,
        actorRole: 'customer',
        eventSource: 'customer_cancellation',
      });
    }

    await recordSecurityAuditEvent(req, {
      eventType: 'cancellation_requested',
      actorUserId: actor.id,
      action: 'customer_request_cancellation',
      targetResource: `cancellation:${created._id.toString()}`,
      outcome: 'success',
      reason: `${created.cancellationNumber} (${cancellationType}) for ${order.orderNumber}`,
    });

    return mapCancellationRequestToDto(created);
  }

  public async listOrderCancellationRequests(
    actor: AuthorizedSubject,
    orderIdentifier: string,
  ): Promise<readonly CancellationRequestDto[]> {
    const order = await this.findCustomerOrder(actor.id, orderIdentifier);
    const docs = await CancellationRequestModel.find({
      order: order._id,
      customer: new mongoose.Types.ObjectId(actor.id),
    })
      .sort({ createdAt: -1 })
      .exec();
    return docs.map((d) => mapCancellationRequestToDto(d));
  }

  public async listAdminCancellations(query: {
    readonly page: number;
    readonly limit: number;
    readonly status?: CancellationRequestStatus;
    readonly search?: string;
  }): Promise<AdminCancellationsListResponseDto> {
    const filter: Record<string, unknown> = {};
    if (query.status) filter['status'] = query.status;
    if (query.search) {
      const rx = new RegExp(escapeRegex(query.search), 'i');
      filter['$or'] = [{ cancellationNumber: rx }, { orderNumber: rx }];
    }

    const skip = (query.page - 1) * query.limit;
    const [docs, totalItems, totalRequests, pendingCount, approvedCount, rejectedCount] =
      await Promise.all([
        CancellationRequestModel.find(filter)
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(query.limit)
          .exec(),
        CancellationRequestModel.countDocuments(filter).exec(),
        CancellationRequestModel.countDocuments({}).exec(),
        CancellationRequestModel.countDocuments({ status: 'pending_review' }).exec(),
        CancellationRequestModel.countDocuments({ status: 'approved' }).exec(),
        CancellationRequestModel.countDocuments({ status: 'rejected' }).exec(),
      ]);

    const cancellations = await Promise.all(docs.map((d) => this.hydrateDto(d)));
    return {
      cancellations,
      pagination: buildPaginationMeta(query.page, query.limit, totalItems),
      summary: { totalRequests, pendingCount, approvedCount, rejectedCount },
    };
  }

  public async approveCancellation(
    cancellationIdentifier: string,
    decisionReason: string,
    actor: AuthorizedSubject,
    req: Request,
    providerOverride?: PaymentGatewayProvider,
  ): Promise<CancellationRequestDto> {
    const doc = await this.findCancellationByIdOrNumber(cancellationIdentifier);
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Cancellation request not found');
    }

    if (doc.status === 'approved') {
      return this.hydrateDto(doc);
    }
    if (doc.status !== 'pending_review') {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        `Cancellation request "${doc.cancellationNumber}" is already "${doc.status}".`,
      );
    }

    const order = await OrderModel.findById(doc.order).exec();
    if (!order) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Linked order not found');
    }

    const now = new Date();
    let inventoryMovementIds: mongoose.Types.ObjectId[] = [];
    let inventoryRestored = false;

    await executeWithOptionalTransaction(async (txSession) => {
      if (order.inventorySynced && order.fulfillmentStatus !== 'cancelled') {
        const movements = await orderInventoryService.restorePartialCancellationStock(
          {
            orderId: order._id.toString(),
            orderNumber: order.orderNumber,
            cancellationRequestId: doc._id.toString(),
            actorId: actor.id,
            items: doc.items.map((item) => ({
              productId: item.product.toString(),
              variantId: item.variantId ?? null,
              sku: item.sku,
              quantity: item.requestedQuantity,
            })),
          },
          txSession,
        );
        inventoryMovementIds = movements.map((m) => new mongoose.Types.ObjectId(m.movementId));
        inventoryRestored = movements.length > 0;
      }

      const approvedTotalSoFar = await CancellationRequestModel.aggregate<{ qty: number }>([
        {
          $match: {
            order: order._id,
            $or: [{ status: 'approved' }, { _id: doc._id }],
          },
        },
        { $unwind: '$items' },
        { $group: { _id: null, qty: { $sum: '$items.requestedQuantity' } } },
      ])
        .session(txSession ?? null)
        .exec();

      const totalCancelledUnits = approvedTotalSoFar[0]?.qty ?? 0;
      const totalOrderedUnits = order.items.reduce((s, i) => s + i.quantity, 0);
      const isNowFullyCancelled =
        doc.cancellationType === 'full' || totalCancelledUnits >= totalOrderedUnits;

      const prevOrderStatus = order.fulfillmentStatus;
      if (isNowFullyCancelled && order.fulfillmentStatus !== 'cancelled') {
        order.fulfillmentStatus = 'cancelled';
        order.cancellation = {
          reason: doc.reason,
          requestedAt: doc.createdAt,
          cancelledAt: now,
          requestedBy: doc.customer,
          inventoryRestored: inventoryRestored || order.cancellation.inventoryRestored,
          refundStatus: order.cancellation.refundStatus,
          refundReference: order.cancellation.refundReference,
        };
      }

      await this.orderRepository.saveOrder(order, txSession);
      await this.orderRepository.recordStatusHistory(
        {
          orderId: order._id.toString(),
          orderNumber: order.orderNumber,
          previousStatus: prevOrderStatus,
          newStatus: order.fulfillmentStatus,
          description: isNowFullyCancelled
            ? `Cancellation ${doc.cancellationNumber} approved. Order cancelled.`
            : `Partial cancellation ${doc.cancellationNumber} approved (${doc.items.map((i) => `${i.sku} x${i.requestedQuantity}`).join(', ')}).`,
          occurredAt: now,
          updatedBy: actor.id,
          actorRole: actor.roles[0] ?? 'admin',
          eventSource: 'admin_fulfillment',
          metadata: {
            cancellationNumber: doc.cancellationNumber,
            inventoryRestored,
          },
        },
        txSession,
      );

      doc.status = 'approved';
      doc.adminDecision = {
        decision: 'approved',
        decidedBy: new mongoose.Types.ObjectId(actor.id),
        decidedAt: now,
        decisionReason: decisionReason || 'Approved by administration.',
      };
      doc.inventoryRestored = inventoryRestored;
      doc.inventoryMovementIds = inventoryMovementIds;
      await doc.save({ session: txSession ?? undefined });
    });

    const policy = await returnPolicyService.ensureDefaultPolicyDocument();
    const scenario =
      doc.cancellationType === 'full' ? 'full_pre_ship_cancellation' : 'partial_cancellation';

    // Initiate refund if payment is captured and refundable balance exists
    const payment = await this.paymentRepository.findById(order.payment.toString());
    if (
      payment &&
      (payment.status === 'captured' || payment.status === 'partially_refunded') &&
      payment.amountMinor - payment.refundedAmountMinor > 0 &&
      doc.refundAmountPaise > 0
    ) {
      try {
        const refundDto = await refundService.initiateRefund({
          orderId: order._id.toString(),
          cancellationRequestId: doc._id.toString(),
          overrideAmountPaise: Math.min(
            doc.refundAmountPaise,
            payment.amountMinor - payment.refundedAmountMinor,
          ),
          reason: `Approved cancellation ${doc.cancellationNumber}: ${doc.reason}`,
          idempotencyKey: `cancel-refund:${doc._id.toString()}`,
          actor,
          req,
          providerOverride,
          couponDispositionScenario: scenario,
          restoreCouponAllowedByPolicy: Boolean(policy.restoreCouponOnFullPreShipCancel),
        });
        doc.refund = new mongoose.Types.ObjectId(refundDto.id);
        doc.refundReference = refundDto.refundReference;
        await doc.save();
      } catch {
        await couponRedemptionService
          .applyPostOrderDisposition({
            orderId: order._id.toString(),
            scenario,
            restoreAllowedByPolicy:
              scenario === 'full_pre_ship_cancellation' &&
              Boolean(policy.restoreCouponOnFullPreShipCancel),
            actorId: actor.id,
            reason: `Cancellation ${doc.cancellationNumber} approved without immediate online refund`,
          })
          .catch(() => undefined);
      }
    } else {
      await couponRedemptionService
        .applyPostOrderDisposition({
          orderId: order._id.toString(),
          scenario,
          restoreAllowedByPolicy:
            scenario === 'full_pre_ship_cancellation' &&
            Boolean(policy.restoreCouponOnFullPreShipCancel),
          actorId: actor.id,
          reason: `Cancellation ${doc.cancellationNumber} approved`,
        })
        .catch(() => undefined);
    }

    await Promise.all([
      notificationService.emitInAppNotification({
        userId: doc.customer.toString(),
        eventType: 'cancellation_approved',
        title: `Cancellation ${doc.cancellationNumber} approved`,
        message: `Your ${doc.cancellationType} cancellation request for order ${doc.orderNumber} was approved.`,
        entityType: 'cancellation_request',
        entityId: doc._id.toString(),
        actionUrl: `/account/orders/${doc.orderNumber}`,
      }),
      recordSecurityAuditEvent(req, {
        eventType: 'cancellation_approved',
        actorUserId: actor.id,
        action: 'admin_approve_cancellation',
        targetResource: `cancellation:${doc._id.toString()}`,
        outcome: 'success',
        reason: `Approved ${doc.cancellationNumber} (${doc.cancellationType}) for ${doc.orderNumber}`,
      }),
    ]);

    return this.hydrateDto(doc);
  }

  public async rejectCancellation(
    cancellationIdentifier: string,
    decisionReason: string,
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<CancellationRequestDto> {
    const doc = await this.findCancellationByIdOrNumber(cancellationIdentifier);
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Cancellation request not found');
    }
    if (doc.status !== 'pending_review') {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        `Cancellation request "${doc.cancellationNumber}" is already "${doc.status}".`,
      );
    }

    const order = await OrderModel.findById(doc.order).exec();
    const now = new Date();
    doc.status = 'rejected';
    doc.adminDecision = {
      decision: 'rejected',
      decidedBy: new mongoose.Types.ObjectId(actor.id),
      decidedAt: now,
      decisionReason,
    };
    await doc.save();

    if (order && order.fulfillmentStatus === 'cancellation_requested') {
      order.fulfillmentStatus = 'confirmed';
      await this.orderRepository.saveOrder(order);
      await this.orderRepository.recordStatusHistory({
        orderId: order._id.toString(),
        orderNumber: order.orderNumber,
        previousStatus: 'cancellation_requested',
        newStatus: 'confirmed',
        description: `Cancellation request ${doc.cancellationNumber} declined: ${decisionReason}`,
        occurredAt: now,
        updatedBy: actor.id,
        actorRole: actor.roles[0] ?? 'admin',
        eventSource: 'admin_fulfillment',
      });
    }

    await Promise.all([
      notificationService.emitInAppNotification({
        userId: doc.customer.toString(),
        eventType: 'cancellation_rejected',
        title: `Cancellation ${doc.cancellationNumber} declined`,
        message: decisionReason,
        entityType: 'cancellation_request',
        entityId: doc._id.toString(),
        actionUrl: `/account/orders/${doc.orderNumber}`,
      }),
      recordSecurityAuditEvent(req, {
        eventType: 'cancellation_rejected',
        actorUserId: actor.id,
        action: 'admin_reject_cancellation',
        targetResource: `cancellation:${doc._id.toString()}`,
        outcome: 'success',
        reason: `Rejected ${doc.cancellationNumber}: ${decisionReason}`,
      }),
    ]);

    return this.hydrateDto(doc);
  }
}

export const cancellationService = new CancellationService();
