import mongoose, { Schema, type Document, type Types } from 'mongoose';
import type { QaStatus } from '../types/review.types';

export interface IProductQuestionDocument extends Document {
  product: Types.ObjectId;
  customer: Types.ObjectId;
  questionText: string;
  status: QaStatus;
  moderation: {
    moderatedBy: Types.ObjectId | null;
    moderatedAt: Date | null;
    reason: string | null;
  };
  isDeleted: boolean;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const ProductQuestionSchema = new Schema<IProductQuestionDocument>(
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
    questionText: {
      type: String,
      required: true,
      trim: true,
      minlength: 10,
      maxlength: 500,
    },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'hidden'],
      required: true,
      default: 'pending',
    },
    moderation: {
      moderatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
      moderatedAt: { type: Date, default: null },
      reason: { type: String, trim: true, default: null, maxlength: 400 },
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

ProductQuestionSchema.index({ product: 1, status: 1, isDeleted: 1, createdAt: -1 });
ProductQuestionSchema.index({ customer: 1, isDeleted: 1, createdAt: -1 });
ProductQuestionSchema.index({ status: 1, isDeleted: 1, createdAt: -1 });

export const ProductQuestionModel = mongoose.model<IProductQuestionDocument>(
  'ProductQuestion',
  ProductQuestionSchema,
);
