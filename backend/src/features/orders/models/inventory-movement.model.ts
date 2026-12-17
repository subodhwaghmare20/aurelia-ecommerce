import mongoose, { Schema, type Document, type Types } from 'mongoose';

export type InventoryMovementType =
  | 'order_deduction'
  | 'cancellation_restoration'
  | 'opening_stock'
  | 'stock_received'
  | 'stock_adjustment'
  | 'stock_reserved'
  | 'stock_released'
  | 'stock_deducted'
  | 'stock_returned'
  | 'stock_damaged'
  | 'stock_transferred_in'
  | 'stock_transferred_out';

export type InventoryReferenceType =
  'order' | 'transfer' | 'receive' | 'adjustment' | 'manual' | 'return' | 'system';

export interface IInventoryMovementDocument extends Document {
  product: Types.ObjectId;
  variantId: string | null;
  sku: string;
  warehouse: Types.ObjectId | null;
  order: Types.ObjectId | null;
  orderNumber: string | null;
  movementType: InventoryMovementType;
  quantityDelta: number;
  previousStock: number;
  newStock: number;
  reason: string;
  referenceType: InventoryReferenceType;
  referenceId: string | null;
  idempotencyKey: string | null;
  supplierReference: string;
  purchaseReference: string;
  unitCost: number | null;
  createdBy: Types.ObjectId | null;
  createdAt: Date;
}

const INVENTORY_MOVEMENT_TYPES: readonly InventoryMovementType[] = [
  'order_deduction',
  'cancellation_restoration',
  'opening_stock',
  'stock_received',
  'stock_adjustment',
  'stock_reserved',
  'stock_released',
  'stock_deducted',
  'stock_returned',
  'stock_damaged',
  'stock_transferred_in',
  'stock_transferred_out',
];

const InventoryMovementSchema = new Schema<IInventoryMovementDocument>(
  {
    product: {
      type: Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
    },
    variantId: {
      type: String,
      trim: true,
      default: null,
    },
    sku: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    warehouse: {
      type: Schema.Types.ObjectId,
      ref: 'Warehouse',
      default: null,
    },
    order: {
      type: Schema.Types.ObjectId,
      ref: 'Order',
      required: false,
      default: null,
    },
    orderNumber: {
      type: String,
      required: false,
      trim: true,
      uppercase: true,
      default: null,
    },
    movementType: {
      type: String,
      enum: INVENTORY_MOVEMENT_TYPES,
      required: true,
    },
    quantityDelta: {
      type: Number,
      required: true,
    },
    previousStock: {
      type: Number,
      required: true,
      min: 0,
    },
    newStock: {
      type: Number,
      required: true,
      min: 0,
    },
    reason: {
      type: String,
      trim: true,
      maxlength: 300,
      default: '',
    },
    referenceType: {
      type: String,
      enum: ['order', 'transfer', 'receive', 'adjustment', 'manual', 'return', 'system'],
      default: 'order',
    },
    referenceId: {
      type: String,
      trim: true,
      maxlength: 120,
      default: null,
    },
    idempotencyKey: {
      type: String,
      trim: true,
      maxlength: 128,
      default: null,
    },
    supplierReference: {
      type: String,
      trim: true,
      maxlength: 120,
      default: '',
    },
    purchaseReference: {
      type: String,
      trim: true,
      maxlength: 120,
      default: '',
    },
    unitCost: {
      type: Number,
      min: 0,
      default: null,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  },
);

InventoryMovementSchema.index({ product: 1, createdAt: -1 });
InventoryMovementSchema.index({ warehouse: 1, createdAt: -1 });
InventoryMovementSchema.index({ movementType: 1, createdAt: -1 });
InventoryMovementSchema.index({ sku: 1, createdAt: -1 });
InventoryMovementSchema.index({ order: 1 });
InventoryMovementSchema.index({ referenceId: 1 });
InventoryMovementSchema.index(
  { idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } },
);

const rejectMovementMutation = function (this: unknown) {
  throw new Error(
    'Inventory movement history records are immutable and cannot be modified or deleted.',
  );
};

InventoryMovementSchema.pre('updateOne', rejectMovementMutation);
InventoryMovementSchema.pre('updateMany', rejectMovementMutation);
InventoryMovementSchema.pre('findOneAndUpdate', rejectMovementMutation);
InventoryMovementSchema.pre('findOneAndReplace', rejectMovementMutation);
InventoryMovementSchema.pre('replaceOne', rejectMovementMutation);
InventoryMovementSchema.pre('deleteOne', rejectMovementMutation);
InventoryMovementSchema.pre('findOneAndDelete', rejectMovementMutation);

export const InventoryMovementModel = mongoose.model<IInventoryMovementDocument>(
  'InventoryMovement',
  InventoryMovementSchema,
);
