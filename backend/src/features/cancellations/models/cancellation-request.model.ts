import { Schema, model, type Document, type Types } from 'mongoose';
import { paiseToRupees } from '../../cart/config/cart-rules.config';
import {
  CANCELLATION_REQUEST_STATUSES,
  type CancellationRequestDto,
  type CancellationRequestStatus,
  type CancellationType,
} from '../types/cancellation.types';

export interface ICancellationItemSubdoc {
  orderItemId: Types.ObjectId;
  product: Types.ObjectId;
  productName: string;
  sku: string;
  variantId: string | null;
  orderedQuantity: number;
  requestedQuantity: number;
  refundableAmountPaise: number;
}

export interface ICancellationRequestDocument extends Document {
  cancellationNumber: string;
  customer: Types.ObjectId;
  order: Types.ObjectId;
  orderNumber: string;
  cancellationType: CancellationType;
  items: ICancellationItemSubdoc[];
  reason: string;
  status: CancellationRequestStatus;
  adminDecision: {
    decision: 'approved' | 'rejected' | null;
    decidedBy: Types.ObjectId | null;
    decidedAt: Date | null;
    decisionReason: string | null;
  };
  inventoryRestored: boolean;
  inventoryMovementIds: Types.ObjectId[];
  refund: Types.ObjectId | null;
  refundReference: string | null;
  refundAmountPaise: number;
  createdAt: Date;
  updatedAt: Date;
}

const CancellationItemSchema = new Schema<ICancellationItemSubdoc>(
  {
    orderItemId: { type: Schema.Types.ObjectId, required: true },
    product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    productName: { type: String, required: true, trim: true },
    sku: { type: String, required: true, trim: true, uppercase: true },
    variantId: { type: String, trim: true, default: null },
    orderedQuantity: { type: Number, required: true, min: 1 },
    requestedQuantity: { type: Number, required: true, min: 1 },
    refundableAmountPaise: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const CancellationRequestSchema = new Schema<ICancellationRequestDocument>(
  {
    cancellationNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
    },
    customer: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    order: { type: Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    orderNumber: { type: String, required: true, trim: true, uppercase: true, index: true },
    cancellationType: {
      type: String,
      enum: ['full', 'partial'],
      required: true,
    },
    items: { type: [CancellationItemSchema], required: true },
    reason: { type: String, required: true, trim: true, maxlength: 1000 },
    status: {
      type: String,
      enum: CANCELLATION_REQUEST_STATUSES,
      default: 'pending_review',
      index: true,
    },
    adminDecision: {
      decision: { type: String, enum: ['approved', 'rejected', null], default: null },
      decidedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
      decidedAt: { type: Date, default: null },
      decisionReason: { type: String, default: null, maxlength: 1000 },
    },
    inventoryRestored: { type: Boolean, default: false },
    inventoryMovementIds: [{ type: Schema.Types.ObjectId, ref: 'InventoryMovement' }],
    refund: { type: Schema.Types.ObjectId, ref: 'Refund', default: null },
    refundReference: { type: String, default: null, trim: true },
    refundAmountPaise: { type: Number, default: 0, min: 0 },
  },
  {
    timestamps: true,
    collection: 'cancellation_requests',
  },
);

CancellationRequestSchema.index({ order: 1, status: 1 });
CancellationRequestSchema.index({ customer: 1, createdAt: -1 });

export const CancellationRequestModel = model<ICancellationRequestDocument>(
  'CancellationRequest',
  CancellationRequestSchema,
);

export function mapCancellationRequestToDto(
  doc: ICancellationRequestDocument,
  customerInfo?: { readonly name: string; readonly email: string },
): CancellationRequestDto {
  return {
    id: doc._id.toString(),
    cancellationNumber: doc.cancellationNumber,
    orderId: doc.order.toString(),
    orderNumber: doc.orderNumber,
    customerId: doc.customer.toString(),
    ...(customerInfo ? { customerName: customerInfo.name, customerEmail: customerInfo.email } : {}),
    cancellationType: doc.cancellationType,
    items: (doc.items ?? []).map((item) => ({
      orderItemId: item.orderItemId.toString(),
      productId: item.product.toString(),
      productName: item.productName,
      sku: item.sku,
      variantId: item.variantId ?? null,
      orderedQuantity: item.orderedQuantity,
      requestedQuantity: item.requestedQuantity,
      refundableAmountPaise: item.refundableAmountPaise,
      refundableAmount: paiseToRupees(item.refundableAmountPaise),
    })),
    reason: doc.reason,
    status: doc.status,
    adminDecision: {
      decision: doc.adminDecision?.decision ?? null,
      decidedAt: doc.adminDecision?.decidedAt ? doc.adminDecision.decidedAt.toISOString() : null,
      decisionReason: doc.adminDecision?.decisionReason ?? null,
    },
    inventoryRestored: Boolean(doc.inventoryRestored),
    refundId: doc.refund ? doc.refund.toString() : null,
    refundReference: doc.refundReference ?? null,
    refundAmountPaise: doc.refundAmountPaise,
    refundAmount: paiseToRupees(doc.refundAmountPaise),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}
