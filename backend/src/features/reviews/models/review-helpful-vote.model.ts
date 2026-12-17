import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface IReviewHelpfulVoteDocument extends Document {
  review: Types.ObjectId;
  customer: Types.ObjectId;
  createdAt: Date;
}

const ReviewHelpfulVoteSchema = new Schema<IReviewHelpfulVoteDocument>(
  {
    review: {
      type: Schema.Types.ObjectId,
      ref: 'ProductReview',
      required: true,
    },
    customer: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  },
);

// Strict uniqueness: one helpful vote per customer per review
ReviewHelpfulVoteSchema.index({ review: 1, customer: 1 }, { unique: true });

export const ReviewHelpfulVoteModel = mongoose.model<IReviewHelpfulVoteDocument>(
  'ReviewHelpfulVote',
  ReviewHelpfulVoteSchema,
);
