import mongoose from 'mongoose';
import { OrderPolicy, orderPolicy } from '../../../authorization/policies/order.policy';
import type { AuthorizedSubject } from '../../../authorization/types/authorization.types';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import { buildPaginationMeta } from '../../../utils/pagination.util';
import { PaymentRepository } from '../../payments/repositories/payment.repository';
import { PaymentReconciliationService } from '../../payments/services/payment-reconciliation.service';
import { mapOrderStatusHistoryToDto } from '../models/order-status-history.model';
import { mapOrderToDto, mapOrderToListItemDto, type IOrderDocument } from '../models/order.model';
import { OrderRepository } from '../repositories/order.repository';
import {
  canTransitionOrderStatus,
  isOrderCancellable,
  type OrderDto,
  type OrderFulfillmentStatus,
  type OrderHistoryEventSource,
  type OrderListResponseData,
} from '../types/order.types';
import { executeWithOptionalTransaction } from '../utils/transaction.util';
import { shipmentService } from '../../admin-orders/services/shipment.service';
import type { CustomerTrackingWithShipmentsDto } from '../../admin-orders/types/admin-orders.types';
import { OrderInventoryService } from './order-inventory.service';

export interface CustomerOrderQuery {
  readonly userId: string;
  readonly page: number;
  readonly limit: number;
  readonly status?: OrderFulfillmentStatus;
  readonly search?: string;
  readonly dateFrom?: string;
  readonly dateTo?: string;
  readonly sort: 'newest' | 'oldest';
}

export class OrderService {
  constructor(
    private readonly orderRepository: OrderRepository = new OrderRepository(),
    private readonly inventoryService: OrderInventoryService = new OrderInventoryService(),
    private readonly paymentRepository: PaymentRepository = new PaymentRepository(),
    private readonly paymentReconciliation: PaymentReconciliationService = new PaymentReconciliationService(),
    private readonly policy: OrderPolicy = orderPolicy,
  ) {}

  public async listCustomerOrders(query: CustomerOrderQuery): Promise<OrderListResponseData> {
    const parsedFrom = query.dateFrom ? new Date(query.dateFrom) : null;
    const parsedTo = query.dateTo ? new Date(query.dateTo) : null;

    if (parsedFrom && Number.isNaN(parsedFrom.getTime())) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid dateFrom filter parameter');
    }
    if (parsedTo && Number.isNaN(parsedTo.getTime())) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid dateTo filter parameter');
    }

    if (parsedFrom) {
      parsedFrom.setUTCHours(0, 0, 0, 0);
    }
    if (parsedTo) {
      parsedTo.setUTCHours(23, 59, 59, 999);
    }

    const { items, totalItems } = await this.orderRepository.listPaginatedByUser({
      userId: query.userId,
      page: query.page,
      limit: query.limit,
      status: query.status,
      search: query.search,
      dateFrom: parsedFrom,
      dateTo: parsedTo,
      sort: query.sort,
    });

    return {
      items: items.map(mapOrderToListItemDto),
      pagination: buildPaginationMeta(query.page, query.limit, totalItems),
    };
  }

  public async getCustomerOrderDetail(
    actor: AuthorizedSubject,
    orderIdentifier: string,
  ): Promise<OrderDto> {
    const order = await this.requireAuthorizedOrder(actor, orderIdentifier);
    const history = await this.orderRepository.listStatusHistory(order._id.toString());
    return mapOrderToDto(order, history.map(mapOrderStatusHistoryToDto));
  }

  public async getCustomerOrderTracking(
    actor: AuthorizedSubject,
    orderIdentifier: string,
  ): Promise<CustomerTrackingWithShipmentsDto> {
    const order = await this.requireAuthorizedOrder(actor, orderIdentifier);
    const [history, shipments] = await Promise.all([
      this.orderRepository.listStatusHistory(order._id.toString()),
      shipmentService.getCustomerShipmentsForOrder(order._id.toString(), order.user.toString()),
    ]);

    const mapped = mapOrderToDto(order, history.map(mapOrderStatusHistoryToDto));
    const totalUnits = mapped.totalUnits;
    const shippedUnits = shipments
      .filter((s) => ['shipped', 'in_transit', 'out_for_delivery', 'delivered'].includes(s.status))
      .reduce((sum, s) => sum + s.items.reduce((acc, i) => acc + i.quantity, 0), 0);
    const deliveredUnits = shipments
      .filter((s) => s.status === 'delivered')
      .reduce((sum, s) => sum + s.items.reduce((acc, i) => acc + i.quantity, 0), 0);
    const percentage =
      totalUnits > 0 ? Math.min(100, Math.round((deliveredUnits / totalUnits) * 100)) : 0;

    return {
      orderId: mapped.id,
      orderNumber: mapped.orderNumber,
      fulfillmentStatus: mapped.fulfillmentStatus,
      paymentStatus: mapped.payment.status,
      shippingOption: mapped.shippingOption,
      tracking: mapped.tracking,
      history: mapped.statusHistory,
      shipments,
      fulfillmentProgress: {
        totalUnits,
        shippedUnits,
        deliveredUnits,
        percentage,
      },
      createdAt: mapped.createdAt,
      updatedAt: mapped.updatedAt,
    };
  }

  public async getCustomerShipmentById(actor: AuthorizedSubject, shipmentIdentifier: string) {
    return shipmentService.getCustomerShipmentById(shipmentIdentifier, actor.id);
  }

  public async requestCustomerCancellation(
    actor: AuthorizedSubject,
    orderIdentifier: string,
    reason: string,
  ): Promise<OrderDto> {
    const order = await this.requireAuthorizedOrder(actor, orderIdentifier);

    if (
      order.fulfillmentStatus === 'cancelled' ||
      order.fulfillmentStatus === 'cancellation_requested'
    ) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        'Cancellation has already been processed or requested for this order.',
        [{ field: 'status', message: 'ORDER_ALREADY_CANCELLED' }],
      );
    }

    if (order.fulfillmentStatus === 'delivered') {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        'Delivered orders cannot be cancelled via order cancellation.',
        [{ field: 'status', message: 'ORDER_DELIVERED_NOT_CANCELLABLE' }],
      );
    }

    if (!isOrderCancellable(order.fulfillmentStatus)) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        `Orders in "${order.fulfillmentStatus}" status cannot be cancelled online.`,
        [{ field: 'status', message: 'ORDER_NOT_CANCELLABLE' }],
      );
    }

    const previousStatus = order.fulfillmentStatus;
    const now = new Date();

    // Coordinate refund strictly through existing Module 12 payment/reconciliation service when captured
    let refundStatus: IOrderDocument['cancellation']['refundStatus'] = 'not_required';
    let refundReference: string | null = null;
    const payment = await this.paymentRepository.findById(order.payment.toString());

    if (payment && payment.status === 'captured') {
      // Attempt provider-backed reconciliation if provider credentials/environment allow; otherwise mark pending review cleanly
      try {
        const refunded = await this.paymentReconciliation.processAuthorizedRefund({
          paymentId: payment._id.toString(),
          amountMinor: payment.amountMinor - payment.refundedAmountMinor,
          reason: `Customer order cancellation: ${reason}`,
          idempotencyKey: `cancel_${order.orderNumber}`,
        });
        refundStatus = refunded.status === 'refunded' ? 'refunded' : 'partially_refunded';
        refundReference = refunded.refunds[refunded.refunds.length - 1]?.refundId ?? null;
        order.paymentSnapshot.status = refunded.status;
      } catch {
        // Never mark refund completed unless payment provider actually confirms it
        refundStatus = 'pending_review';
      }
    }

    const updatedOrder = await executeWithOptionalTransaction(async (txSession) => {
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
            reason: `Order ${order.orderNumber} cancelled`,
            idempotencyKey: `order-restore:${order._id.toString()}:${m.sku}:${m.warehouseId ?? 'direct'}:${idx}`,
          })),
          txSession,
        );
      }

      order.fulfillmentStatus = 'cancelled';
      order.cancellation = {
        reason: reason.trim(),
        requestedAt: now,
        cancelledAt: now,
        requestedBy: new mongoose.Types.ObjectId(actor.id),
        inventoryRestored: restoredMovements.length > 0,
        refundStatus,
        refundReference,
      };

      const saved = await this.orderRepository.saveOrder(order, txSession);
      await this.orderRepository.recordStatusHistory(
        {
          orderId: saved._id.toString(),
          orderNumber: saved.orderNumber,
          previousStatus,
          newStatus: 'cancelled',
          description: `Order cancelled by customer. Reason: ${reason.trim()}`,
          occurredAt: now,
          updatedBy: actor.id,
          actorRole: 'customer',
          eventSource: 'customer_cancellation',
          metadata: {
            inventoryRestored: restoredMovements.length > 0,
            refundStatus,
          },
        },
        txSession,
      );

      return saved;
    });

    const history = await this.orderRepository.listStatusHistory(updatedOrder._id.toString());
    return mapOrderToDto(updatedOrder, history.map(mapOrderStatusHistoryToDto));
  }

  /**
   * Controlled backend fulfillment status transition boundary enforced via ORDER_FULFILLMENT_TRANSITIONS.
   * Ensures only valid status changes occur and every transition appends an OrderStatusHistory event.
   */
  public async transitionFulfillmentStatus(input: {
    readonly orderIdentifier: string;
    readonly nextStatus: OrderFulfillmentStatus;
    readonly description: string;
    readonly actorId: string | null;
    readonly actorRole: string;
    readonly eventSource: OrderHistoryEventSource;
  }): Promise<OrderDto> {
    const order = await this.orderRepository.findByIdentifier(input.orderIdentifier);
    if (!order) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Order not found');
    }

    if (!canTransitionOrderStatus(order.fulfillmentStatus, input.nextStatus)) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        `Invalid order status transition from "${order.fulfillmentStatus}" to "${input.nextStatus}"`,
        [{ field: 'fulfillmentStatus', message: 'INVALID_STATUS_TRANSITION' }],
      );
    }

    const previousStatus = order.fulfillmentStatus;
    const now = new Date();
    order.fulfillmentStatus = input.nextStatus;
    if (input.nextStatus === 'delivered') {
      order.deliveredAt = now;
    }

    const saved = await this.orderRepository.saveOrder(order);
    await this.orderRepository.recordStatusHistory({
      orderId: saved._id.toString(),
      orderNumber: saved.orderNumber,
      previousStatus,
      newStatus: input.nextStatus,
      description: input.description,
      occurredAt: now,
      updatedBy: input.actorId,
      actorRole: input.actorRole,
      eventSource: input.eventSource,
    });

    const history = await this.orderRepository.listStatusHistory(saved._id.toString());
    return mapOrderToDto(saved, history.map(mapOrderStatusHistoryToDto));
  }

  private async requireAuthorizedOrder(
    actor: AuthorizedSubject,
    orderIdentifier: string,
  ): Promise<IOrderDocument> {
    const order = await this.orderRepository.findByIdentifier(orderIdentifier);
    if (!order) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Order not found');
    }

    const decision = this.policy.canReadOrder(actor, order.user.toString());
    if (!decision.allowed) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Order not found');
    }

    return order;
  }
}

export const orderService = new OrderService();
