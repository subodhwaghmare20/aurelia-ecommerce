import mongoose, { Schema, type Document, type Types } from 'mongoose';
import type { UserRole } from '../../../authorization/constants/roles';
import { paiseToRupees } from '../../cart/config/cart-rules.config';
import type { CouponDiscountType, CouponDto, CouponStatus } from '../types/promotion.types';

export interface ICouponDocument extends Document {
  name: string;
  code: string;
  description: string;
  discountType: CouponDiscountType;
  discountValue: number; // 1-100 for percentage, paise integer for fixed_amount, 0 for free_shipping
  maxDiscountPaise: number | null;
  minCartAmountPaise: number;
  minItemCount: number;
  applicableProducts: Types.ObjectId[];
  applicableCategories: Types.ObjectId[];
  applicableBrands: Types.ObjectId[];
  excludedProducts: Types.ObjectId[];
  excludedCategories: Types.ObjectId[];
  excludedBrands: Types.ObjectId[];
  startsAt: Date;
  expiresAt: Date;
  totalUsageLimit: number | null;
  perCustomerUsageLimit: number | null;
  currentUsageCount: number;
  firstOrderOnly: boolean;
  newCustomerOnly: boolean;
  allowedCustomerIds: Types.ObjectId[];
  allowedCustomerRoles: UserRole[];
  isStackable: boolean;
  stackWithAutoCampaigns: boolean;
  priority: number;
  isPubliclyListed: boolean;
  status: CouponStatus;
  campaignBatchCode: string | null;
  createdBy: Types.ObjectId | null;
  updatedBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

export function normalizeCouponCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

const CouponSchema = new Schema<ICouponDocument>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 120,
    },
    code: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      minlength: 3,
      maxlength: 40,
      set: (val: string) => (typeof val === 'string' ? normalizeCouponCode(val) : val),
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: 500,
    },
    discountType: {
      type: String,
      enum: ['percentage', 'fixed_amount', 'free_shipping'],
      required: true,
    },
    discountValue: {
      type: Number,
      required: true,
      min: 0,
    },
    maxDiscountPaise: {
      type: Number,
      default: null,
      min: 0,
    },
    minCartAmountPaise: {
      type: Number,
      default: 0,
      min: 0,
    },
    minItemCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    applicableProducts: [{ type: Schema.Types.ObjectId, ref: 'Product' }],
    applicableCategories: [{ type: Schema.Types.ObjectId, ref: 'Category' }],
    applicableBrands: [{ type: Schema.Types.ObjectId, ref: 'Brand' }],
    excludedProducts: [{ type: Schema.Types.ObjectId, ref: 'Product' }],
    excludedCategories: [{ type: Schema.Types.ObjectId, ref: 'Category' }],
    excludedBrands: [{ type: Schema.Types.ObjectId, ref: 'Brand' }],
    startsAt: {
      type: Date,
      required: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    totalUsageLimit: {
      type: Number,
      default: null,
      min: 1,
    },
    perCustomerUsageLimit: {
      type: Number,
      default: null,
      min: 1,
    },
    currentUsageCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    firstOrderOnly: {
      type: Boolean,
      default: false,
    },
    newCustomerOnly: {
      type: Boolean,
      default: false,
    },
    allowedCustomerIds: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    allowedCustomerRoles: [{ type: String }],
    isStackable: {
      type: Boolean,
      default: false,
    },
    stackWithAutoCampaigns: {
      type: Boolean,
      default: true,
    },
    priority: {
      type: Number,
      default: 100,
      min: 0,
      max: 10000,
    },
    isPubliclyListed: {
      type: Boolean,
      default: false,
    },
    status: {
      type: String,
      enum: ['active', 'paused', 'expired', 'archived'],
      default: 'active',
    },
    campaignBatchCode: {
      type: String,
      trim: true,
      uppercase: true,
      default: null,
      maxlength: 40,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

CouponSchema.index({ code: 1 }, { unique: true });
CouponSchema.index({ status: 1, startsAt: 1, expiresAt: 1 });
CouponSchema.index({ isPubliclyListed: 1, status: 1 });
CouponSchema.index({ campaignBatchCode: 1 });

export function resolveEffectiveCouponStatus(doc: {
  readonly status: CouponStatus;
  readonly expiresAt: Date;
}): CouponStatus {
  if (doc.status === 'archived' || doc.status === 'paused' || doc.status === 'expired') {
    return doc.status;
  }
  if (doc.expiresAt.getTime() <= Date.now()) {
    return 'expired';
  }
  return 'active';
}

export function mapCouponToDto(doc: ICouponDocument): CouponDto {
  const effectiveStatus = resolveEffectiveCouponStatus(doc);
  const remainingUsage =
    doc.totalUsageLimit !== null ? Math.max(0, doc.totalUsageLimit - doc.currentUsageCount) : null;

  const discountValuePaise = doc.discountType === 'fixed_amount' ? doc.discountValue : 0;
  const discountValue =
    doc.discountType === 'fixed_amount' ? paiseToRupees(doc.discountValue) : doc.discountValue;

  return {
    id: doc._id.toString(),
    name: doc.name,
    code: doc.code,
    description: doc.description,
    discountType: doc.discountType,
    discountValue,
    discountValuePaise,
    maxDiscountPaise: doc.maxDiscountPaise,
    maxDiscount: doc.maxDiscountPaise !== null ? paiseToRupees(doc.maxDiscountPaise) : null,
    minCartAmountPaise: doc.minCartAmountPaise,
    minCartAmount: paiseToRupees(doc.minCartAmountPaise),
    minItemCount: doc.minItemCount,
    applicableProductIds: doc.applicableProducts.map((id) => id.toString()),
    applicableCategoryIds: doc.applicableCategories.map((id) => id.toString()),
    applicableBrandIds: doc.applicableBrands.map((id) => id.toString()),
    excludedProductIds: doc.excludedProducts.map((id) => id.toString()),
    excludedCategoryIds: doc.excludedCategories.map((id) => id.toString()),
    excludedBrandIds: doc.excludedBrands.map((id) => id.toString()),
    startsAt: doc.startsAt.toISOString(),
    expiresAt: doc.expiresAt.toISOString(),
    totalUsageLimit: doc.totalUsageLimit,
    perCustomerUsageLimit: doc.perCustomerUsageLimit,
    currentUsageCount: doc.currentUsageCount,
    remainingUsage,
    firstOrderOnly: doc.firstOrderOnly,
    newCustomerOnly: doc.newCustomerOnly,
    allowedCustomerIds: doc.allowedCustomerIds.map((id) => id.toString()),
    allowedCustomerRoles: [...doc.allowedCustomerRoles],
    isStackable: doc.isStackable,
    stackWithAutoCampaigns: doc.stackWithAutoCampaigns,
    priority: doc.priority,
    isPubliclyListed: doc.isPubliclyListed,
    status: doc.status,
    effectiveStatus,
    campaignBatchCode: doc.campaignBatchCode,
    createdBy: doc.createdBy ? doc.createdBy.toString() : null,
    updatedBy: doc.updatedBy ? doc.updatedBy.toString() : null,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export const CouponModel = mongoose.model<ICouponDocument>('Coupon', CouponSchema);
