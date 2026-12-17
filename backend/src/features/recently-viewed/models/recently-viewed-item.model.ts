import { Schema, model, type Types } from 'mongoose';

export interface RecentlyViewedItemDocument {
  _id: Types.ObjectId;
  user: Types.ObjectId;
  product: Types.ObjectId;
  viewedAt: Date;
}

const RecentlyViewedItemSchema = new Schema<RecentlyViewedItemDocument>(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    product: {
      type: Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
    },
    viewedAt: {
      type: Date,
      default: () => new Date(),
    },
  },
  {
    timestamps: false,
    collection: 'recently_viewed_items',
  },
);

RecentlyViewedItemSchema.index({ user: 1, product: 1 }, { unique: true });
RecentlyViewedItemSchema.index({ user: 1, viewedAt: -1 });

export const RecentlyViewedItemModel = model<RecentlyViewedItemDocument>(
  'RecentlyViewedItem',
  RecentlyViewedItemSchema,
);
