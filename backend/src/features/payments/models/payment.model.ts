import mongoose, { Schema, type Document, type Types } from 'mongoose';
import { paiseToRupees } from '../../cart/config/cart-rules.config';
import type {
  PaymentEnvironment,
  PaymentProviderName,
  PaymentRefundRecordDto,
  PaymentStatus,
  PublicPaymentDto,
  VerificationStatus,
} from '../types/payment.types';

export interface IPaymentRefundSubdocument {
  refundId: string;
  amountMinor: number;
  status: string;
  reason: string | null;
  createdAt: Date;
}

export interface IPaymentDocument extends Document {
  user: Types.ObjectId;
  checkoutSession: Types.ObjectId;
  checkoutReference: string;
  paymentReference: string;
  provider: PaymentProviderName;
  environment: PaymentEnvironment;
  providerOrderId: string;
  providerPaymentId: string | null;
  providerMethod: string | null;
  amountMinor: number;
  refundedAmountMinor: number;
  currency: string;
  status: PaymentStatus;
  verificationStatus: VerificationStatus;
  idempotencyKey: string;
  failureCode: string | null;
  failureReason: string | null;
  refunds: IPaymentRefundSubdocument[];
  paidAt: Date | null;
  authorizedAt: Date | null;
  failedAt: Date | null;
  cancelledAt: Date | null;
  refundedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const RefundSubSchema = new Schema<IPaymentRefundSubdocument>(
  {
    refundId: { type: String, required: true, trim: true },
    amountMinor: { type: Number, required: true, min: 1 },
    status: { type: String, required: true, trim: true },
    reason: { type: String, trim: true, default: null },
    createdAt: { type: Date, default: () => new Date() },
  },
  { _id: false },
);

const PaymentSchema = new Schema<IPaymentDocument>(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    checkoutSession: {
      type: Schema.Types.ObjectId,
      ref: 'CheckoutSession',
      required: true,
    },
    checkoutReference: {
      type: String,
      required: true,
      trim: true,
    },
    paymentReference: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    provider: {
      type: String,
      enum: ['razorpay'],
      required: true,
      default: 'razorpay',
    },
    environment: {
      type: String,
      enum: ['test', 'live'],
      required: true,
      default: 'test',
    },
    providerOrderId: {
      type: String,
      required: true,
      trim: true,
    },
    providerPaymentId: {
      type: String,
      trim: true,
      default: null,
    },
    providerMethod: {
      type: String,
      trim: true,
      default: null,
      maxlength: 40,
    },
    amountMinor: {
      type: Number,
      required: true,
      min: 1,
    },
    refundedAmountMinor: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    currency: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      default: 'INR',
    },
    status: {
      type: String,
      enum: [
        'created',
        'pending',
        'authorized',
        'captured',
        'failed',
        'cancelled',
        'expired',
        'refunded',
        'partially_refunded',
      ],
      default: 'created',
    },
    verificationStatus: {
      type: String,
      enum: ['unverified', 'verified', 'failed'],
      default: 'unverified',
    },
    idempotencyKey: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    failureCode: {
      type: String,
      trim: true,
      default: null,
      maxlength: 80,
    },
    failureReason: {
      type: String,
      trim: true,
      default: null,
      maxlength: 300,
    },
    refunds: {
      type: [RefundSubSchema],
      default: [],
    },
    paidAt: { type: Date, default: null },
    authorizedAt: { type: Date, default: null },
    failedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    refundedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

PaymentSchema.index({ user: 1, createdAt: -1 });
PaymentSchema.index({ checkoutSession: 1, createdAt: -1 });
PaymentSchema.index({ status: 1, environment: 1, createdAt: -1 });
PaymentSchema.index({ createdAt: -1, environment: 1 });
PaymentSchema.index({ providerOrderId: 1 }, { unique: true });
PaymentSchema.index(
  { providerPaymentId: 1 },
  { unique: true, partialFilterExpression: { providerPaymentId: { $type: 'string' } } },
);

export function mapPaymentToPublicDto(doc: IPaymentDocument): PublicPaymentDto {
  const refunds: PaymentRefundRecordDto[] = (doc.refunds ?? []).map((r) => ({
    refundId: r.refundId,
    amountMinor: r.amountMinor,
    status: r.status,
    reason: r.reason,
    createdAt: r.createdAt.toISOString(),
  }));

  return {
    id: doc._id.toString(),
    paymentReference: doc.paymentReference,
    checkoutSessionId: doc.checkoutSession.toString(),
    checkoutReference: doc.checkoutReference,
    provider: doc.provider,
    environment: doc.environment,
    providerOrderId: doc.providerOrderId,
    providerPaymentId: doc.providerPaymentId,
    providerMethod: doc.providerMethod,
    amountMinor: doc.amountMinor,
    amount: paiseToRupees(doc.amountMinor),
    refundedAmountMinor: doc.refundedAmountMinor,
    currency: doc.currency,
    status: doc.status,
    verificationStatus: doc.verificationStatus,
    failureCode: doc.failureCode,
    failureReason: doc.failureReason,
    refunds,
    paidAt: doc.paidAt ? doc.paidAt.toISOString() : null,
    authorizedAt: doc.authorizedAt ? doc.authorizedAt.toISOString() : null,
    failedAt: doc.failedAt ? doc.failedAt.toISOString() : null,
    cancelledAt: doc.cancelledAt ? doc.cancelledAt.toISOString() : null,
    refundedAt: doc.refundedAt ? doc.refundedAt.toISOString() : null,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export const PaymentModel = mongoose.model<IPaymentDocument>('Payment', PaymentSchema);
