import { Schema, model, type Types } from 'mongoose';

export interface WishlistItemDocument {
  _id: Types.ObjectId;
  user: Types.ObjectId;
  product: Types.ObjectId;
  addedAt: Date;
}

const WishlistItemSchema = new Schema<WishlistItemDocument>(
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
    addedAt: {
      type: Date,
      default: () => new Date(),
    },
  },
  {
    timestamps: false,
    collection: 'wishlist_items',
  },
);

// Prevent duplicate customer-product combinations
WishlistItemSchema.index({ user: 1, product: 1 }, { unique: true });
// Efficient sorted pagination
WishlistItemSchema.index({ user: 1, addedAt: -1 });

export const WishlistItemModel = model<WishlistItemDocument>('WishlistItem', WishlistItemSchema);
