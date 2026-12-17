import { Schema, model, type Document, type Types } from 'mongoose';
import type { OutboxStatus } from '../types/notification.types';

export interface INotificationOutboxDocument extends Document {
  eventKey: string;
  aggregateType: string;
  aggregateId: string;
  recipientUserId: Types.ObjectId | null;
  targetAudience: 'user' | 'admin_permission';
  requiredPermission: string | null;
  idempotencyKey: string;
  status: OutboxStatus;
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: Date;
  lockedAt: Date | null;
  lockedBy: string | null;
  lastError: string | null;
  payload: Record<string, unknown>;
  processedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const NotificationOutboxSchema = new Schema<INotificationOutboxDocument>(
  {
    eventKey: { type: String, required: true, trim: true, maxlength: 100, index: true },
    aggregateType: { type: String, required: true, trim: true, maxlength: 80 },
    aggregateId: { type: String, required: true, trim: true, maxlength: 100 },
    recipientUserId: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    targetAudience: {
      type: String,
      enum: ['user', 'admin_permission'],
      default: 'user',
    },
    requiredPermission: { type: String, trim: true, default: null, maxlength: 80 },
    idempotencyKey: { type: String, required: true, trim: true, maxlength: 180 },
    status: {
      type: String,
      enum: ['pending', 'processing', 'processed', 'failed', 'dead_letter', 'cancelled'],
      default: 'pending',
      index: true,
    },
    attempts: { type: Number, default: 0, min: 0 },
    maxAttempts: { type: Number, default: 5, min: 1 },
    nextAttemptAt: { type: Date, default: () => new Date(), index: true },
    lockedAt: { type: Date, default: null, index: true },
    lockedBy: { type: String, trim: true, default: null, maxlength: 80 },
    lastError: { type: String, trim: true, default: null, maxlength: 500 },
    payload: { type: Schema.Types.Mixed, default: {} },
    processedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    collection: 'notification_outbox_events',
  },
);

NotificationOutboxSchema.index({ idempotencyKey: 1 }, { unique: true });
NotificationOutboxSchema.index({ status: 1, nextAttemptAt: 1, createdAt: 1 });

export const NotificationOutboxModel = model<INotificationOutboxDocument>(
  'NotificationOutbox',
  NotificationOutboxSchema,
);
