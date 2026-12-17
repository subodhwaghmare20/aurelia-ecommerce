import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface IInventoryItemDocument extends Document {
  product: Types.ObjectId;
  variantSku: string | null;
  sku: string;
  warehouse: Types.ObjectId;
  physicalStock: number;
  reservedStock: number;
  reorderLevel: number;
  maxStockLevel: number | null;
  lastCostPrice: number | null;
  lastReceivedAt: Date | null;
  lastAdjustedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export function computeAvailableToSell(physicalStock: number, reservedStock: number): number {
  return Math.max(0, Math.floor(physicalStock) - Math.floor(reservedStock));
}

const InventoryItemSchema = new Schema<IInventoryItemDocument>(
  {
    product: {
      type: Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
    },
    variantSku: {
      type: String,
      uppercase: true,
      trim: true,
      default: null,
    },
    sku: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      maxlength: 64,
    },
    warehouse: {
      type: Schema.Types.ObjectId,
      ref: 'Warehouse',
      required: true,
    },
    physicalStock: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'Physical stock cannot be negative'],
    },
    reservedStock: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'Reserved stock cannot be negative'],
    },
    reorderLevel: {
      type: Number,
      required: true,
      default: 10,
      min: [0, 'Reorder level cannot be negative'],
    },
    maxStockLevel: {
      type: Number,
      min: [0, 'Max stock level cannot be negative'],
      default: null,
    },
    lastCostPrice: {
      type: Number,
      min: [0, 'Cost price cannot be negative'],
      default: null,
    },
    lastReceivedAt: { type: Date, default: null },
    lastAdjustedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

InventoryItemSchema.index({ product: 1, variantSku: 1, warehouse: 1 }, { unique: true });
InventoryItemSchema.index({ warehouse: 1, sku: 1 });
InventoryItemSchema.index({ physicalStock: 1, reservedStock: 1, reorderLevel: 1 });

export const InventoryItemModel = mongoose.model<IInventoryItemDocument>(
  'InventoryItem',
  InventoryItemSchema,
);
