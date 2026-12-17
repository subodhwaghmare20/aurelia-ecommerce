import mongoose, { Schema, type Document, type Types } from 'mongoose';
import type { ReviewReportReason } from '../types/review.types';

export interface IReviewReportDocument extends Document {
  review: Types.ObjectId;
  reporter: Types.ObjectId;
  reason: ReviewReportReason;
  details: string | null;
  createdAt: Date;
}

const ReviewReportSchema = new Schema<IReviewReportDocument>(
  {
    review: {
      type: Schema.Types.ObjectId,
      ref: 'ProductReview',
      required: true,
    },
    reporter: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    reason: {
      type: String,
      enum: ['spam', 'offensive', 'irrelevant', 'fake_review', 'advertising', 'other'],
      required: true,
    },
    details: {
      type: String,
      trim: true,
      default: null,
      maxlength: 400,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  },
);

// Prevent duplicate reporting by the same customer for the same review
ReviewReportSchema.index({ review: 1, reporter: 1 }, { unique: true });
ReviewReportSchema.index({ review: 1, createdAt: -1 });

export const ReviewReportModel = mongoose.model<IReviewReportDocument>(
  'ReviewReport',
  ReviewReportSchema,
);
