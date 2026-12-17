import { Schema, model, type Document, type Types } from 'mongoose';
import type {
  DeliveryStatus,
  NotificationCategory,
  NotificationChannel,
  NotificationDeliveryDto,
  NotificationMessageClass,
} from '../types/notification.types';

export interface INotificationDeliveryDocument extends Document {
  outboxEventId: Types.ObjectId | null;
  notificationId: Types.ObjectId | null;
  eventKey: string;
  category: NotificationCategory;
  recipientUser: Types.ObjectId | null;
  recipientEmail: string | null;
  channel: NotificationChannel;
  messageClass: NotificationMessageClass;
  templateKey: string;
  deliveryProvider: string;
  status: DeliveryStatus;
  retryCount: number;
  maxRetries: number;
  nextRetryAt: Date | null;
  lockedAt: Date | null;
  workerId: string | null;
  providerMessageId: string | null;
  providerResponseCode: string | null;
  failureReason: string | null;
  idempotencyKey: string;
  payloadSnapshot: Record<string, unknown>;
  sentAt: Date | null;
  deliveredAt: Date | null;
  openedAt: Date | null;
  cancelledAt: Date | null;
  cancelledReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const NotificationDeliverySchema = new Schema<INotificationDeliveryDocument>(
  {
    outboxEventId: {
      type: Schema.Types.ObjectId,
      ref: 'NotificationOutbox',
      default: null,
      index: true,
    },
    notificationId: {
      type: Schema.Types.ObjectId,
      ref: 'InAppNotification',
      default: null,
    },
    eventKey: { type: String, required: true, trim: true, maxlength: 100, index: true },
    category: {
      type: String,
      enum: [
        'account',
        'security',
        'orders',
        'payments',
        'shipping',
        'returns',
        'refunds',
        'support',
        'promotions',
        'system',
      ],
      required: true,
      index: true,
    },
    recipientUser: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    recipientEmail: { type: String, trim: true, lowercase: true, default: null, maxlength: 254 },
    channel: { type: String, enum: ['in_app', 'email'], required: true, index: true },
    messageClass: {
      type: String,
      enum: ['transactional', 'marketing', 'security'],
      default: 'transactional',
    },
    templateKey: { type: String, required: true, trim: true, maxlength: 100 },
    deliveryProvider: { type: String, required: true, trim: true, maxlength: 40 },
    status: {
      type: String,
      enum: ['queued', 'processing', 'sent', 'delivered', 'failed', 'cancelled', 'suppressed'],
      default: 'queued',
      index: true,
    },
    retryCount: { type: Number, default: 0, min: 0 },
    maxRetries: { type: Number, default: 5, min: 0 },
    nextRetryAt: { type: Date, default: null, index: true },
    lockedAt: { type: Date, default: null },
    workerId: { type: String, trim: true, default: null, maxlength: 80 },
    providerMessageId: { type: String, trim: true, default: null, maxlength: 180 },
    providerResponseCode: { type: String, trim: true, default: null, maxlength: 60 },
    failureReason: { type: String, trim: true, default: null, maxlength: 500 },
    idempotencyKey: { type: String, required: true, trim: true, maxlength: 160 },
    payloadSnapshot: { type: Schema.Types.Mixed, default: {} },
    sentAt: { type: Date, default: null },
    deliveredAt: { type: Date, default: null },
    openedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    cancelledReason: { type: String, trim: true, default: null, maxlength: 240 },
  },
  {
    timestamps: true,
    collection: 'notification_deliveries',
  },
);

NotificationDeliverySchema.index({ idempotencyKey: 1 }, { unique: true });
NotificationDeliverySchema.index({ status: 1, nextRetryAt: 1, createdAt: 1 });
NotificationDeliverySchema.index({ deliveryProvider: 1, providerMessageId: 1 }, { sparse: true });
NotificationDeliverySchema.index({ createdAt: -1 });

export const NotificationDeliveryModel = model<INotificationDeliveryDocument>(
  'NotificationDelivery',
  NotificationDeliverySchema,
);

export function mapDeliveryToDto(doc: INotificationDeliveryDocument): NotificationDeliveryDto {
  return {
    id: doc._id.toString(),
    outboxEventId: doc.outboxEventId ? doc.outboxEventId.toString() : null,
    notificationId: doc.notificationId ? doc.notificationId.toString() : null,
    eventKey: doc.eventKey,
    category: doc.category,
    recipientUserId: doc.recipientUser ? doc.recipientUser.toString() : null,
    recipientEmail: doc.recipientEmail ?? null,
    channel: doc.channel,
    messageClass: doc.messageClass,
    templateKey: doc.templateKey,
    deliveryProvider: doc.deliveryProvider,
    status: doc.status,
    retryCount: doc.retryCount,
    maxRetries: doc.maxRetries,
    nextRetryAt: doc.nextRetryAt ? doc.nextRetryAt.toISOString() : null,
    providerMessageId: doc.providerMessageId ?? null,
    failureReason: doc.failureReason ?? null,
    sentAt: doc.sentAt ? doc.sentAt.toISOString() : null,
    deliveredAt: doc.deliveredAt ? doc.deliveredAt.toISOString() : null,
    openedAt: doc.openedAt ? doc.openedAt.toISOString() : null,
    cancelledAt: doc.cancelledAt ? doc.cancelledAt.toISOString() : null,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}
