import mongoose, { type ClientSession } from 'mongoose';
import {
  InventoryMovementModel,
  type InventoryMovementType,
} from '../models/inventory-movement.model';
import {
  OrderStatusHistoryModel,
  type IOrderStatusHistoryDocument,
} from '../models/order-status-history.model';
import { OrderModel, type IOrderDocument } from '../models/order.model';
import type { OrderFulfillmentStatus, OrderHistoryEventSource } from '../types/order.types';

export interface OrderFilterOptions {
  readonly userId: string;
  readonly page: number;
  readonly limit: number;
  readonly status?: OrderFulfillmentStatus;
  readonly search?: string;
  readonly dateFrom?: Date | null;
  readonly dateTo?: Date | null;
  readonly sort: 'newest' | 'oldest';
}

export class OrderRepository {
  public async findByCheckoutSessionId(
    checkoutSessionId: string,
    session: ClientSession | null = null,
  ): Promise<IOrderDocument | null> {
    if (!mongoose.isValidObjectId(checkoutSessionId)) {
      return null;
    }
    return OrderModel.findOne({ checkoutSession: new mongoose.Types.ObjectId(checkoutSessionId) })
      .session(session)
      .exec();
  }

  public async findByPaymentId(
    paymentId: string,
    session: ClientSession | null = null,
  ): Promise<IOrderDocument | null> {
    if (!mongoose.isValidObjectId(paymentId)) {
      return null;
    }
    return OrderModel.findOne({ payment: new mongoose.Types.ObjectId(paymentId) })
      .session(session)
      .exec();
  }

  public async findByIdempotencyKey(
    idempotencyKey: string,
    session: ClientSession | null = null,
  ): Promise<IOrderDocument | null> {
    if (!idempotencyKey.trim()) {
      return null;
    }
    return OrderModel.findOne({ idempotencyKey }).session(session).exec();
  }

  public async findByIdentifier(orderIdentifier: string): Promise<IOrderDocument | null> {
    const clean = orderIdentifier.trim();
    if (!clean) {
      return null;
    }
    if (mongoose.isValidObjectId(clean)) {
      return OrderModel.findById(clean).exec();
    }
    return OrderModel.findOne({ orderNumber: clean.toUpperCase() }).exec();
  }

  public async findOwnedByIdentifier(
    userId: string,
    orderIdentifier: string,
  ): Promise<IOrderDocument | null> {
    const clean = orderIdentifier.trim();
    if (!mongoose.isValidObjectId(userId) || !clean) {
      return null;
    }
    const ownerObjectId = new mongoose.Types.ObjectId(userId);
    if (mongoose.isValidObjectId(clean)) {
      return OrderModel.findOne({
        _id: new mongoose.Types.ObjectId(clean),
        user: ownerObjectId,
      }).exec();
    }
    return OrderModel.findOne({
      orderNumber: clean.toUpperCase(),
      user: ownerObjectId,
    }).exec();
  }

  public async createOrder(
    payload: Record<string, unknown>,
    session: ClientSession | null = null,
  ): Promise<IOrderDocument> {
    if (session) {
      const [created] = await OrderModel.create([payload], { session });
      if (!created) {
        throw new Error('Failed to create order document inside transaction');
      }
      return created;
    }
    return OrderModel.create(payload);
  }

  public async saveOrder(
    doc: IOrderDocument,
    session: ClientSession | null = null,
  ): Promise<IOrderDocument> {
    return doc.save({ session: session ?? undefined });
  }

  public async listPaginatedByUser(
    options: OrderFilterOptions,
  ): Promise<{ readonly items: IOrderDocument[]; readonly totalItems: number }> {
    const filter: Record<string, unknown> = {
      user: new mongoose.Types.ObjectId(options.userId),
    };

    if (options.status) {
      filter.fulfillmentStatus = options.status;
    }

    if (options.search) {
      const escaped = options.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.orderNumber = { $regex: escaped, $options: 'i' };
    }

    if (options.dateFrom || options.dateTo) {
      const createdAtRange: Record<string, Date> = {};
      if (options.dateFrom) {
        createdAtRange['$gte'] = options.dateFrom;
      }
      if (options.dateTo) {
        createdAtRange['$lte'] = options.dateTo;
      }
      filter.createdAt = createdAtRange;
    }

    const skip = (options.page - 1) * options.limit;
    const sortDir = options.sort === 'oldest' ? 1 : -1;

    const [items, totalItems] = await Promise.all([
      OrderModel.find(filter).sort({ createdAt: sortDir }).skip(skip).limit(options.limit).exec(),
      OrderModel.countDocuments(filter).exec(),
    ]);

    return { items, totalItems };
  }

  public async recordStatusHistory(
    input: {
      readonly orderId: string;
      readonly orderNumber: string;
      readonly previousStatus: OrderFulfillmentStatus | null;
      readonly newStatus: OrderFulfillmentStatus;
      readonly description: string;
      readonly occurredAt?: Date;
      readonly updatedBy?: string | null;
      readonly actorRole?: string;
      readonly eventSource: OrderHistoryEventSource;
      readonly metadata?: Record<string, unknown>;
    },
    session: ClientSession | null = null,
  ): Promise<IOrderStatusHistoryDocument> {
    const payload = {
      order: new mongoose.Types.ObjectId(input.orderId),
      orderNumber: input.orderNumber,
      previousStatus: input.previousStatus,
      newStatus: input.newStatus,
      description: input.description,
      occurredAt: input.occurredAt ?? new Date(),
      updatedBy:
        input.updatedBy && mongoose.isValidObjectId(input.updatedBy)
          ? new mongoose.Types.ObjectId(input.updatedBy)
          : null,
      actorRole: input.actorRole ?? 'system',
      eventSource: input.eventSource,
      metadata: input.metadata ?? {},
    };

    if (session) {
      const [created] = await OrderStatusHistoryModel.create([payload], { session });
      if (!created) {
        throw new Error('Failed to create order status history event');
      }
      return created;
    }

    return OrderStatusHistoryModel.create(payload);
  }

  public async listStatusHistory(orderId: string): Promise<IOrderStatusHistoryDocument[]> {
    if (!mongoose.isValidObjectId(orderId)) {
      return [];
    }
    return OrderStatusHistoryModel.find({ order: new mongoose.Types.ObjectId(orderId) })
      .sort({ occurredAt: 1, _id: 1 })
      .exec();
  }

  public async recordInventoryMovements(
    movements: ReadonlyArray<{
      readonly productId: string;
      readonly variantId: string | null;
      readonly sku: string;
      readonly warehouseId?: string | null;
      readonly orderId: string;
      readonly orderNumber: string;
      readonly movementType: InventoryMovementType;
      readonly quantityDelta: number;
      readonly previousStock: number;
      readonly newStock: number;
      readonly reason?: string;
      readonly idempotencyKey?: string | null;
    }>,
    session: ClientSession | null = null,
  ): Promise<void> {
    if (movements.length === 0) {
      return;
    }

    const docs = movements.map((m) => ({
      product: new mongoose.Types.ObjectId(m.productId),
      variantId: m.variantId,
      sku: m.sku,
      warehouse: m.warehouseId ? new mongoose.Types.ObjectId(m.warehouseId) : null,
      order: new mongoose.Types.ObjectId(m.orderId),
      orderNumber: m.orderNumber,
      movementType: m.movementType,
      quantityDelta: m.quantityDelta,
      previousStock: m.previousStock,
      newStock: m.newStock,
      referenceType: 'order' as const,
      referenceId: m.orderId,
      reason: m.reason ?? '',
      idempotencyKey: m.idempotencyKey ?? null,
    }));

    if (session) {
      await InventoryMovementModel.insertMany(docs, { session });
    } else {
      await InventoryMovementModel.insertMany(docs);
    }
  }

  public async countStatsByUser(userId: string): Promise<{
    readonly totalOrders: number;
    readonly pendingOrders: number;
    readonly completedOrders: number;
  }> {
    if (!mongoose.isValidObjectId(userId)) {
      return { totalOrders: 0, pendingOrders: 0, completedOrders: 0 };
    }
    const owner = new mongoose.Types.ObjectId(userId);
    const [totalOrders, pendingOrders, completedOrders] = await Promise.all([
      OrderModel.countDocuments({ user: owner }).exec(),
      OrderModel.countDocuments({
        user: owner,
        fulfillmentStatus: {
          $in: [
            'pending_confirmation',
            'confirmed',
            'processing',
            'packed',
            'shipped',
            'out_for_delivery',
            'cancellation_requested',
          ],
        },
      }).exec(),
      OrderModel.countDocuments({
        user: owner,
        fulfillmentStatus: 'delivered',
      }).exec(),
    ]);

    return { totalOrders, pendingOrders, completedOrders };
  }
}

export const orderRepository = new OrderRepository();
