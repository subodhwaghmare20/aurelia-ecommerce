import mongoose, { Schema, type Document, type Types } from 'mongoose';

export type OrderNoteCategory =
  'general' | 'processing' | 'packing' | 'customer_communication' | 'exception';

export interface IOrderInternalNoteDocument extends Document {
  order: Types.ObjectId;
  orderNumber: string;
  category: OrderNoteCategory;
  content: string;
  createdBy: Types.ObjectId;
  createdByName: string;
  createdByRole: string;
  createdAt: Date;
}

const OrderInternalNoteSchema = new Schema<IOrderInternalNoteDocument>(
  {
    order: {
      type: Schema.Types.ObjectId,
      ref: 'Order',
      required: true,
      index: true,
    },
    orderNumber: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
    },
    category: {
      type: String,
      enum: ['general', 'processing', 'packing', 'customer_communication', 'exception'],
      default: 'general',
    },
    content: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 1000,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    createdByName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    createdByRole: {
      type: String,
      required: true,
      trim: true,
      maxlength: 40,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  },
);

OrderInternalNoteSchema.index({ order: 1, createdAt: -1 });

const rejectNoteMutation = function (this: unknown): never {
  throw new Error('Internal order notes are append-only and cannot be modified or deleted.');
};

OrderInternalNoteSchema.pre('updateOne', rejectNoteMutation);
OrderInternalNoteSchema.pre('updateMany', rejectNoteMutation);
OrderInternalNoteSchema.pre('findOneAndUpdate', rejectNoteMutation);
OrderInternalNoteSchema.pre('replaceOne', rejectNoteMutation);
OrderInternalNoteSchema.pre('deleteOne', rejectNoteMutation);
OrderInternalNoteSchema.pre('findOneAndDelete', rejectNoteMutation);

export const OrderInternalNoteModel = mongoose.model<IOrderInternalNoteDocument>(
  'OrderInternalNote',
  OrderInternalNoteSchema,
);
