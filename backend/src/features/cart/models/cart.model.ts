import mongoose, { Schema, type Document, type Types } from 'mongoose';
import { CART_RULES } from '../config/cart-rules.config';

export interface ICartItemSubdocument {
  _id: Types.ObjectId;
  product: Types.ObjectId;
  variantId: string | null;
  quantity: number;
  priceSnapshotPaise: number;
  addedAt: Date;
  updatedAt: Date;
}

export interface ICartDocument extends Document {
  user?: Types.ObjectId | null;
  guestCartTokenHash?: string | null;
  items: Types.DocumentArray<ICartItemSubdocument>;
  appliedCouponCodes: string[];
  currency: string;
  expiresAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const CartItemSchema = new Schema<ICartItemSubdocument>(
  {
    product: {
      type: Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
    },
    variantId: {
      type: String,
      trim: true,
      default: null,
    },
    quantity: {
      type: Number,
      required: true,
      min: [1, 'Quantity must be at least 1'],
      max: [CART_RULES.MAX_QUANTITY_PER_ITEM, 'Quantity exceeds maximum limit per item'],
    },
    priceSnapshotPaise: {
      type: Number,
      required: true,
      min: [0, 'Price snapshot cannot be negative'],
    },
    addedAt: {
      type: Date,
      default: () => new Date(),
    },
    updatedAt: {
      type: Date,
      default: () => new Date(),
    },
  },
  {
    _id: true,
  },
);

const CartSchema = new Schema<ICartDocument>(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: undefined,
    },
    guestCartTokenHash: {
      type: String,
      default: undefined,
    },
    items: {
      type: [CartItemSchema],
      default: [],
    },
    appliedCouponCodes: {
      type: [String],
      default: [],
    },
    currency: {
      type: String,
      uppercase: true,
      trim: true,
      default: CART_RULES.CURRENCY,
    },
    expiresAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

// Strictly enforce one cart document per authenticated customer (only when user ObjectId is present)
CartSchema.index(
  { user: 1 },
  {
    unique: true,
    partialFilterExpression: { user: { $type: 'objectId' } },
  },
);

// Strictly enforce one cart document per guest token hash (only when hash string is present)
CartSchema.index(
  { guestCartTokenHash: 1 },
  {
    unique: true,
    partialFilterExpression: { guestCartTokenHash: { $type: 'string' } },
  },
);

// Automatically expire abandoned guest carts via MongoDB TTL index when expiresAt is in the past
CartSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

CartSchema.index({ 'items.product': 1 });

export const CartModel = mongoose.model<ICartDocument>('Cart', CartSchema);
