import mongoose, { Schema, type Document, type Types } from 'mongoose';
import type { ReviewMediaDto, ReviewStatus } from '../types/review.types';

export interface IProductReviewDocument extends Document {
  product: Types.ObjectId;
  customer: Types.ObjectId;
  order: Types.ObjectId | null;
  orderItemId: string | null;
  rating: number;
  title: string;
  description: string;
  images: ReviewMediaDto[];
  videos: ReviewMediaDto[];
  verifiedPurchase: boolean;
  status: ReviewStatus;
  helpfulVotesCount: number;
  reportCount: number;
  moderation: {
    moderatedBy: Types.ObjectId | null;
    moderatedAt: Date | null;
    reason: string | null;
    previousStatus: ReviewStatus | null;
    flaggedAt: Date | null;
  };
  isDeleted: boolean;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const ReviewMediaSchema = new Schema<ReviewMediaDto>(
  {
    url: { type: String, required: true, trim: true },
    storageKey: { type: String, required: true, trim: true },
    storageProvider: {
      type: String,
      enum: ['local-dev', 's3', 'cloudinary'],
      default: 'local-dev',
    },
    mimeType: { type: String, required: true, trim: true },
    sizeBytes: { type: Number, required: true, min: 1 },
    alt: { type: String, trim: true, default: 'Customer review photo' },
  },
  { _id: false },
);

const ProductReviewSchema = new Schema<IProductReviewDocument>(
  {
    product: {
      type: Schema.Types.ObjectId,
      ref: 'Product',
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
    orderItemId: {
      type: String,
      trim: true,
      default: null,
    },
    rating: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
      validate: {
        validator: (val: number) => Number.isInteger(val) && val >= 1 && val <= 5,
        message: 'Rating must be an integer between 1 and 5',
      },
    },
    title: {
      type: String,
      trim: true,
      default: '',
      maxlength: 120,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      minlength: 20,
      maxlength: 2000,
    },
    images: {
      type: [ReviewMediaSchema],
      default: [],
    },
    videos: {
      type: [ReviewMediaSchema],
      default: [],
    },
    verifiedPurchase: {
      type: Boolean,
      required: true,
      default: false,
    },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'hidden', 'flagged'],
      required: true,
      default: 'pending',
    },
    helpfulVotesCount: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    reportCount: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    moderation: {
      moderatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
      moderatedAt: { type: Date, default: null },
      reason: { type: String, trim: true, default: null, maxlength: 400 },
      previousStatus: { type: String, default: null },
      flaggedAt: { type: Date, default: null },
    },
    isDeleted: {
      type: Boolean,
      required: true,
      default: false,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

// Prevent duplicate non-deleted reviews by the same customer for the same product / order item
ProductReviewSchema.index(
  { customer: 1, product: 1, orderItemId: 1 },
  {
    unique: true,
    partialFilterExpression: { isDeleted: false },
  },
);
ProductReviewSchema.index({ product: 1, status: 1, isDeleted: 1, createdAt: -1 });
ProductReviewSchema.index({ product: 1, status: 1, isDeleted: 1, rating: -1 });
ProductReviewSchema.index({ product: 1, status: 1, isDeleted: 1, helpfulVotesCount: -1 });
ProductReviewSchema.index({ customer: 1, isDeleted: 1, createdAt: -1 });
ProductReviewSchema.index({ status: 1, isDeleted: 1, createdAt: -1 });

export const ProductReviewModel = mongoose.model<IProductReviewDocument>(
  'ProductReview',
  ProductReviewSchema,
);
