import type { Request } from 'express';
import mongoose, { type SortOrder, type Types } from 'mongoose';
import type { AuthorizedSubject } from '../../../authorization/types/authorization.types';
import { recordSecurityAuditEvent } from '../../../authorization/utils/authorization.utils';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { UserModel } from '../../../modules/users/models/user.model';
import { ApiError } from '../../../utils/api-error.util';
import { assertValidObjectId } from '../../../utils/object-id.util';
import { buildPaginationMeta } from '../../../utils/pagination.util';
import { analyticsCache } from '../../admin-analytics/utils/analytics-cache.util';
import { notificationDispatcherService } from '../../notifications/services/notification-dispatcher.service';
import { buildCsvDocument } from '../../admin-analytics/utils/csv-export.util';
import { WarehouseModel } from '../../admin-inventory/models/warehouse.model';
import { paiseToRupees } from '../../cart/config/cart-rules.config';
import { mapOrderStatusHistoryToDto } from '../../orders/models/order-status-history.model';
import { mapOrderToDto, OrderModel, type IOrderDocument } from '../../orders/models/order.model';
import { OrderRepository } from '../../orders/repositories/order.repository';
import { OrderInventoryService } from '../../orders/services/order-inventory.service';
import {
  canTransitionOrderStatus,
  ORDER_FULFILLMENT_TRANSITIONS,
  type OrderFulfillmentStatus,
} from '../../orders/types/order.types';
import { executeWithOptionalTransaction } from '../../orders/utils/transaction.util';
import { PaymentRepository } from '../../payments/repositories/payment.repository';
import { PaymentReconciliationService } from '../../payments/services/payment-reconciliation.service';
import type { PaymentStatus } from '../../payments/types/payment.types';
import {
  OrderInternalNoteModel,
  type OrderNoteCategory,
} from '../models/order-internal-note.model';
import { ShipmentModel } from '../models/shipment.model';
import type {
  AdminOrderDetailDto,
  AdminOrderListItemDto,
  AdminOrderListQuery,
  AdminOrderListResponseDto,
  OrderInternalNoteDto,
  OrderShippableItemAllocationDto,
} from '../types/admin-orders.types';
import { shipmentService } from './shipment.service';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function canReadFullPhone(actor: AuthorizedSubject): boolean {
  return actor.permissions.includes('customers:read');
}

export class AdminOrderService {
  constructor(
    private readonly orderRepository: OrderRepository = new OrderRepository(),
    private readonly inventoryService: OrderInventoryService = new OrderInventoryService(),
    private readonly paymentRepository: PaymentRepository = new PaymentRepository(),
    private readonly paymentReconciliation: PaymentReconciliationService = new PaymentReconciliationService(),
  ) {}

  public async listOrders(
    query: AdminOrderListQuery,
    actor: AuthorizedSubject,
  ): Promise<AdminOrderListResponseDto> {
    const filter = await this.buildOrderFilter(query);
    const sortMap: Record<AdminOrderListQuery['sort'], Record<string, SortOrder>> = {
      newest: { createdAt: -1, _id: -1 },
      oldest: { createdAt: 1, _id: 1 },
      highest_value: { 'pricing.grandTotalPaise': -1, createdAt: -1 },
      lowest_value: { 'pricing.grandTotalPaise': 1, createdAt: -1 },
      recently_updated: { updatedAt: -1, _id: -1 },
    };

    const skip = (query.page - 1) * query.limit;

    const [
      docs,
      totalItems,
      totalOrders,
      pendingCount,
      processingCount,
      shippedCount,
      cancelledCount,
    ] = await Promise.all([
      OrderModel.find(filter)
        .populate('user', 'firstName lastName email mobileNumber')
        .populate('fulfillmentWarehouse', 'name code')
        .populate('assignedTo', 'firstName lastName email')
        .sort(sortMap[query.sort])
        .skip(skip)
        .limit(query.limit)
        .lean(),
      OrderModel.countDocuments(filter).exec(),
      OrderModel.countDocuments({}).exec(),
      OrderModel.countDocuments({
        fulfillmentStatus: { $in: ['pending_confirmation', 'confirmed'] },
      }).exec(),
      OrderModel.countDocuments({
        fulfillmentStatus: { $in: ['processing', 'packed'] },
      }).exec(),
      OrderModel.countDocuments({
        fulfillmentStatus: { $in: ['shipped', 'out_for_delivery'] },
      }).exec(),
      OrderModel.countDocuments({
        fulfillmentStatus: { $in: ['cancellation_requested', 'cancelled'] },
      }).exec(),
    ]);

    const includePhone = canReadFullPhone(actor);
    return {
      orders: docs.map((d) => this.mapListItem(d, includePhone)),
      pagination: buildPaginationMeta(query.page, query.limit, totalItems),
      summary: {
        totalOrders,
        pendingCount,
        processingCount,
        shippedCount,
        cancelledCount,
      },
    };
  }

  public async getOrderDetail(
    orderIdentifier: string,
    actor: AuthorizedSubject,
  ): Promise<AdminOrderDetailDto> {
    const orderDoc = await this.findOrderByIdOrNumber(orderIdentifier);
    if (!orderDoc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Order not found.');
    }

    const [history, customerDoc, assignedDoc, warehouseDoc, paymentDoc, shipments, notesCount] =
      await Promise.all([
        this.orderRepository.listStatusHistory(orderDoc._id.toString()),
        UserModel.findById(orderDoc.user).select('firstName lastName email mobileNumber').lean(),
        orderDoc.assignedTo
          ? UserModel.findById(orderDoc.assignedTo).select('firstName lastName email').lean()
          : null,
        orderDoc.fulfillmentWarehouse
          ? WarehouseModel.findById(orderDoc.fulfillmentWarehouse).select('name code').lean()
          : null,
        this.paymentRepository.findById(orderDoc.payment.toString()),
        shipmentService.listShipmentsForOrder(orderDoc._id.toString()),
        OrderInternalNoteModel.countDocuments({ order: orderDoc._id }).exec(),
      ]);

    const includePhone = canReadFullPhone(actor);
    const mapped = mapOrderToDto(orderDoc, history.map(mapOrderStatusHistoryToDto));

    const safeOrderDto = includePhone
      ? mapped
      : {
          ...mapped,
          shippingAddress: {
            ...mapped.shippingAddress,
            mobile: '[Restricted]',
            alternateMobile: null,
          },
          billingAddress: {
            ...mapped.billingAddress,
            mobile: '[Restricted]',
            alternateMobile: null,
          },
        };

    const amountPaidPaise =
      paymentDoc &&
      (paymentDoc.status === 'captured' ||
        paymentDoc.status === 'partially_refunded' ||
        paymentDoc.status === 'refunded')
        ? paymentDoc.amountMinor
        : 0;
    const amountRefundedPaise = paymentDoc?.refundedAmountMinor ?? 0;
    const outstandingPaise = Math.max(0, orderDoc.pricing.grandTotalPaise - amountPaidPaise);

    const customerName = customerDoc
      ? `${customerDoc.firstName} ${customerDoc.lastName}`.trim()
      : orderDoc.shippingAddressSnapshot.fullName;
    const customerEmail = customerDoc?.email ?? orderDoc.shippingAddressSnapshot.email ?? '';
    const customerPhone = includePhone
      ? (customerDoc?.mobileNumber ?? orderDoc.shippingAddressSnapshot.mobile ?? null)
      : null;

    const shippableItems = this.computeShippableItems(orderDoc, shipments);

    return {
      order: safeOrderDto,
      customer: {
        id: orderDoc.user.toString(),
        name: customerName,
        email: customerEmail,
        phone: customerPhone,
      },
      financialSummary: {
        subtotal: paiseToRupees(orderDoc.pricing.subtotalPaise),
        itemDiscounts: paiseToRupees(orderDoc.pricing.itemDiscountsPaise),
        couponDiscount: paiseToRupees(orderDoc.pricing.couponDiscountPaise),
        shippingCharges: paiseToRupees(orderDoc.pricing.shippingChargesPaise),
        taxAmount: paiseToRupees(orderDoc.pricing.taxAmountPaise),
        grandTotal: paiseToRupees(orderDoc.pricing.grandTotalPaise),
        amountPaid: paiseToRupees(amountPaidPaise),
        amountRefunded: paiseToRupees(amountRefundedPaise),
        outstandingAmount: paiseToRupees(outstandingPaise),
        currency: orderDoc.pricing.currency,
      },
      assignment: {
        assignedToId: orderDoc.assignedTo ? orderDoc.assignedTo.toString() : null,
        assignedToName: assignedDoc
          ? `${assignedDoc.firstName} ${assignedDoc.lastName}`.trim() || assignedDoc.email
          : null,
        assignedAt: orderDoc.assignedAt ? orderDoc.assignedAt.toISOString() : null,
      },
      warehouse: {
        id: orderDoc.fulfillmentWarehouse ? orderDoc.fulfillmentWarehouse.toString() : null,
        name: warehouseDoc?.name ?? null,
        code: warehouseDoc?.code ?? null,
      },
      allowedNextStatuses: ORDER_FULFILLMENT_TRANSITIONS[orderDoc.fulfillmentStatus],
      shipments,
      shippableItems,
      notesCount,
    };
  }

  public async updateOrderStatus(
    orderIdentifier: string,
    input: {
      readonly nextStatus: OrderFulfillmentStatus;
      readonly reason: string;
      readonly warehouseId?: string;
    },
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<AdminOrderDetailDto> {
    const order = await this.findOrderByIdOrNumber(orderIdentifier);
    if (!order) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Order not found.');
    }

    if (!canTransitionOrderStatus(order.fulfillmentStatus, input.nextStatus)) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        `Invalid order status transition from "${order.fulfillmentStatus}" to "${input.nextStatus}".`,
        [{ field: 'nextStatus', message: 'INVALID_STATUS_TRANSITION' }],
      );
    }

    if (input.nextStatus === 'cancelled') {
      const hasDispatchedShipment = await ShipmentModel.exists({
        order: order._id,
        status: { $in: ['shipped', 'in_transit', 'out_for_delivery', 'delivered'] },
      }).exec();
      if (hasDispatchedShipment) {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          'Cannot cancel an order that already has dispatched or delivered shipments.',
          [{ field: 'nextStatus', message: 'IRREVERSIBLE_SHIPMENT_EXISTS' }],
        );
      }
    }

    let validatedWarehouseId: Types.ObjectId | undefined;
    if (input.warehouseId) {
      const whId = assertValidObjectId(input.warehouseId, 'warehouseId');
      const wh = await WarehouseModel.findById(whId).select('status name').lean();
      if (!wh || wh.status !== 'active') {
        throw new ApiError(
          HTTP_STATUS.BAD_REQUEST,
          'Selected fulfillment warehouse must be active.',
        );
      }
      validatedWarehouseId = whId;
    }

    const previousStatus = order.fulfillmentStatus;
    const now = new Date();
    const actorRole = actor.roles[0] ?? 'admin';

    await executeWithOptionalTransaction(async (txSession) => {
      if (input.nextStatus === 'cancelled') {
        const restoredMovements = order.inventorySynced
          ? await this.inventoryService.restoreDeductions(
              order.items.map((item) => ({
                productId: item.product.toString(),
                variantId: item.variantId,
                sku: item.sku,
                quantity: item.quantity,
              })),
              txSession,
              { orderId: order._id.toString() },
            )
          : [];

        if (restoredMovements.length > 0) {
          await this.orderRepository.recordInventoryMovements(
            restoredMovements.map((m, idx) => ({
              ...m,
              orderId: order._id.toString(),
              orderNumber: order.orderNumber,
              reason: `Admin order cancellation: ${input.reason}`,
              idempotencyKey: `order-restore:${order._id.toString()}:${m.sku}:${m.warehouseId ?? 'direct'}:${idx}`,
            })),
            txSession,
          );
        }

        await ShipmentModel.updateMany(
          {
            order: order._id,
            status: { $in: ['pending', 'ready_to_ship', 'packed'] },
          },
          {
            $set: {
              status: 'cancelled',
              cancelledAt: now,
              cancellationReason: input.reason || 'Order cancelled by administrator',
              updatedBy: new mongoose.Types.ObjectId(actor.id),
            },
          },
          { session: txSession ?? undefined },
        ).exec();

        let refundStatus = order.cancellation.refundStatus;
        let refundReference = order.cancellation.refundReference;
        const payment = await this.paymentRepository.findById(order.payment.toString());
        if (payment && payment.status === 'captured') {
          try {
            const refunded = await this.paymentReconciliation.processAuthorizedRefund({
              paymentId: payment._id.toString(),
              amountMinor: payment.amountMinor - payment.refundedAmountMinor,
              reason: `Admin order cancellation: ${input.reason}`,
              idempotencyKey: `admin_cancel_${order.orderNumber}`,
            });
            refundStatus = refunded.status === 'refunded' ? 'refunded' : 'partially_refunded';
            refundReference = refunded.refunds[refunded.refunds.length - 1]?.refundId ?? null;
          } catch {
            refundStatus = 'pending_review';
          }
        }

        order.cancellation = {
          reason: input.reason || 'Cancelled by administrator',
          requestedAt: order.cancellation.requestedAt ?? now,
          cancelledAt: now,
          requestedBy: order.cancellation.requestedBy ?? new mongoose.Types.ObjectId(actor.id),
          inventoryRestored: order.cancellation.inventoryRestored || restoredMovements.length > 0,
          refundStatus,
          refundReference,
        };
      }

      if (validatedWarehouseId) {
        order.fulfillmentWarehouse = validatedWarehouseId;
      }

      order.fulfillmentStatus = input.nextStatus;
      if (input.nextStatus === 'delivered' && !order.deliveredAt) {
        order.deliveredAt = now;
      }

      await this.orderRepository.saveOrder(order, txSession);
      await this.orderRepository.recordStatusHistory(
        {
          orderId: order._id.toString(),
          orderNumber: order.orderNumber,
          previousStatus,
          newStatus: input.nextStatus,
          description: input.reason
            ? `Status updated to ${input.nextStatus} (${input.reason}).`
            : `Order status transitioned from ${previousStatus} to ${input.nextStatus}.`,
          occurredAt: now,
          updatedBy: actor.id,
          actorRole,
          eventSource: 'admin_fulfillment',
          metadata: {
            reason: input.reason || null,
            warehouseId: validatedWarehouseId ? validatedWarehouseId.toString() : null,
          },
        },
        txSession,
      );
    });

    analyticsCache.clear();
    await recordSecurityAuditEvent(req, {
      eventType:
        input.nextStatus === 'cancelled' ? 'order_cancellation_processed' : 'order_status_updated',
      actorUserId: actor.id,
      action: 'admin_update_order_status',
      targetResource: `order:${order._id.toString()}`,
      outcome: 'success',
      reason: `${previousStatus} -> ${input.nextStatus}${input.reason ? `: ${input.reason}` : ''}`,
    });

    void notificationDispatcherService.publishUserNotificationSafely({
      eventKey:
        input.nextStatus === 'cancelled'
          ? 'order.cancelled'
          : input.nextStatus === 'confirmed'
            ? 'order.confirmed'
            : 'order.processing',
      userId: order.user.toString(),
      aggregateType: 'order',
      aggregateId: order._id.toString(),
      idempotencyKey: `order.status:${order._id.toString()}:${input.nextStatus}:${now.getTime()}`,
      vars: {
        orderNumber: order.orderNumber,
        orderStatus: input.nextStatus,
        reason: input.reason || '',
      },
      actionUrl: `/account/orders/${order._id.toString()}`,
    });

    return this.getOrderDetail(order._id.toString(), actor);
  }

  public async processCancellationRequest(
    orderIdentifier: string,
    input: { readonly decision: 'approve' | 'reject'; readonly reason: string },
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<AdminOrderDetailDto> {
    const order = await this.findOrderByIdOrNumber(orderIdentifier);
    if (!order) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Order not found.');
    }
    if (order.fulfillmentStatus !== 'cancellation_requested') {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        `Order "${order.orderNumber}" is not awaiting cancellation approval (status: ${order.fulfillmentStatus}).`,
      );
    }

    const nextStatus: OrderFulfillmentStatus =
      input.decision === 'approve' ? 'cancelled' : 'confirmed';
    return this.updateOrderStatus(
      order._id.toString(),
      { nextStatus, reason: input.reason },
      actor,
      req,
    );
  }

  public async bulkUpdateStatus(
    input: {
      readonly orderIds: readonly string[];
      readonly nextStatus: 'confirmed' | 'processing' | 'packed';
      readonly warehouseId?: string;
      readonly reason: string;
    },
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<{
    readonly updatedIds: readonly string[];
    readonly skipped: readonly { readonly orderId: string; readonly reason: string }[];
  }> {
    const updatedIds: string[] = [];
    const skipped: Array<{ orderId: string; reason: string }> = [];

    for (const orderId of input.orderIds) {
      try {
        await this.updateOrderStatus(
          orderId,
          { nextStatus: input.nextStatus, reason: input.reason, warehouseId: input.warehouseId },
          actor,
          req,
        );
        updatedIds.push(orderId);
      } catch (err) {
        skipped.push({
          orderId,
          reason: err instanceof Error ? err.message : 'Status transition blocked',
        });
      }
    }

    await recordSecurityAuditEvent(req, {
      eventType: 'orders_bulk_updated',
      actorUserId: actor.id,
      action: 'admin_bulk_order_status',
      targetResource: 'orders:bulk',
      outcome: 'success',
      reason: `Updated ${updatedIds.length} orders to ${input.nextStatus}`,
    });

    return { updatedIds, skipped };
  }

  public async assignOrder(
    orderIdentifier: string,
    assignedToUserId: string | null,
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<AdminOrderDetailDto> {
    const order = await this.findOrderByIdOrNumber(orderIdentifier);
    if (!order) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Order not found.');
    }

    let assigneeName = 'Unassigned';
    if (assignedToUserId) {
      const targetUser = await UserModel.findById(assignedToUserId)
        .select('firstName lastName email role roles accountStatus')
        .lean();
      if (!targetUser || targetUser.accountStatus !== 'active') {
        throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Assignee must be an active staff account.');
      }
      const userRoles = targetUser.roles?.length ? targetUser.roles : [targetUser.role];
      const eligible = userRoles.some(
        (r) => r === 'order_manager' || r === 'admin' || r === 'super_admin' || r === 'support',
      );
      if (!eligible) {
        throw new ApiError(
          HTTP_STATUS.BAD_REQUEST,
          'Target user does not hold an authorized order management role.',
        );
      }
      order.assignedTo = targetUser._id;
      order.assignedAt = new Date();
      assigneeName = `${targetUser.firstName} ${targetUser.lastName}`.trim() || targetUser.email;
    } else {
      order.assignedTo = null;
      order.assignedAt = null;
    }

    await this.orderRepository.saveOrder(order);

    await recordSecurityAuditEvent(req, {
      eventType: 'order_assigned',
      actorUserId: actor.id,
      action: 'admin_assign_order',
      targetResource: `order:${order._id.toString()}`,
      outcome: 'success',
      reason: `Assigned order ${order.orderNumber} to ${assigneeName}`,
    });

    return this.getOrderDetail(order._id.toString(), actor);
  }

  public async assignFulfillmentWarehouse(
    orderIdentifier: string,
    warehouseId: string,
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<AdminOrderDetailDto> {
    const order = await this.findOrderByIdOrNumber(orderIdentifier);
    if (!order) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Order not found.');
    }
    const whObjectId = assertValidObjectId(warehouseId, 'warehouseId');
    const wh = await WarehouseModel.findById(whObjectId).select('status name code').lean();
    if (!wh || wh.status !== 'active') {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        'Fulfillment warehouse must exist and be active.',
      );
    }

    order.fulfillmentWarehouse = whObjectId;
    await this.orderRepository.saveOrder(order);

    await recordSecurityAuditEvent(req, {
      eventType: 'order_status_updated',
      actorUserId: actor.id,
      action: 'admin_assign_order_warehouse',
      targetResource: `order:${order._id.toString()}`,
      outcome: 'success',
      reason: `Assigned fulfillment warehouse ${wh.code} (${wh.name})`,
    });

    return this.getOrderDetail(order._id.toString(), actor);
  }

  public async listInternalNotes(
    orderIdentifier: string,
    page = 1,
    limit = 20,
  ): Promise<{
    readonly notes: readonly OrderInternalNoteDto[];
    readonly pagination: ReturnType<typeof buildPaginationMeta>;
  }> {
    const order = await this.findOrderByIdOrNumber(orderIdentifier);
    if (!order) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Order not found.');
    }
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(50, Math.max(1, limit));
    const skip = (safePage - 1) * safeLimit;

    const [docs, totalItems] = await Promise.all([
      OrderInternalNoteModel.find({ order: order._id })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(safeLimit)
        .lean(),
      OrderInternalNoteModel.countDocuments({ order: order._id }).exec(),
    ]);

    return {
      notes: docs.map((d) => ({
        id: d._id.toString(),
        orderId: d.order.toString(),
        orderNumber: d.orderNumber,
        category: d.category,
        content: d.content,
        createdById: d.createdBy.toString(),
        createdByName: d.createdByName,
        createdByRole: d.createdByRole,
        createdAt: d.createdAt.toISOString(),
      })),
      pagination: buildPaginationMeta(safePage, safeLimit, totalItems),
    };
  }

  public async addInternalNote(
    orderIdentifier: string,
    input: { readonly category: OrderNoteCategory; readonly content: string },
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<OrderInternalNoteDto> {
    const order = await this.findOrderByIdOrNumber(orderIdentifier);
    if (!order) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Order not found.');
    }

    const userDoc = await UserModel.findById(actor.id).select('firstName lastName email').lean();
    const authorName = userDoc
      ? `${userDoc.firstName} ${userDoc.lastName}`.trim() || userDoc.email
      : 'Staff User';
    const authorRole = actor.roles[0] ?? 'admin';

    const note = await OrderInternalNoteModel.create({
      order: order._id,
      orderNumber: order.orderNumber,
      category: input.category,
      content: input.content,
      createdBy: new mongoose.Types.ObjectId(actor.id),
      createdByName: authorName,
      createdByRole: authorRole,
    });

    await recordSecurityAuditEvent(req, {
      eventType: 'order_note_added',
      actorUserId: actor.id,
      action: 'admin_add_order_note',
      targetResource: `order:${order._id.toString()}`,
      outcome: 'success',
      reason: `Added internal ${input.category} note on ${order.orderNumber}`,
    });

    return {
      id: note._id.toString(),
      orderId: note.order.toString(),
      orderNumber: note.orderNumber,
      category: note.category,
      content: note.content,
      createdById: note.createdBy.toString(),
      createdByName: note.createdByName,
      createdByRole: note.createdByRole,
      createdAt: note.createdAt.toISOString(),
    };
  }

  public async listOrderManagers(): Promise<
    ReadonlyArray<{
      readonly id: string;
      readonly name: string;
      readonly email: string;
      readonly roles: readonly string[];
    }>
  > {
    const users = await UserModel.find({
      accountStatus: 'active',
      $or: [
        { roles: { $in: ['order_manager', 'admin', 'super_admin', 'support'] } },
        { role: { $in: ['order_manager', 'admin', 'super_admin', 'support'] } },
      ],
    })
      .select('firstName lastName email role roles')
      .sort({ firstName: 1, lastName: 1 })
      .limit(100)
      .lean();

    return users.map((u) => {
      const roleList = (u.roles?.length ? u.roles : [u.role]).filter(
        (r): r is NonNullable<typeof r> => Boolean(r),
      );
      return {
        id: u._id.toString(),
        name: `${u.firstName} ${u.lastName}`.trim() || u.email,
        email: u.email,
        roles: roleList,
      };
    });
  }

  public async exportOrdersCsv(
    query: AdminOrderListQuery,
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<{ readonly csv: string; readonly filename: string }> {
    const filter = await this.buildOrderFilter(query);
    const docs = await OrderModel.find(filter)
      .populate('user', 'firstName lastName email mobileNumber')
      .populate('fulfillmentWarehouse', 'name code')
      .populate('assignedTo', 'firstName lastName email')
      .sort({ createdAt: -1 })
      .limit(5000)
      .lean();

    const includePhone = canReadFullPhone(actor);
    const mapped = docs.map((d) => this.mapListItem(d, includePhone));

    const columns = [
      { key: 'orderNumber', label: 'Order Number', format: 'text' as const },
      { key: 'createdAt', label: 'Order Date', format: 'date' as const },
      { key: 'customerName', label: 'Customer', format: 'text' as const },
      { key: 'customerEmail', label: 'Email', format: 'text' as const },
      ...(includePhone ? [{ key: 'customerPhone', label: 'Phone', format: 'text' as const }] : []),
      { key: 'totalUnits', label: 'Units', format: 'number' as const },
      { key: 'grandTotal', label: 'Total (INR)', format: 'currency' as const },
      { key: 'paymentMethod', label: 'Payment Method', format: 'text' as const },
      { key: 'paymentStatus', label: 'Payment Status', format: 'text' as const },
      { key: 'fulfillmentStatus', label: 'Fulfillment Status', format: 'text' as const },
      { key: 'shippingMethod', label: 'Shipping Method', format: 'text' as const },
      { key: 'warehouseName', label: 'Warehouse', format: 'text' as const },
      { key: 'assignedToName', label: 'Assigned Manager', format: 'text' as const },
    ];

    const rows = mapped.map((o) => ({
      orderNumber: o.orderNumber,
      createdAt: o.createdAt,
      customerName: o.customerName,
      customerEmail: o.customerEmail,
      ...(includePhone ? { customerPhone: o.customerPhone ?? '' } : {}),
      totalUnits: o.totalUnits,
      grandTotal: o.grandTotal,
      paymentMethod: o.paymentMethod ?? o.paymentStatus,
      paymentStatus: o.paymentStatus,
      fulfillmentStatus: o.fulfillmentStatus,
      shippingMethod: o.shippingMethod,
      warehouseName: o.warehouseCode ? `${o.warehouseName} (${o.warehouseCode})` : 'Unassigned',
      assignedToName: o.assignedToName ?? 'Unassigned',
    }));

    const csv = buildCsvDocument(columns, rows);
    const filename = `admin-orders-${new Date().toISOString().slice(0, 10)}.csv`;

    await recordSecurityAuditEvent(req, {
      eventType: 'orders_exported',
      actorUserId: actor.id,
      action: 'admin_export_orders',
      targetResource: 'orders:csv',
      outcome: 'success',
      reason: `Exported ${rows.length} order rows`,
    });

    return { csv, filename };
  }

  private async findOrderByIdOrNumber(identifier: string): Promise<IOrderDocument | null> {
    return this.orderRepository.findByIdentifier(identifier);
  }

  private computeShippableItems(
    order: IOrderDocument,
    shipments: readonly {
      items: readonly { orderItemId: string; quantity: number }[];
      status: string;
    }[],
  ): readonly OrderShippableItemAllocationDto[] {
    const shippedMap = new Map<string, number>();
    for (const shipment of shipments) {
      if (shipment.status === 'cancelled') {
        continue;
      }
      for (const item of shipment.items) {
        shippedMap.set(item.orderItemId, (shippedMap.get(item.orderItemId) ?? 0) + item.quantity);
      }
    }

    return order.items.map((item) => {
      const id = item._id.toString();
      const shippedQty = shippedMap.get(id) ?? 0;
      return {
        orderItemId: id,
        productId: item.product.toString(),
        productName: item.productName,
        sku: item.sku,
        variantId: item.variantId ?? null,
        orderedQuantity: item.quantity,
        shippedQuantity: shippedQty,
        remainingQuantity: Math.max(0, item.quantity - shippedQty),
      };
    });
  }

  private async buildOrderFilter(query: AdminOrderListQuery): Promise<Record<string, unknown>> {
    const filter: Record<string, unknown> = {};

    if (query.status !== 'all') {
      filter['fulfillmentStatus'] = query.status;
    } else if (query.queue === 'pending') {
      filter['fulfillmentStatus'] = { $in: ['pending_confirmation', 'confirmed'] };
    } else if (query.queue === 'processing') {
      filter['fulfillmentStatus'] = { $in: ['processing', 'packed'] };
    } else if (query.queue === 'shipped') {
      filter['fulfillmentStatus'] = { $in: ['shipped', 'out_for_delivery'] };
    } else if (query.queue === 'cancelled') {
      filter['fulfillmentStatus'] = { $in: ['cancellation_requested', 'cancelled'] };
    }

    if (query.paymentStatus !== 'all') {
      filter['paymentSnapshot.status'] = query.paymentStatus;
    }
    if (query.paymentMethod) {
      filter['paymentSnapshot.method'] = new RegExp(escapeRegex(query.paymentMethod), 'i');
    }
    if (query.shippingMethod !== 'all') {
      filter['shippingMethod'] = query.shippingMethod;
    }
    if (query.warehouseId) {
      filter['fulfillmentWarehouse'] = new mongoose.Types.ObjectId(query.warehouseId);
    }

    if (query.minTotalPaise !== null || query.maxTotalPaise !== null) {
      const priceRange: Record<string, number> = {};
      if (query.minTotalPaise !== null) priceRange['$gte'] = query.minTotalPaise;
      if (query.maxTotalPaise !== null) priceRange['$lte'] = query.maxTotalPaise;
      filter['pricing.grandTotalPaise'] = priceRange;
    }

    if (query.dateFrom || query.dateTo) {
      const dateCond: Record<string, Date> = {};
      if (query.dateFrom) dateCond['$gte'] = query.dateFrom;
      if (query.dateTo) dateCond['$lte'] = query.dateTo;
      filter['createdAt'] = dateCond;
    }

    if (query.search) {
      const rx = new RegExp(escapeRegex(query.search), 'i');
      const matchedUsers = await UserModel.find({
        $or: [{ firstName: rx }, { lastName: rx }, { email: rx }],
      })
        .select('_id')
        .limit(200)
        .lean();
      const userIds = matchedUsers.map((u) => u._id);

      filter['$or'] = [
        { orderNumber: rx },
        { 'shippingAddressSnapshot.fullName': rx },
        { 'shippingAddressSnapshot.email': rx },
        ...(userIds.length > 0 ? [{ user: { $in: userIds } }] : []),
      ];
    }

    return filter;
  }

  private mapListItem(doc: unknown, includePhone: boolean): AdminOrderListItemDto {
    const raw = doc as Record<string, unknown>;
    const user = raw['user'] as {
      _id?: Types.ObjectId;
      firstName?: string;
      lastName?: string;
      email?: string;
      mobileNumber?: string;
    } | null;
    const wh = raw['fulfillmentWarehouse'] as {
      _id?: Types.ObjectId;
      name?: string;
      code?: string;
    } | null;
    const assigned = raw['assignedTo'] as {
      _id?: Types.ObjectId;
      firstName?: string;
      lastName?: string;
      email?: string;
    } | null;

    const shipSnap = (raw['shippingAddressSnapshot'] ?? {}) as {
      fullName?: string;
      email?: string;
      mobile?: string;
    };
    const items = (raw['items'] as Array<{ quantity?: number }> | undefined) ?? [];
    const totalUnits = items.reduce((sum, i) => sum + Number(i.quantity ?? 0), 0);
    const pricing = (raw['pricing'] ?? {}) as { grandTotalPaise?: number; currency?: string };
    const paySnap = (raw['paymentSnapshot'] ?? {}) as {
      method?: string | null;
      status?: PaymentStatus;
    };

    const grandTotalPaise = Number(pricing.grandTotalPaise ?? 0);

    return {
      id: raw['_id'] instanceof mongoose.Types.ObjectId ? raw['_id'].toString() : '',
      orderNumber: typeof raw['orderNumber'] === 'string' ? raw['orderNumber'] : '',
      customerId: user?._id
        ? user._id.toString()
        : raw['user'] instanceof mongoose.Types.ObjectId
          ? raw['user'].toString()
          : '',
      customerName:
        user?.firstName || user?.lastName
          ? `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim()
          : (shipSnap.fullName ?? 'Customer'),
      customerEmail: user?.email ?? shipSnap.email ?? '',
      customerPhone: includePhone ? (user?.mobileNumber ?? shipSnap.mobile ?? null) : null,
      itemCount: items.length,
      totalUnits,
      grandTotalPaise,
      grandTotal: paiseToRupees(grandTotalPaise),
      currency: pricing.currency ?? 'INR',
      paymentMethod: paySnap.method ?? null,
      paymentStatus: paySnap.status ?? 'pending',
      fulfillmentStatus: raw['fulfillmentStatus'] as OrderFulfillmentStatus,
      shippingMethod: (raw['shippingMethod'] as 'standard' | 'express') ?? 'standard',
      warehouseId: wh?._id ? wh._id.toString() : null,
      warehouseName: wh?.name ?? null,
      warehouseCode: wh?.code ?? null,
      assignedToId: assigned?._id ? assigned._id.toString() : null,
      assignedToName: assigned
        ? `${assigned.firstName ?? ''} ${assigned.lastName ?? ''}`.trim() ||
          (assigned.email ?? null)
        : null,
      createdAt:
        raw['createdAt'] instanceof Date
          ? raw['createdAt'].toISOString()
          : new Date().toISOString(),
      updatedAt:
        raw['updatedAt'] instanceof Date
          ? raw['updatedAt'].toISOString()
          : new Date().toISOString(),
    };
  }
}

export const adminOrderService = new AdminOrderService();
