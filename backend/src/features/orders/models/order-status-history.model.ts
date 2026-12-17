import mongoose, { Schema, type Document, type Types } from 'mongoose';
import type {
  OrderFulfillmentStatus,
  OrderHistoryEventSource,
  OrderStatusHistoryEventDto,
} from '../types/order.types';

export interface IOrderStatusHistoryDocument extends Document {
  order: Types.ObjectId;
  orderNumber: string;
  previousStatus: OrderFulfillmentStatus | null;
  newStatus: OrderFulfillmentStatus;
  description: string;
  occurredAt: Date;
  updatedBy: Types.ObjectId | null;
  actorRole: string;
  eventSource: OrderHistoryEventSource;
  metadata: Record<string, unknown>;
}

const OrderStatusHistorySchema = new Schema<IOrderStatusHistoryDocument>(
  {
    order: {
      type: Schema.Types.ObjectId,
      ref: 'Order',
      required: true,
    },
    orderNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    previousStatus: {
      type: String,
      default: null,
    },
    newStatus: {
      type: String,
      enum: [
        'pending_confirmation',
        'confirmed',
        'processing',
        'packed',
        'shipped',
        'out_for_delivery',
        'delivered',
        'cancellation_requested',
        'cancelled',
        'return_requested',
        'returned',
      ],
      required: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 300,
    },
    occurredAt: {
      type: Date,
      required: true,
      default: () => new Date(),
    },
    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    actorRole: {
      type: String,
      required: true,
      trim: true,
      default: 'system',
    },
    eventSource: {
      type: String,
      enum: [
        'checkout_placement',
        'payment_verification',
        'customer_cancellation',
        'inventory_reconciliation',
        'webhook_sync',
        'admin_fulfillment',
        'shipment_lifecycle',
        'carrier_webhook',
        'system',
      ],
      required: true,
      default: 'system',
    },
    metadata: {
      type: Schema.Types.Mixed,
      default: {},
    },
  },
  {
    versionKey: false,
  },
);

OrderStatusHistorySchema.index({ order: 1, occurredAt: 1 });

export const OrderStatusHistoryModel = mongoose.model<IOrderStatusHistoryDocument>(
  'OrderStatusHistory',
  OrderStatusHistorySchema,
);

export function mapOrderStatusHistoryToDto(
  doc: IOrderStatusHistoryDocument,
): OrderStatusHistoryEventDto {
  return {
    id: doc._id.toString(),
    orderId: doc.order.toString(),
    orderNumber: doc.orderNumber,
    previousStatus: doc.previousStatus ?? null,
    newStatus: doc.newStatus,
    description: doc.description,
    occurredAt: doc.occurredAt.toISOString(),
    actorRole: doc.actorRole,
    eventSource: doc.eventSource,
  };
}
