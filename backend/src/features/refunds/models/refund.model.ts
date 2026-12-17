import { Schema, model, type Document, type Types } from 'mongoose';
import { paiseToRupees } from '../../cart/config/cart-rules.config';
import type { PaymentProviderName } from '../../payments/types/payment.types';
import {
  REFUND_STATUSES,
  type RefundBreakdownDto,
  type RefundDto,
  type RefundStatus,
} from '../types/refund.types';

export interface IRefundDocument extends Document {
  refundReference: string;
  order: Types.ObjectId;
  orderNumber: string;
  payment: Types.ObjectId;
  returnRequest: Types.ObjectId | null;
  cancellationRequest: Types.ObjectId | null;
  customer: Types.ObjectId;
  amountPaise: number;
  currency: string;
  reason: string;
  refundMethod: 'original_payment_method';
  provider: PaymentProviderName;
  providerPaymentId: string | null;
  providerRefundId: string | null;
  idempotencyKey: string;
  status: RefundStatus;
  breakdown: RefundBreakdownDto;
  initiatedBy: Types.ObjectId | null;
  safeProviderMetadata: Record<string, unknown>;
  failureReason: string | null;
  retryCount: number;
  lastRetriedAt: Date | null;
  completedAt: Date | null;
  failedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const RefundSchema = new Schema<IRefundDocument>(
  {
    refundReference: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
    },
    order: { type: Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    orderNumber: { type: String, required: true, trim: true, uppercase: true, index: true },
    payment: { type: Schema.Types.ObjectId, ref: 'Payment', required: true, index: true },
    returnRequest: {
      type: Schema.Types.ObjectId,
      ref: 'ReturnRequest',
      default: null,
      index: true,
    },
    cancellationRequest: {
      type: Schema.Types.ObjectId,
      ref: 'CancellationRequest',
      default: null,
      index: true,
    },
    customer: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    amountPaise: { type: Number, required: true, min: 1 },
    currency: { type: String, default: 'INR', uppercase: true, trim: true },
    reason: { type: String, required: true, trim: true, maxlength: 500 },
    refundMethod: {
      type: String,
      enum: ['original_payment_method'],
      default: 'original_payment_method',
    },
    provider: { type: String, enum: ['razorpay'], default: 'razorpay' },
    providerPaymentId: { type: String, default: null, trim: true },
    providerRefundId: { type: String, default: null, trim: true },
    idempotencyKey: { type: String, required: true, unique: true, trim: true },
    status: {
      type: String,
      enum: REFUND_STATUSES,
      default: 'requested',
      index: true,
    },
    breakdown: {
      merchandisePaise: { type: Number, default: 0 },
      taxPaise: { type: Number, default: 0 },
      shippingPaise: { type: Number, default: 0 },
      deductionPaise: { type: Number, default: 0 },
      totalRefundPaise: { type: Number, default: 0 },
      couponDispositionNote: { type: String, default: '' },
    },
    initiatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    safeProviderMetadata: { type: Schema.Types.Mixed, default: {} },
    failureReason: { type: String, default: null, maxlength: 500 },
    retryCount: { type: Number, default: 0, min: 0 },
    lastRetriedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    failedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    collection: 'refunds',
  },
);

RefundSchema.index({ customer: 1, createdAt: -1 });
RefundSchema.index({ order: 1, status: 1 });
RefundSchema.index(
  { providerRefundId: 1 },
  { unique: true, partialFilterExpression: { providerRefundId: { $type: 'string' } } },
);

export const RefundModel = model<IRefundDocument>('Refund', RefundSchema);

export function mapRefundToDto(
  doc: IRefundDocument,
  customerInfo?: { readonly name: string; readonly email: string },
): RefundDto {
  return {
    id: doc._id.toString(),
    refundReference: doc.refundReference,
    orderId: doc.order.toString(),
    orderNumber: doc.orderNumber,
    paymentId: doc.payment.toString(),
    returnRequestId: doc.returnRequest ? doc.returnRequest.toString() : null,
    cancellationRequestId: doc.cancellationRequest ? doc.cancellationRequest.toString() : null,
    customerId: doc.customer.toString(),
    ...(customerInfo ? { customerName: customerInfo.name, customerEmail: customerInfo.email } : {}),
    amountPaise: doc.amountPaise,
    amount: paiseToRupees(doc.amountPaise),
    currency: doc.currency,
    reason: doc.reason,
    refundMethod: doc.refundMethod,
    provider: doc.provider,
    providerRefundId: doc.providerRefundId ?? null,
    status: doc.status,
    breakdown: {
      merchandisePaise: doc.breakdown?.merchandisePaise ?? doc.amountPaise,
      taxPaise: doc.breakdown?.taxPaise ?? 0,
      shippingPaise: doc.breakdown?.shippingPaise ?? 0,
      deductionPaise: doc.breakdown?.deductionPaise ?? 0,
      totalRefundPaise: doc.breakdown?.totalRefundPaise ?? doc.amountPaise,
      couponDispositionNote: doc.breakdown?.couponDispositionNote ?? '',
    },
    failureReason: doc.failureReason ?? null,
    retryCount: doc.retryCount ?? 0,
    initiatedBy: doc.initiatedBy ? doc.initiatedBy.toString() : null,
    completedAt: doc.completedAt ? doc.completedAt.toISOString() : null,
    failedAt: doc.failedAt ? doc.failedAt.toISOString() : null,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}
