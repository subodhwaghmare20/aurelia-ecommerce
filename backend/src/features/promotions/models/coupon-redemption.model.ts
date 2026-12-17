import mongoose, { Schema, type Document, type Types } from 'mongoose';
import { paiseToRupees } from '../../cart/config/cart-rules.config';
import type { CouponRedemptionDto, RedemptionStatus } from '../types/promotion.types';

export interface ICouponRedemptionDocument extends Document {
  coupon: Types.ObjectId;
  customer: Types.ObjectId;
  order: Types.ObjectId | null;
  orderNumber: string | null;
  checkoutSession: Types.ObjectId | null;
  payment: Types.ObjectId | null;
  couponCodeSnapshot: string;
  discountAmountPaise: number;
  shippingDiscountPaise: number;
  status: RedemptionStatus;
  idempotencyKey: string;
  failureReason: string | null;
  reservedAt: Date;
  confirmedAt: Date | null;
  releasedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const CouponRedemptionSchema = new Schema<ICouponRedemptionDocument>(
  {
    coupon: {
      type: Schema.Types.ObjectId,
      ref: 'Coupon',
      required: true,
    },
    customer: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    order: {
      type: Schema.Types.ObjectId,
      ref: 'Order',
      default: null,
    },
    orderNumber: {
      type: String,
      trim: true,
      default: null,
    },
    checkoutSession: {
      type: Schema.Types.ObjectId,
      ref: 'CheckoutSession',
      default: null,
    },
    payment: {
      type: Schema.Types.ObjectId,
      ref: 'Payment',
      default: null,
    },
    couponCodeSnapshot: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    discountAmountPaise: {
      type: Number,
      required: true,
      min: 0,
    },
    shippingDiscountPaise: {
      type: Number,
      default: 0,
      min: 0,
    },
    status: {
      type: String,
      enum: ['pending', 'confirmed', 'released'],
      required: true,
      default: 'pending',
    },
    idempotencyKey: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    failureReason: {
      type: String,
      trim: true,
      default: null,
      maxlength: 240,
    },
    reservedAt: {
      type: Date,
      default: () => new Date(),
    },
    confirmedAt: {
      type: Date,
      default: null,
    },
    releasedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

// Prevent duplicate confirmed/pending redemptions of the same coupon on a single order
CouponRedemptionSchema.index(
  { order: 1, coupon: 1 },
  {
    unique: true,
    partialFilterExpression: {
      order: { $type: 'objectId' },
      status: { $in: ['pending', 'confirmed'] },
    },
  },
);

// Prevent duplicate pending/confirmed redemptions for the same payment attempt
CouponRedemptionSchema.index(
  { payment: 1, coupon: 1 },
  {
    unique: true,
    partialFilterExpression: {
      payment: { $type: 'objectId' },
      status: { $in: ['pending', 'confirmed'] },
    },
  },
);

CouponRedemptionSchema.index({ coupon: 1, customer: 1, status: 1 });
CouponRedemptionSchema.index({ checkoutSession: 1, status: 1 });
CouponRedemptionSchema.index({ coupon: 1, createdAt: -1 });

export function mapCouponRedemptionToDto(doc: ICouponRedemptionDocument): CouponRedemptionDto {
  return {
    id: doc._id.toString(),
    couponId: doc.coupon.toString(),
    couponCodeSnapshot: doc.couponCodeSnapshot,
    customerId: doc.customer.toString(),
    orderId: doc.order ? doc.order.toString() : null,
    orderNumber: doc.orderNumber ?? null,
    checkoutSessionId: doc.checkoutSession ? doc.checkoutSession.toString() : null,
    paymentId: doc.payment ? doc.payment.toString() : null,
    discountAmountPaise: doc.discountAmountPaise,
    discountAmount: paiseToRupees(doc.discountAmountPaise),
    shippingDiscountPaise: doc.shippingDiscountPaise,
    shippingDiscount: paiseToRupees(doc.shippingDiscountPaise),
    status: doc.status,
    idempotencyKey: doc.idempotencyKey,
    failureReason: doc.failureReason ?? null,
    reservedAt: doc.reservedAt.toISOString(),
    confirmedAt: doc.confirmedAt ? doc.confirmedAt.toISOString() : null,
    releasedAt: doc.releasedAt ? doc.releasedAt.toISOString() : null,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export const CouponRedemptionModel = mongoose.model<ICouponRedemptionDocument>(
  'CouponRedemption',
  CouponRedemptionSchema,
);
