import { Schema, model, type Document, type Types } from 'mongoose';
import type {
  NotificationCategory,
  NotificationChannel,
  NotificationEventKey,
  NotificationPriority,
  NotificationRelatedEntityType,
} from '../types/notification.types';

export type InAppNotificationEventType =
  | NotificationEventKey
  | 'support_ticket_created'
  | 'support_agent_replied'
  | 'support_ticket_resolved'
  | 'return_request_submitted'
  | 'return_approved'
  | 'return_rejected'
  | 'return_inspection_completed'
  | 'cancellation_approved'
  | 'cancellation_rejected'
  | 'refund_initiated'
  | 'refund_succeeded'
  | 'refund_failed';

export interface IInAppNotificationDocument extends Document {
  user: Types.ObjectId;
  eventType: InAppNotificationEventType;
  category: NotificationCategory;
  title: string;
  message: string;
  description: string | null;
  entityType: NotificationRelatedEntityType;
  entityId: string;
  actionUrl: string | null;
  channel: NotificationChannel;
  priority: NotificationPriority;
  metadata: Record<string, unknown>;
  isRead: boolean;
  readAt: Date | null;
  deletedAt: Date | null;
  expiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const InAppNotificationSchema = new Schema<IInAppNotificationDocument>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    eventType: { type: String, required: true, trim: true, index: true },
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
      default: 'system',
      index: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 180 },
    message: { type: String, required: true, trim: true, maxlength: 600 },
    description: { type: String, trim: true, default: null, maxlength: 1200 },
    entityType: {
      type: String,
      enum: [
        'user',
        'order',
        'payment',
        'shipment',
        'return_request',
        'cancellation_request',
        'refund',
        'support_ticket',
        'product',
        'promotion',
        'coupon',
        'system',
      ],
      required: true,
    },
    entityId: { type: String, required: true, trim: true, maxlength: 80 },
    actionUrl: { type: String, trim: true, default: null, maxlength: 240 },
    channel: { type: String, enum: ['in_app', 'email'], default: 'in_app' },
    priority: { type: String, enum: ['low', 'normal', 'high', 'urgent'], default: 'normal' },
    metadata: { type: Schema.Types.Mixed, default: {} },
    isRead: { type: Boolean, default: false, index: true },
    readAt: { type: Date, default: null },
    deletedAt: { type: Date, default: null, index: true },
    expiresAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    collection: 'in_app_notifications',
  },
);

InAppNotificationSchema.index({ user: 1, createdAt: -1 });
InAppNotificationSchema.index({ user: 1, isRead: 1, createdAt: -1 });
InAppNotificationSchema.index({ user: 1, deletedAt: 1, category: 1, createdAt: -1 });
InAppNotificationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0, sparse: true });
InAppNotificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 180 * 24 * 60 * 60 });

export const InAppNotificationModel = model<IInAppNotificationDocument>(
  'InAppNotification',
  InAppNotificationSchema,
);

export const NotificationModel = InAppNotificationModel;

export interface InAppNotificationDto {
  readonly id: string;
  readonly eventType: InAppNotificationEventType;
  readonly category: NotificationCategory;
  readonly title: string;
  readonly message: string;
  readonly description: string | null;
  readonly entityType: NotificationRelatedEntityType;
  readonly entityId: string;
  readonly actionUrl: string | null;
  readonly channel: NotificationChannel;
  readonly priority: NotificationPriority;
  readonly metadata: Record<string, unknown>;
  readonly isRead: boolean;
  readonly readAt: string | null;
  readonly expiresAt: string | null;
  readonly createdAt: string;
}

function inferCategoryFromEventType(eventType: string): NotificationCategory {
  if (eventType.startsWith('support')) return 'support';
  if (eventType.startsWith('return')) return 'returns';
  if (eventType.startsWith('refund')) return 'refunds';
  if (eventType.startsWith('cancellation') || eventType.startsWith('order')) return 'orders';
  if (eventType.startsWith('payment')) return 'payments';
  if (eventType.startsWith('shipment')) return 'shipping';
  if (eventType.startsWith('promotion') || eventType.startsWith('coupon')) return 'promotions';
  if (eventType.includes('password') || eventType.includes('security')) return 'security';
  if (eventType.startsWith('user')) return 'account';
  return 'system';
}

export function mapNotificationToDto(doc: IInAppNotificationDocument): InAppNotificationDto {
  return {
    id: doc._id.toString(),
    eventType: doc.eventType,
    category: doc.category || inferCategoryFromEventType(doc.eventType),
    title: doc.title,
    message: doc.message,
    description: doc.description ?? null,
    entityType: doc.entityType,
    entityId: doc.entityId,
    actionUrl: doc.actionUrl,
    channel: doc.channel || 'in_app',
    priority: doc.priority || 'normal',
    metadata: doc.metadata && typeof doc.metadata === 'object' ? doc.metadata : {},
    isRead: Boolean(doc.isRead),
    readAt: doc.readAt ? doc.readAt.toISOString() : null,
    expiresAt: doc.expiresAt ? doc.expiresAt.toISOString() : null,
    createdAt: doc.createdAt.toISOString(),
  };
}
