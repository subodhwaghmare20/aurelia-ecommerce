import mongoose, { Schema, type Document, type Types } from 'mongoose';
import type { AnswerAuthorType, QaStatus } from '../types/review.types';

export interface IProductAnswerDocument extends Document {
  question: Types.ObjectId;
  product: Types.ObjectId;
  author: Types.ObjectId;
  answerText: string;
  authorType: AnswerAuthorType;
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

const ProductAnswerSchema = new Schema<IProductAnswerDocument>(
  {
    question: {
      type: Schema.Types.ObjectId,
      ref: 'ProductQuestion',
      required: true,
    },
    product: {
      type: Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
    },
    author: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    answerText: {
      type: String,
      required: true,
      trim: true,
      minlength: 5,
      maxlength: 1500,
    },
    authorType: {
      type: String,
      enum: ['customer', 'verified_purchaser', 'admin', 'support'],
      required: true,
      default: 'customer',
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

ProductAnswerSchema.index({ question: 1, status: 1, isDeleted: 1, createdAt: 1 });
ProductAnswerSchema.index({ product: 1, status: 1, isDeleted: 1 });

export const ProductAnswerModel = mongoose.model<IProductAnswerDocument>(
  'ProductAnswer',
  ProductAnswerSchema,
);
