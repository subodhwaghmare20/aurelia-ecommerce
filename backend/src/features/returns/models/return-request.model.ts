import { Schema, model, type Document, type Types } from 'mongoose';
import { envConfig } from '../../../config/env.config';
import { localStorageProvider } from '../../../storage/local-storage.provider';
import { paiseToRupees } from '../../cart/config/cart-rules.config';
import type { PrivateAttachmentDto } from '../../support/types/support.types';
import {
  RETURN_ITEM_CONDITIONS,
  RETURN_REQUESTED_RESOLUTIONS,
  RETURN_STATUSES,
  type ReturnInspectionDto,
  type ReturnInspectionItemResultDto,
  type ReturnInternalNoteDto,
  type ReturnItemCondition,
  type ReturnItemSnapshotDto,
  type ReturnPolicySnapshotDto,
  type ReturnRequestAdminDto,
  type ReturnRequestCustomerDto,
  type ReturnRequestedResolution,
  type ReturnStatus,
  type ReturnStatusHistoryEventDto,
} from '../types/return.types';

export interface IReturnAttachmentSubdoc {
  _id: Types.ObjectId;
  fileName: string;
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
  uploadedBy: Types.ObjectId;
  createdAt: Date;
}

export interface IReturnItemSubdoc {
  orderItemId: Types.ObjectId;
  product: Types.ObjectId;
  productName: string;
  productSlug: string;
  sku: string;
  variantId: string | null;
  productImage: string;
  selectedVariant: Record<string, string>;
  orderedQuantity: number;
  requestedQuantity: number;
  refundableAmountPaise: number;
}

export interface IReturnStatusHistorySubdoc {
  previousStatus: ReturnStatus | null;
  newStatus: ReturnStatus;
  changedBy: Types.ObjectId | null;
  changedByRole: string;
  reason: string;
  note: string | null;
  occurredAt: Date;
}

export interface IReturnInspectionSubdoc {
  inspectedBy: Types.ObjectId | null;
  inspectedByName: string;
  inspectedAt: Date;
  overallResult: 'passed' | 'failed' | 'partial';
  notes: string;
  itemResults: Array<{
    orderItemId: Types.ObjectId;
    sku: string;
    quantityReceived: number;
    condition: string;
    passed: boolean;
    restockable: boolean;
    restockQuantity: number;
    notes: string;
  }>;
  evidenceAttachments: IReturnAttachmentSubdoc[];
  inventoryRestocked: boolean;
  inventoryMovementIds: Types.ObjectId[];
}

export interface IReturnInternalNoteSubdoc {
  _id: Types.ObjectId;
  author: Types.ObjectId | null;
  authorName: string;
  note: string;
  createdAt: Date;
}

export interface IReturnRequestDocument extends Document {
  returnNumber: string;
  customer: Types.ObjectId;
  order: Types.ObjectId;
  orderNumber: string;
  items: IReturnItemSubdoc[];
  reasonCode: string;
  reasonLabel: string;
  detailedExplanation: string;
  productCondition: ReturnItemCondition;
  requestedResolution: ReturnRequestedResolution;
  evidenceAttachments: IReturnAttachmentSubdoc[];
  status: ReturnStatus;
  adminDecision: {
    decision: 'approved' | 'rejected' | null;
    decidedBy: Types.ObjectId | null;
    decidedAt: Date | null;
    rejectionReason: string | null;
    notes: string | null;
  };
  pickupDetails: {
    carrierName: string | null;
    trackingNumber: string | null;
    scheduledAt: Date | null;
    note: string | null;
  } | null;
  returnShipmentReference: string | null;
  inspection: IReturnInspectionSubdoc | null;
  internalNotes: IReturnInternalNoteSubdoc[];
  policySnapshot: ReturnPolicySnapshotDto;
  estimatedRefundPaise: number;
  refund: Types.ObjectId | null;
  refundReference: string | null;
  statusHistory: IReturnStatusHistorySubdoc[];
  createdAt: Date;
  updatedAt: Date;
}

const ReturnAttachmentSchema = new Schema<IReturnAttachmentSubdoc>(
  {
    fileName: { type: String, required: true, trim: true, maxlength: 200 },
    storageKey: { type: String, required: true, trim: true, maxlength: 300 },
    mimeType: { type: String, required: true, trim: true, maxlength: 100 },
    sizeBytes: { type: Number, required: true, min: 1 },
    uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    createdAt: { type: Date, default: () => new Date() },
  },
  { _id: true },
);

const ReturnItemSchema = new Schema<IReturnItemSubdoc>(
  {
    orderItemId: { type: Schema.Types.ObjectId, required: true },
    product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    productName: { type: String, required: true, trim: true },
    productSlug: { type: String, required: true, trim: true },
    sku: { type: String, required: true, trim: true, uppercase: true },
    variantId: { type: String, trim: true, default: null },
    productImage: { type: String, default: '' },
    selectedVariant: { type: Schema.Types.Mixed, default: {} },
    orderedQuantity: { type: Number, required: true, min: 1 },
    requestedQuantity: { type: Number, required: true, min: 1 },
    refundableAmountPaise: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const ReturnStatusHistorySchema = new Schema<IReturnStatusHistorySubdoc>(
  {
    previousStatus: { type: String, default: null },
    newStatus: { type: String, enum: RETURN_STATUSES, required: true },
    changedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    changedByRole: { type: String, required: true, trim: true },
    reason: { type: String, default: '', maxlength: 500 },
    note: { type: String, default: null, maxlength: 1000 },
    occurredAt: { type: Date, default: () => new Date() },
  },
  { _id: false },
);

const ReturnInternalNoteSchema = new Schema<IReturnInternalNoteSubdoc>(
  {
    author: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    authorName: { type: String, required: true, trim: true, maxlength: 120 },
    note: { type: String, required: true, trim: true, maxlength: 2000 },
    createdAt: { type: Date, default: () => new Date() },
  },
  { _id: true },
);

const ReturnRequestSchema = new Schema<IReturnRequestDocument>(
  {
    returnNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
    },
    customer: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    order: { type: Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    orderNumber: { type: String, required: true, trim: true, uppercase: true, index: true },
    items: { type: [ReturnItemSchema], required: true },
    reasonCode: { type: String, required: true, trim: true, maxlength: 64 },
    reasonLabel: { type: String, required: true, trim: true, maxlength: 160 },
    detailedExplanation: { type: String, required: true, trim: true, maxlength: 3000 },
    productCondition: {
      type: String,
      enum: RETURN_ITEM_CONDITIONS,
      required: true,
    },
    requestedResolution: {
      type: String,
      enum: RETURN_REQUESTED_RESOLUTIONS,
      default: 'refund',
    },
    evidenceAttachments: { type: [ReturnAttachmentSchema], default: [] },
    status: {
      type: String,
      enum: RETURN_STATUSES,
      default: 'requested',
      index: true,
    },
    adminDecision: {
      decision: { type: String, enum: ['approved', 'rejected', null], default: null },
      decidedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
      decidedAt: { type: Date, default: null },
      rejectionReason: { type: String, default: null, maxlength: 1000 },
      notes: { type: String, default: null, maxlength: 1000 },
    },
    pickupDetails: {
      type: {
        carrierName: { type: String, default: null, maxlength: 120 },
        trackingNumber: { type: String, default: null, maxlength: 120 },
        scheduledAt: { type: Date, default: null },
        note: { type: String, default: null, maxlength: 500 },
      },
      default: null,
    },
    returnShipmentReference: { type: String, default: null, trim: true, maxlength: 120 },
    inspection: {
      type: {
        inspectedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
        inspectedByName: { type: String, default: '', maxlength: 120 },
        inspectedAt: { type: Date },
        overallResult: { type: String, enum: ['passed', 'failed', 'partial'] },
        notes: { type: String, default: '', maxlength: 2000 },
        itemResults: [
          {
            orderItemId: { type: Schema.Types.ObjectId, required: true },
            sku: { type: String, required: true },
            quantityReceived: { type: Number, required: true, min: 0 },
            condition: { type: String, required: true, maxlength: 80 },
            passed: { type: Boolean, required: true },
            restockable: { type: Boolean, required: true },
            restockQuantity: { type: Number, required: true, min: 0 },
            notes: { type: String, default: '', maxlength: 500 },
          },
        ],
        evidenceAttachments: { type: [ReturnAttachmentSchema], default: [] },
        inventoryRestocked: { type: Boolean, default: false },
        inventoryMovementIds: [{ type: Schema.Types.ObjectId, ref: 'InventoryMovement' }],
      },
      default: null,
    },
    internalNotes: { type: [ReturnInternalNoteSchema], default: [] },
    policySnapshot: { type: Schema.Types.Mixed, required: true },
    estimatedRefundPaise: { type: Number, required: true, min: 0 },
    refund: { type: Schema.Types.ObjectId, ref: 'Refund', default: null },
    refundReference: { type: String, default: null, trim: true },
    statusHistory: { type: [ReturnStatusHistorySchema], default: [] },
  },
  {
    timestamps: true,
    collection: 'return_requests',
  },
);

ReturnRequestSchema.index({ customer: 1, createdAt: -1 });
ReturnRequestSchema.index({ order: 1, status: 1 });
ReturnRequestSchema.index({ status: 1, updatedAt: -1 });

export const ReturnRequestModel = model<IReturnRequestDocument>(
  'ReturnRequest',
  ReturnRequestSchema,
);

function mapReturnAttachment(
  returnId: string,
  att: IReturnAttachmentSubdoc,
  isAdminRoute: boolean,
): PrivateAttachmentDto {
  const attId = att._id.toString();
  const { exp, sig } = localStorageProvider.signPrivateAttachmentQuery({
    storageKey: att.storageKey,
    resourceId: returnId,
  });
  const basePath = isAdminRoute
    ? `/api/${envConfig.apiVersion}/admin/returns/${returnId}/attachments/${attId}`
    : `/api/${envConfig.apiVersion}/returns/${returnId}/attachments/${attId}`;
  return {
    id: attId,
    fileName: att.fileName,
    mimeType: att.mimeType,
    sizeBytes: att.sizeBytes,
    accessUrl: `${basePath}?exp=${exp}&sig=${sig}`,
    createdAt: att.createdAt.toISOString(),
  };
}

export function mapReturnRequestToCustomerDto(
  doc: IReturnRequestDocument,
): ReturnRequestCustomerDto {
  const id = doc._id.toString();
  const items: ReturnItemSnapshotDto[] = (doc.items ?? []).map((item) => ({
    orderItemId: item.orderItemId.toString(),
    productId: item.product.toString(),
    productName: item.productName,
    productSlug: item.productSlug,
    sku: item.sku,
    variantId: item.variantId ?? null,
    productImage: item.productImage ?? '',
    selectedVariant: item.selectedVariant ?? {},
    orderedQuantity: item.orderedQuantity,
    requestedQuantity: item.requestedQuantity,
    refundableAmountPaise: item.refundableAmountPaise,
    refundableAmount: paiseToRupees(item.refundableAmountPaise),
  }));

  const statusHistory: ReturnStatusHistoryEventDto[] = (doc.statusHistory ?? []).map((h) => ({
    previousStatus: h.previousStatus,
    newStatus: h.newStatus,
    changedBy: h.changedBy ? h.changedBy.toString() : null,
    changedByRole: h.changedByRole,
    reason: h.reason,
    note: h.note ?? null,
    occurredAt: h.occurredAt.toISOString(),
  }));

  const canCancel = ['requested', 'under_review', 'approved', 'pickup_scheduled'].includes(
    doc.status,
  );

  return {
    id,
    returnNumber: doc.returnNumber,
    orderId: doc.order.toString(),
    orderNumber: doc.orderNumber,
    status: doc.status,
    reasonCode: doc.reasonCode,
    reasonLabel: doc.reasonLabel,
    detailedExplanation: doc.detailedExplanation,
    productCondition: doc.productCondition,
    requestedResolution: doc.requestedResolution,
    items,
    evidenceAttachments: (doc.evidenceAttachments ?? []).map((a) =>
      mapReturnAttachment(id, a, false),
    ),
    policySnapshot: doc.policySnapshot,
    estimatedRefundPaise: doc.estimatedRefundPaise,
    estimatedRefundAmount: paiseToRupees(doc.estimatedRefundPaise),
    adminDecision: {
      decision: doc.adminDecision?.decision ?? null,
      decidedAt: doc.adminDecision?.decidedAt ? doc.adminDecision.decidedAt.toISOString() : null,
      rejectionReason: doc.adminDecision?.rejectionReason ?? null,
      notes: doc.adminDecision?.notes ?? null,
    },
    pickupDetails: doc.pickupDetails
      ? {
          carrierName: doc.pickupDetails.carrierName ?? null,
          trackingNumber: doc.pickupDetails.trackingNumber ?? null,
          scheduledAt: doc.pickupDetails.scheduledAt
            ? doc.pickupDetails.scheduledAt.toISOString()
            : null,
          note: doc.pickupDetails.note ?? null,
        }
      : null,
    inspectionSummary: doc.inspection
      ? {
          overallResult: doc.inspection.overallResult,
          inspectedAt: doc.inspection.inspectedAt.toISOString(),
          notes: doc.inspection.notes,
        }
      : null,
    refundId: doc.refund ? doc.refund.toString() : null,
    refundReference: doc.refundReference ?? null,
    statusHistory,
    canCancel,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export function mapReturnRequestToAdminDto(input: {
  readonly doc: IReturnRequestDocument;
  readonly customerName: string;
  readonly customerEmail: string;
}): ReturnRequestAdminDto {
  const { doc } = input;
  const id = doc._id.toString();
  const base = mapReturnRequestToCustomerDto(doc);

  let inspection: ReturnInspectionDto | null = null;
  if (doc.inspection) {
    const itemResults: ReturnInspectionItemResultDto[] = (doc.inspection.itemResults ?? []).map(
      (ir) => ({
        orderItemId: ir.orderItemId.toString(),
        sku: ir.sku,
        quantityReceived: ir.quantityReceived,
        condition: ir.condition,
        passed: Boolean(ir.passed),
        restockable: Boolean(ir.restockable),
        restockQuantity: ir.restockQuantity,
        notes: ir.notes ?? '',
      }),
    );
    inspection = {
      inspectedBy: doc.inspection.inspectedBy ? doc.inspection.inspectedBy.toString() : null,
      inspectedByName: doc.inspection.inspectedByName,
      inspectedAt: doc.inspection.inspectedAt.toISOString(),
      overallResult: doc.inspection.overallResult,
      notes: doc.inspection.notes,
      itemResults,
      evidenceAttachments: (doc.inspection.evidenceAttachments ?? []).map((a) =>
        mapReturnAttachment(id, a, true),
      ),
      inventoryRestocked: Boolean(doc.inspection.inventoryRestocked),
    };
  }

  const internalNotes: ReturnInternalNoteDto[] = (doc.internalNotes ?? []).map((n) => ({
    id: n._id.toString(),
    authorId: n.author ? n.author.toString() : null,
    authorName: n.authorName,
    note: n.note,
    createdAt: n.createdAt.toISOString(),
  }));

  return {
    ...base,
    evidenceAttachments: (doc.evidenceAttachments ?? []).map((a) =>
      mapReturnAttachment(id, a, true),
    ),
    customer: {
      id: doc.customer.toString(),
      name: input.customerName,
      email: input.customerEmail,
    },
    inspection,
    internalNotes,
  };
}
