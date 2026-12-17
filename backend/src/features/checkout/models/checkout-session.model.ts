import mongoose, { Schema, type Document, type Types } from 'mongoose';
import type {
  CheckoutAddressSnapshotDto,
  CheckoutPricingSnapshotDto,
  CheckoutSessionStatus,
  ShippingMethodCode,
} from '../types/checkout.types';

export interface ICheckoutSessionDocument extends Document {
  user: Types.ObjectId;
  checkoutReference: string;
  cartReference: Types.ObjectId;
  selectedAddressReference: Types.ObjectId | null;
  addressSnapshot: CheckoutAddressSnapshotDto | null;
  appliedCouponCodes: string[];
  shippingMethod: ShippingMethodCode | null;
  pricingSnapshot: CheckoutPricingSnapshotDto | null;
  integrityDigest: string;
  reviewConfirmedAt: Date | null;
  completedAt: Date | null;
  orderReference: Types.ObjectId | null;
  orderPlacementLockedAt: Date | null;
  status: CheckoutSessionStatus;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const CheckoutSessionSchema = new Schema<ICheckoutSessionDocument>(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    checkoutReference: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    cartReference: {
      type: Schema.Types.ObjectId,
      ref: 'Cart',
      required: true,
    },
    selectedAddressReference: {
      type: Schema.Types.ObjectId,
      ref: 'Address',
      default: null,
    },
    addressSnapshot: {
      type: Schema.Types.Mixed,
      default: null,
    },
    appliedCouponCodes: {
      type: [String],
      default: [],
    },
    shippingMethod: {
      type: String,
      enum: ['standard', 'express', null],
      default: null,
    },
    pricingSnapshot: {
      type: Schema.Types.Mixed,
      default: null,
    },
    integrityDigest: {
      type: String,
      required: true,
      default: '',
    },
    reviewConfirmedAt: {
      type: Date,
      default: null,
    },
    completedAt: {
      type: Date,
      default: null,
    },
    orderReference: {
      type: Schema.Types.ObjectId,
      ref: 'Order',
      default: null,
    },
    orderPlacementLockedAt: {
      type: Date,
      default: null,
    },
    status: {
      type: String,
      enum: [
        'address_pending',
        'shipping_pending',
        'review_ready',
        'payment_ready',
        'completed',
        'expired',
      ],
      default: 'address_pending',
    },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

CheckoutSessionSchema.index({ user: 1, updatedAt: -1 });
CheckoutSessionSchema.index({ user: 1, status: 1 });
// Cleanup abandoned sessions 24 hours after expiration so expired checks return 410 gracefully
CheckoutSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 86_400 });

export const CheckoutSessionModel = mongoose.model<ICheckoutSessionDocument>(
  'CheckoutSession',
  CheckoutSessionSchema,
);
