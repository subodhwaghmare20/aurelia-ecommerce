import { Schema, model, type Document, type Types } from 'mongoose';
import type { SuppressionReason } from '../types/notification.types';

export interface IEmailSuppressionDocument extends Document {
  email: string;
  user: Types.ObjectId | null;
  reason: SuppressionReason;
  provider: string;
  providerEventId: string | null;
  details: string;
  active: boolean;
  suppressedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const EmailSuppressionSchema = new Schema<IEmailSuppressionDocument>(
  {
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
    user: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    reason: {
      type: String,
      enum: ['hard_bounce', 'spam_complaint', 'unsubscribed', 'admin_blocked'],
      required: true,
      index: true,
    },
    provider: { type: String, trim: true, default: 'system', maxlength: 40 },
    providerEventId: { type: String, trim: true, default: null, maxlength: 180 },
    details: { type: String, trim: true, default: '', maxlength: 400 },
    active: { type: Boolean, default: true, index: true },
    suppressedAt: { type: Date, default: () => new Date() },
  },
  {
    timestamps: true,
    collection: 'email_suppressions',
  },
);

EmailSuppressionSchema.index({ email: 1 }, { unique: true });

export const EmailSuppressionModel = model<IEmailSuppressionDocument>(
  'EmailSuppression',
  EmailSuppressionSchema,
);

export interface IEmailWebhookEventDocument extends Document {
  provider: string;
  providerEventId: string;
  eventType: string;
  providerMessageId: string | null;
  recipientEmail: string | null;
  processingStatus: 'processed' | 'ignored' | 'failed';
  safeMetadata: Record<string, unknown>;
  processedAt: Date;
  createdAt: Date;
}

const EmailWebhookEventSchema = new Schema<IEmailWebhookEventDocument>(
  {
    provider: { type: String, required: true, trim: true, maxlength: 40 },
    providerEventId: { type: String, required: true, trim: true, maxlength: 180 },
    eventType: { type: String, required: true, trim: true, maxlength: 100 },
    providerMessageId: { type: String, trim: true, default: null, maxlength: 180, index: true },
    recipientEmail: { type: String, trim: true, lowercase: true, default: null, maxlength: 254 },
    processingStatus: {
      type: String,
      enum: ['processed', 'ignored', 'failed'],
      default: 'processed',
    },
    safeMetadata: { type: Schema.Types.Mixed, default: {} },
    processedAt: { type: Date, default: () => new Date() },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    collection: 'email_webhook_events',
  },
);

EmailWebhookEventSchema.index({ provider: 1, providerEventId: 1 }, { unique: true });

export const EmailWebhookEventModel = model<IEmailWebhookEventDocument>(
  'EmailWebhookEvent',
  EmailWebhookEventSchema,
);
