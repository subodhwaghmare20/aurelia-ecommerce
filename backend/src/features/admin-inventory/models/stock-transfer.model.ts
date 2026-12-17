import mongoose, { Schema, type Document, type Types } from 'mongoose';

export type StockTransferStatus = 'draft' | 'initiated' | 'in_transit' | 'completed' | 'cancelled';

export interface StockTransferLineItem {
  product: Types.ObjectId;
  variantSku: string | null;
  sku: string;
  productName: string;
  quantity: number;
}

export interface IStockTransferDocument extends Document {
  transferNumber: string;
  sourceWarehouse: Types.ObjectId;
  destinationWarehouse: Types.ObjectId;
  status: StockTransferStatus;
  items: StockTransferLineItem[];
  notes: string;
  idempotencyKey: string | null;
  createdBy: Types.ObjectId;
  dispatchedBy: Types.ObjectId | null;
  completedBy: Types.ObjectId | null;
  cancelledBy: Types.ObjectId | null;
  cancellationReason: string;
  initiatedAt: Date | null;
  inTransitAt: Date | null;
  completedAt: Date | null;
  cancelledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const StockTransferLineItemSchema = new Schema<StockTransferLineItem>(
  {
    product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    variantSku: { type: String, uppercase: true, trim: true, default: null },
    sku: { type: String, required: true, uppercase: true, trim: true, maxlength: 64 },
    productName: { type: String, required: true, trim: true, maxlength: 200 },
    quantity: { type: Number, required: true, min: [1, 'Transfer quantity must be at least 1'] },
  },
  { _id: false },
);

const StockTransferSchema = new Schema<IStockTransferDocument>(
  {
    transferNumber: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
    },
    sourceWarehouse: { type: Schema.Types.ObjectId, ref: 'Warehouse', required: true },
    destinationWarehouse: { type: Schema.Types.ObjectId, ref: 'Warehouse', required: true },
    status: {
      type: String,
      enum: ['draft', 'initiated', 'in_transit', 'completed', 'cancelled'],
      default: 'initiated',
      index: true,
    },
    items: {
      type: [StockTransferLineItemSchema],
      validate: {
        validator: (arr: unknown[]) => Array.isArray(arr) && arr.length > 0,
        message: 'Transfer must include at least one item',
      },
    },
    notes: { type: String, trim: true, maxlength: 500, default: '' },
    idempotencyKey: { type: String, trim: true, maxlength: 128, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    dispatchedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    completedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    cancelledBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    cancellationReason: { type: String, trim: true, maxlength: 300, default: '' },
    initiatedAt: { type: Date, default: null },
    inTransitAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

StockTransferSchema.index({ sourceWarehouse: 1, destinationWarehouse: 1, createdAt: -1 });
StockTransferSchema.index(
  { idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } },
);

export const StockTransferModel = mongoose.model<IStockTransferDocument>(
  'StockTransfer',
  StockTransferSchema,
);
