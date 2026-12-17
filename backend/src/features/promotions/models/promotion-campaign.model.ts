import mongoose, { Schema, type Document, type Types } from 'mongoose';
import { paiseToRupees } from '../../cart/config/cart-rules.config';
import type {
  PromotionCampaignDto,
  PromotionCampaignStatus,
  PromotionDiscountMode,
  PromotionType,
  PublicPromotionOfferDto,
} from '../types/promotion.types';

export interface IPromotionCampaignDocument extends Document {
  name: string;
  slug: string;
  description: string;
  promotionType: PromotionType;
  discountMode: PromotionDiscountMode;
  discountValue: number; // % for percentage, paise for fixed_amount, 0 otherwise
  maxDiscountPaise: number | null;
  buyQuantity: number | null;
  getQuantity: number | null;
  getDiscountPercent: number | null;
  maxFreeQuantity: number | null;
  minPurchasePaise: number;
  minQuantity: number;
  applicableProducts: Types.ObjectId[];
  applicableCategories: Types.ObjectId[];
  applicableBrands: Types.ObjectId[];
  excludedProducts: Types.ObjectId[];
  excludedCategories: Types.ObjectId[];
  excludedBrands: Types.ObjectId[];
  startsAt: Date;
  expiresAt: Date;
  priority: number;
  stackable: boolean;
  status: PromotionCampaignStatus;
  totalUsageLimit: number | null;
  perCustomerUsageLimit: number | null;
  currentUsageCount: number;
  firstOrderOnly: boolean;
  newCustomerOnly: boolean;
  bannerImage: {
    url: string;
    alt: string;
    storageKey: string | null;
  } | null;
  displayConfig: {
    badgeText: string | null;
    highlightOnHomepage: boolean;
    showOnProductPage: boolean;
    ctaLabel: string | null;
    ctaUrl: string | null;
  };
  createdBy: Types.ObjectId | null;
  updatedBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const PromotionBannerSchema = new Schema(
  {
    url: { type: String, required: true, trim: true, maxlength: 500 },
    alt: { type: String, trim: true, default: '', maxlength: 200 },
    storageKey: { type: String, trim: true, default: null, maxlength: 300 },
  },
  { _id: false },
);

const PromotionDisplayConfigSchema = new Schema(
  {
    badgeText: { type: String, trim: true, default: null, maxlength: 60 },
    highlightOnHomepage: { type: Boolean, default: false },
    showOnProductPage: { type: Boolean, default: true },
    ctaLabel: { type: String, trim: true, default: null, maxlength: 60 },
    ctaUrl: { type: String, trim: true, default: null, maxlength: 300 },
  },
  { _id: false },
);

const PromotionCampaignSchema = new Schema<IPromotionCampaignDocument>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 140,
    },
    slug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 160,
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: 600,
    },
    promotionType: {
      type: String,
      enum: [
        'product_discount',
        'category_discount',
        'brand_discount',
        'cart_discount',
        'free_shipping',
        'buy_x_get_y',
      ],
      required: true,
    },
    discountMode: {
      type: String,
      enum: ['percentage', 'fixed_amount', 'free_shipping', 'buy_x_get_y'],
      required: true,
    },
    discountValue: {
      type: Number,
      default: 0,
      min: 0,
    },
    maxDiscountPaise: {
      type: Number,
      default: null,
      min: 0,
    },
    buyQuantity: {
      type: Number,
      default: null,
      min: 1,
    },
    getQuantity: {
      type: Number,
      default: null,
      min: 1,
    },
    getDiscountPercent: {
      type: Number,
      default: null,
      min: 1,
      max: 100,
    },
    maxFreeQuantity: {
      type: Number,
      default: null,
      min: 1,
    },
    minPurchasePaise: {
      type: Number,
      default: 0,
      min: 0,
    },
    minQuantity: {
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
    priority: {
      type: Number,
      default: 100,
      min: 0,
      max: 10000,
    },
    stackable: {
      type: Boolean,
      default: true,
    },
    status: {
      type: String,
      enum: ['active', 'paused', 'expired', 'archived'],
      default: 'active',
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
    bannerImage: {
      type: PromotionBannerSchema,
      default: null,
    },
    displayConfig: {
      type: PromotionDisplayConfigSchema,
      default: () => ({
        badgeText: null,
        highlightOnHomepage: false,
        showOnProductPage: true,
        ctaLabel: null,
        ctaUrl: null,
      }),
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

PromotionCampaignSchema.index({ slug: 1 }, { unique: true });
PromotionCampaignSchema.index({ status: 1, startsAt: 1, expiresAt: 1, priority: -1 });
PromotionCampaignSchema.index({ 'displayConfig.highlightOnHomepage': 1, status: 1 });

export function resolveEffectiveCampaignStatus(doc: {
  readonly status: PromotionCampaignStatus;
  readonly expiresAt: Date;
}): PromotionCampaignStatus {
  if (doc.status === 'archived' || doc.status === 'paused' || doc.status === 'expired') {
    return doc.status;
  }
  if (doc.expiresAt.getTime() <= Date.now()) {
    return 'expired';
  }
  return 'active';
}

export function formatCampaignDiscountLabel(doc: IPromotionCampaignDocument): string {
  if (doc.discountMode === 'free_shipping') {
    return doc.minPurchasePaise > 0
      ? `Free shipping above ₹${paiseToRupees(doc.minPurchasePaise)}`
      : 'Free shipping';
  }
  if (doc.discountMode === 'buy_x_get_y') {
    const buyQty = doc.buyQuantity ?? 1;
    const getQty = doc.getQuantity ?? 1;
    const pct = doc.getDiscountPercent ?? 100;
    return pct === 100
      ? `Buy ${buyQty} Get ${getQty} Free`
      : `Buy ${buyQty} Get ${getQty} at ${pct}% off`;
  }
  if (doc.discountMode === 'percentage') {
    return `${doc.discountValue}% off`;
  }
  return `Extra ₹${paiseToRupees(doc.discountValue)} off`;
}

export function mapCampaignToDto(doc: IPromotionCampaignDocument): PromotionCampaignDto {
  const effectiveStatus = resolveEffectiveCampaignStatus(doc);
  const discountValuePaise = doc.discountMode === 'fixed_amount' ? doc.discountValue : 0;
  const discountValue =
    doc.discountMode === 'fixed_amount' ? paiseToRupees(doc.discountValue) : doc.discountValue;

  return {
    id: doc._id.toString(),
    name: doc.name,
    slug: doc.slug,
    description: doc.description,
    promotionType: doc.promotionType,
    discountMode: doc.discountMode,
    discountValue,
    discountValuePaise,
    maxDiscountPaise: doc.maxDiscountPaise,
    maxDiscount: doc.maxDiscountPaise !== null ? paiseToRupees(doc.maxDiscountPaise) : null,
    buyQuantity: doc.buyQuantity,
    getQuantity: doc.getQuantity,
    getDiscountPercent: doc.getDiscountPercent,
    maxFreeQuantity: doc.maxFreeQuantity,
    minPurchasePaise: doc.minPurchasePaise,
    minPurchase: paiseToRupees(doc.minPurchasePaise),
    minQuantity: doc.minQuantity,
    applicableProductIds: doc.applicableProducts.map((id) => id.toString()),
    applicableCategoryIds: doc.applicableCategories.map((id) => id.toString()),
    applicableBrandIds: doc.applicableBrands.map((id) => id.toString()),
    excludedProductIds: doc.excludedProducts.map((id) => id.toString()),
    excludedCategoryIds: doc.excludedCategories.map((id) => id.toString()),
    excludedBrandIds: doc.excludedBrands.map((id) => id.toString()),
    startsAt: doc.startsAt.toISOString(),
    expiresAt: doc.expiresAt.toISOString(),
    priority: doc.priority,
    stackable: doc.stackable,
    status: doc.status,
    effectiveStatus,
    totalUsageLimit: doc.totalUsageLimit,
    perCustomerUsageLimit: doc.perCustomerUsageLimit,
    currentUsageCount: doc.currentUsageCount,
    firstOrderOnly: doc.firstOrderOnly,
    newCustomerOnly: doc.newCustomerOnly,
    bannerImage: doc.bannerImage
      ? {
          url: doc.bannerImage.url,
          alt: doc.bannerImage.alt,
          storageKey: doc.bannerImage.storageKey,
        }
      : null,
    displayConfig: {
      badgeText: doc.displayConfig?.badgeText ?? null,
      highlightOnHomepage: Boolean(doc.displayConfig?.highlightOnHomepage),
      showOnProductPage: doc.displayConfig?.showOnProductPage !== false,
      ctaLabel: doc.displayConfig?.ctaLabel ?? null,
      ctaUrl: doc.displayConfig?.ctaUrl ?? null,
    },
    createdBy: doc.createdBy ? doc.createdBy.toString() : null,
    updatedBy: doc.updatedBy ? doc.updatedBy.toString() : null,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export function mapCampaignToPublicOfferDto(
  doc: IPromotionCampaignDocument,
): PublicPromotionOfferDto {
  return {
    id: doc._id.toString(),
    name: doc.name,
    description: doc.description,
    badgeText: doc.displayConfig?.badgeText || formatCampaignDiscountLabel(doc),
    promotionType: doc.promotionType,
    discountMode: doc.discountMode,
    discountLabel: formatCampaignDiscountLabel(doc),
    bannerUrl: doc.bannerImage?.url ?? null,
    bannerAlt: doc.bannerImage?.alt ?? null,
    ctaLabel: doc.displayConfig?.ctaLabel ?? null,
    ctaUrl: doc.displayConfig?.ctaUrl ?? null,
    minPurchasePaise: doc.minPurchasePaise,
    minPurchase: paiseToRupees(doc.minPurchasePaise),
    buyQuantity: doc.buyQuantity,
    getQuantity: doc.getQuantity,
    getDiscountPercent: doc.getDiscountPercent,
    maxFreeQuantity: doc.maxFreeQuantity,
    startsAt: doc.startsAt.toISOString(),
    expiresAt: doc.expiresAt.toISOString(),
    priority: doc.priority,
    highlightOnHomepage: Boolean(doc.displayConfig?.highlightOnHomepage),
    showOnProductPage: doc.displayConfig?.showOnProductPage !== false,
    stackable: doc.stackable,
  };
}

export const PromotionCampaignModel = mongoose.model<IPromotionCampaignDocument>(
  'PromotionCampaign',
  PromotionCampaignSchema,
);
