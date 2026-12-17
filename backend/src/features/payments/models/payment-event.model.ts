import mongoose, { Schema, type Document, type Types } from 'mongoose';
import type { PaymentEventProcessingStatus, PaymentProviderName } from '../types/payment.types';

export interface IPaymentEventDocument extends Document {
  payment: Types.ObjectId | null;
  provider: PaymentProviderName;
  providerEventId: string | null;
  eventType: string;
  receivedAt: Date;
  processedAt: Date | null;
  processingStatus: PaymentEventProcessingStatus;
  errorMessage: string | null;
  safePayloadMetadata: Record<string, unknown>;
}

const PaymentEventSchema = new Schema<IPaymentEventDocument>(
  {
    payment: {
      type: Schema.Types.ObjectId,
      ref: 'Payment',
      default: null,
    },
    provider: {
      type: String,
      enum: ['razorpay'],
      required: true,
      default: 'razorpay',
    },
    providerEventId: {
      type: String,
      trim: true,
      default: null,
    },
    eventType: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    receivedAt: {
      type: Date,
      default: () => new Date(),
    },
    processedAt: {
      type: Date,
      default: null,
    },
    processingStatus: {
      type: String,
      enum: ['received', 'processed', 'failed', 'ignored_duplicate'],
      default: 'received',
    },
    errorMessage: {
      type: String,
      trim: true,
      default: null,
      maxlength: 300,
    },
    safePayloadMetadata: {
      type: Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: false,
    versionKey: false,
  },
);

PaymentEventSchema.index({ payment: 1, receivedAt: -1 });
PaymentEventSchema.index(
  { providerEventId: 1 },
  {
    unique: true,
    partialFilterExpression: { providerEventId: { $type: 'string' } },
  },
);

export const PaymentEventModel = mongoose.model<IPaymentEventDocument>(
  'PaymentEvent',
  PaymentEventSchema,
);
