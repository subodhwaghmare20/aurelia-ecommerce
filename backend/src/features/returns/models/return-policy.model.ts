import { Schema, model, type Document, type Types } from 'mongoose';
import type {
  ReturnPolicyDto,
  ReturnPolicySnapshotDto,
  ReturnReasonOptionDto,
  ReturnShippingPayer,
} from '../types/return.types';

export interface IReturnPolicyDocument extends Document {
  name: string;
  isDefault: boolean;
  isActive: boolean;
  priority: number;
  returnWindowDays: number;
  eligibleCategories: Types.ObjectId[];
  eligibleProducts: Types.ObjectId[];
  nonReturnableProducts: Types.ObjectId[];
  allowedReasons: ReturnReasonOptionDto[];
  conditionRequirements: string[];
  allowOpenedProducts: boolean;
  allowPartialReturns: boolean;
  returnShippingPayer: ReturnShippingPayer;
  refundMethodRules: {
    allowOriginalPaymentRefund: boolean;
    shippingRefundableOnSellerPaid: boolean;
    restockingFeePercentage: number;
  };
  restoreCouponOnFullPreShipCancel: boolean;
  updatedBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const ReturnReasonSchema = new Schema<ReturnReasonOptionDto>(
  {
    code: { type: String, required: true, trim: true, maxlength: 60 },
    label: { type: String, required: true, trim: true, maxlength: 140 },
    requiresEvidence: { type: Boolean, default: false },
    sellerPaidShippingEligible: { type: Boolean, default: false },
  },
  { _id: false },
);

const ReturnPolicySchema = new Schema<IReturnPolicyDocument>(
  {
    name: { type: String, required: true, trim: true, maxlength: 140 },
    isDefault: { type: Boolean, default: false, index: true },
    isActive: { type: Boolean, default: true, index: true },
    priority: { type: Number, default: 10 },
    returnWindowDays: { type: Number, required: true, min: 0, max: 365 },
    eligibleCategories: [{ type: Schema.Types.ObjectId, ref: 'Category' }],
    eligibleProducts: [{ type: Schema.Types.ObjectId, ref: 'Product' }],
    nonReturnableProducts: [{ type: Schema.Types.ObjectId, ref: 'Product' }],
    allowedReasons: { type: [ReturnReasonSchema], default: [] },
    conditionRequirements: { type: [String], default: [] },
    allowOpenedProducts: { type: Boolean, default: true },
    allowPartialReturns: { type: Boolean, default: true },
    returnShippingPayer: {
      type: String,
      enum: ['customer_paid', 'seller_paid', 'conditional_seller_on_defect'],
      default: 'conditional_seller_on_defect',
    },
    refundMethodRules: {
      allowOriginalPaymentRefund: { type: Boolean, default: true },
      shippingRefundableOnSellerPaid: { type: Boolean, default: true },
      restockingFeePercentage: { type: Number, default: 0, min: 0, max: 100 },
    },
    restoreCouponOnFullPreShipCancel: { type: Boolean, default: false },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  {
    timestamps: true,
    collection: 'return_policies',
  },
);

ReturnPolicySchema.index({ isActive: 1, priority: -1, isDefault: -1 });

export const ReturnPolicyModel = model<IReturnPolicyDocument>('ReturnPolicy', ReturnPolicySchema);

export function mapReturnPolicyToDto(doc: IReturnPolicyDocument): ReturnPolicyDto {
  return {
    id: doc._id.toString(),
    name: doc.name,
    isDefault: Boolean(doc.isDefault),
    isActive: Boolean(doc.isActive),
    priority: doc.priority,
    returnWindowDays: doc.returnWindowDays,
    eligibleCategoryIds: (doc.eligibleCategories ?? []).map((c) => c.toString()),
    eligibleProductIds: (doc.eligibleProducts ?? []).map((p) => p.toString()),
    nonReturnableProductIds: (doc.nonReturnableProducts ?? []).map((p) => p.toString()),
    allowedReasons: doc.allowedReasons ?? [],
    conditionRequirements: doc.conditionRequirements ?? [],
    allowOpenedProducts: Boolean(doc.allowOpenedProducts),
    allowPartialReturns: Boolean(doc.allowPartialReturns),
    returnShippingPayer: doc.returnShippingPayer,
    refundMethodRules: {
      allowOriginalPaymentRefund: Boolean(
        doc.refundMethodRules?.allowOriginalPaymentRefund ?? true,
      ),
      shippingRefundableOnSellerPaid: Boolean(
        doc.refundMethodRules?.shippingRefundableOnSellerPaid ?? true,
      ),
      restockingFeePercentage: Number(doc.refundMethodRules?.restockingFeePercentage ?? 0),
    },
    restoreCouponOnFullPreShipCancel: Boolean(doc.restoreCouponOnFullPreShipCancel),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export function buildReturnPolicySnapshot(doc: IReturnPolicyDocument): ReturnPolicySnapshotDto {
  return {
    policyId: doc._id.toString(),
    policyName: doc.name,
    returnWindowDays: doc.returnWindowDays,
    allowOpenedProducts: Boolean(doc.allowOpenedProducts),
    allowPartialReturns: Boolean(doc.allowPartialReturns),
    returnShippingPayer: doc.returnShippingPayer,
    conditionRequirements: [...(doc.conditionRequirements ?? [])],
    refundMethodRules: {
      allowOriginalPaymentRefund: Boolean(
        doc.refundMethodRules?.allowOriginalPaymentRefund ?? true,
      ),
      shippingRefundableOnSellerPaid: Boolean(
        doc.refundMethodRules?.shippingRefundableOnSellerPaid ?? true,
      ),
      restockingFeePercentage: Number(doc.refundMethodRules?.restockingFeePercentage ?? 0),
    },
    restoreCouponOnFullPreShipCancel: Boolean(doc.restoreCouponOnFullPreShipCancel),
    capturedAt: new Date().toISOString(),
  };
}
