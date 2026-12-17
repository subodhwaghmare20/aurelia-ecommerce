import mongoose, { Schema, type Document, type Types } from 'mongoose';
import type { ShippingMethodCode } from '../../checkout/types/checkout.types';

export type ShipmentStatus =
  | 'pending'
  | 'ready_to_ship'
  | 'packed'
  | 'shipped'
  | 'in_transit'
  | 'out_for_delivery'
  | 'delivered'
  | 'delivery_failed'
  | 'returned_to_sender'
  | 'cancelled';

export type ShippingCostSource = 'configured_rate' | 'manual_entry' | 'provider_quote';

export interface IShipmentItemSubdocument {
  orderItemId: Types.ObjectId;
  product: Types.ObjectId;
  productName: string;
  sku: string;
  variantId: string | null;
  quantity: number;
}

export interface IShipmentDocument extends Document {
  shipmentNumber: string;
  order: Types.ObjectId;
  orderNumber: string;
  customer: Types.ObjectId;
  warehouse: Types.ObjectId;
  carrierCode: string;
  carrierName: string;
  carrierService: string;
  isManualCarrier: boolean;
  providerShipmentId: string | null;
  trackingNumber: string | null;
  trackingUrl: string | null;
  shippingMethod: ShippingMethodCode;
  status: ShipmentStatus;
  items: IShipmentItemSubdocument[];
  packageCount: number;
  packageWeightGrams: number | null;
  dimensions: {
    lengthCm: number | null;
    widthCm: number | null;
    heightCm: number | null;
  };
  shippingCostPaise: number;
  shippingCostSource: ShippingCostSource;
  shippingReference: string;
  notes: string;
  label: {
    available: boolean;
    storageKey: string | null;
    externalUrl: string | null;
    fileName: string | null;
    mimeType: string | null;
  };
  idempotencyKey: string | null;
  shippedAt: Date | null;
  estimatedDeliveryAt: Date | null;
  deliveredAt: Date | null;
  cancelledAt: Date | null;
  cancellationReason: string;
  createdBy: Types.ObjectId;
  updatedBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

export const SHIPMENT_STATUSES: readonly ShipmentStatus[] = [
  'pending',
  'ready_to_ship',
  'packed',
  'shipped',
  'in_transit',
  'out_for_delivery',
  'delivered',
  'delivery_failed',
  'returned_to_sender',
  'cancelled',
];

export const SHIPMENT_STATUS_RANK: Readonly<Record<ShipmentStatus, number>> = {
  pending: 1,
  ready_to_ship: 2,
  packed: 3,
  shipped: 4,
  in_transit: 5,
  out_for_delivery: 6,
  delivered: 7,
  delivery_failed: 6,
  returned_to_sender: 8,
  cancelled: 9,
};

export const SHIPMENT_TRANSITIONS: Readonly<Record<ShipmentStatus, readonly ShipmentStatus[]>> = {
  pending: ['ready_to_ship', 'packed', 'shipped', 'cancelled'],
  ready_to_ship: ['packed', 'shipped', 'cancelled'],
  packed: ['shipped', 'cancelled'],
  shipped: ['in_transit', 'out_for_delivery', 'delivered', 'delivery_failed'],
  in_transit: ['out_for_delivery', 'delivered', 'delivery_failed', 'returned_to_sender'],
  out_for_delivery: ['delivered', 'delivery_failed', 'returned_to_sender'],
  delivered: ['returned_to_sender'],
  delivery_failed: ['out_for_delivery', 'in_transit', 'delivered', 'returned_to_sender'],
  returned_to_sender: [],
  cancelled: [],
};

export function canTransitionShipmentStatus(from: ShipmentStatus, to: ShipmentStatus): boolean {
  if (from === to) {
    return false;
  }
  return SHIPMENT_TRANSITIONS[from].includes(to);
}

const ShipmentItemSchema = new Schema<IShipmentItemSubdocument>(
  {
    orderItemId: { type: Schema.Types.ObjectId, required: true },
    product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    productName: { type: String, required: true, trim: true, maxlength: 220 },
    sku: { type: String, required: true, trim: true, uppercase: true },
    variantId: { type: String, trim: true, uppercase: true, default: null },
    quantity: { type: Number, required: true, min: 1 },
  },
  { _id: false },
);

const ShipmentSchema = new Schema<IShipmentDocument>(
  {
    shipmentNumber: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
    },
    order: { type: Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    orderNumber: { type: String, required: true, uppercase: true, trim: true },
    customer: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    warehouse: { type: Schema.Types.ObjectId, ref: 'Warehouse', required: true },
    carrierCode: { type: String, required: true, lowercase: true, trim: true, default: 'manual' },
    carrierName: { type: String, required: true, trim: true, maxlength: 120 },
    carrierService: { type: String, trim: true, maxlength: 120, default: 'Standard Surface' },
    isManualCarrier: { type: Boolean, default: true },
    providerShipmentId: { type: String, trim: true, maxlength: 120, default: null },
    trackingNumber: { type: String, trim: true, maxlength: 120, default: null },
    trackingUrl: { type: String, trim: true, maxlength: 500, default: null },
    shippingMethod: { type: String, enum: ['standard', 'express'], required: true },
    status: {
      type: String,
      enum: SHIPMENT_STATUSES,
      default: 'pending',
      index: true,
    },
    items: {
      type: [ShipmentItemSchema],
      validate: [
        (arr: unknown[]) => Array.isArray(arr) && arr.length > 0,
        'Shipment requires items',
      ],
    },
    packageCount: { type: Number, required: true, min: 1, default: 1 },
    packageWeightGrams: { type: Number, min: 1, default: null },
    dimensions: {
      lengthCm: { type: Number, min: 0, default: null },
      widthCm: { type: Number, min: 0, default: null },
      heightCm: { type: Number, min: 0, default: null },
    },
    shippingCostPaise: { type: Number, min: 0, default: 0 },
    shippingCostSource: {
      type: String,
      enum: ['configured_rate', 'manual_entry', 'provider_quote'],
      default: 'configured_rate',
    },
    shippingReference: { type: String, trim: true, maxlength: 120, default: '' },
    notes: { type: String, trim: true, maxlength: 800, default: '' },
    label: {
      available: { type: Boolean, default: false },
      storageKey: { type: String, trim: true, default: null },
      externalUrl: { type: String, trim: true, default: null },
      fileName: { type: String, trim: true, default: null },
      mimeType: { type: String, trim: true, default: null },
    },
    idempotencyKey: { type: String, trim: true, maxlength: 128, default: null },
    shippedAt: { type: Date, default: null },
    estimatedDeliveryAt: { type: Date, default: null },
    deliveredAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    cancellationReason: { type: String, trim: true, maxlength: 300, default: '' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

ShipmentSchema.index({ order: 1, status: 1, createdAt: -1 });
ShipmentSchema.index({ trackingNumber: 1 });
ShipmentSchema.index({ warehouse: 1, status: 1 });
ShipmentSchema.index({ carrierCode: 1, createdAt: -1 });
ShipmentSchema.index(
  { idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } },
);

export const ShipmentModel = mongoose.model<IShipmentDocument>('Shipment', ShipmentSchema);
