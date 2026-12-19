import mongoose, { Schema, type Document, type Types } from 'mongoose';
import type {
  ProductAvailability,
  ProductCondition,
  ProductImageAsset,
  ProductPublicationStatus,
  ProductSpecification,
  ProductStatus,
  ProductType,
  ProductVariant,
} from '../types/product.types';

export interface IProductPricingDocument {
  sellingPrice: number;
  originalPrice: number;
  discountPercentage: number;
  discountType?: 'percentage' | 'fixed' | 'none';
  discountValue?: number;
  taxPercentage: number;
  taxInclusive: boolean;
  currency: string;
  costPrice: number;
  minimumSellingPrice: number;
}

export interface IProductDocument extends Document {
  name: string;
  slug: string;
  sku: string;
  shortDescription: string;
  fullDescription: string;
  brand: Types.ObjectId;
  category: Types.ObjectId;
  subcategory: Types.ObjectId | null;
  productType: ProductType;
  status: ProductStatus;
  publicationStatus: ProductPublicationStatus;
  availability: ProductAvailability;
  stockCount: number;
  lowStockThreshold?: number;
  tags: string[];
  searchKeywords: string[];
  pricing: IProductPricingDocument;
  mainImage: ProductImageAsset;
  galleryImages: ProductImageAsset[];
  specifications: ProductSpecification[];
  attributes: Map<string, string>;
  variants: ProductVariant[];
  warrantyDetails: string;
  warrantyDuration?: string;
  returnPolicy: {
    returnEligible: boolean;
    returnWindowDays: number;
    replacementEligible: boolean;
    replacementWindowDays: number;
  };
  returnPolicyDescription?: string;
  modelNumber?: string;
  barcode?: string;
  countryOfOrigin: string;
  manufacturer: {
    name: string;
    contactDetails: string;
  };
  packageContents: string[];
  dimensions: {
    lengthCm?: number;
    widthCm?: number;
    heightCm?: number;
    weightGrams?: number;
  };
  shippingInfo: {
    freeShippingEligible: boolean;
    estimatedDispatchDays: number;
    shippingWeightGrams?: number;
    shippingClass?: 'standard' | 'express' | 'heavy' | 'digital';
    isFragile?: boolean;
    requiresShipping?: boolean;
  };
  seo?: {
    title: string;
    description: string;
    canonicalUrl?: string;
    ogImage?: string;
  };
  showOnHomepage?: boolean;
  displayPriority?: number;
  isArchived?: boolean;
  archivedAt?: Date | null;
  createdBy?: Types.ObjectId | null;
  lastModifiedBy?: Types.ObjectId | null;
  safetyInfo: string;
  condition: ProductCondition;
  isFeatured: boolean;
  isBestSeller: boolean;
  isNewArrival: boolean;
  isTrending: boolean;
  isRecommended: boolean;
  publishedAt: Date;
  rating: {
    average: number;
    count: number;
  };
  popularityScore: number;
  badge: string | null;
  internalMetadata?: {
    supplierNotes?: string;
    marginPercent?: number;
  };
  createdAt: Date;
  updatedAt: Date;
}

const ProductImageSchema = new Schema<ProductImageAsset>(
  {
    id: { type: String, trim: true },
    url: { type: String, required: true, trim: true },
    publicId: { type: String, trim: true, default: '' },
    alt: { type: String, required: true, trim: true },
    caption: { type: String, trim: true, default: '' },
    thumbnailUrl: { type: String, trim: true, default: '' },
    storageKey: { type: String, trim: true },
    storageProvider: { type: String, enum: ['local-dev', 's3', 'cloudinary'] },
    width: { type: Number, default: 400, min: 1 },
    height: { type: Number, default: 400, min: 1 },
    order: { type: Number, default: 0, min: 0 },
    metadata: {
      format: { type: String, trim: true },
      bytes: { type: Number, min: 0 },
    },
  },
  { _id: false },
);

const ProductSpecificationSchema = new Schema<ProductSpecification>(
  {
    key: { type: String, required: true, trim: true },
    label: { type: String, required: true, trim: true },
    value: { type: String, required: true, trim: true },
    group: { type: String, trim: true, default: 'General' },
  },
  { _id: false },
);

const ProductVariantSchema = new Schema<ProductVariant>(
  {
    variantName: { type: String, trim: true, default: '' },
    variantSku: { type: String, required: true, uppercase: true, trim: true },
    attributes: { type: Map, of: String, default: {} },
    priceOverride: { type: Number, default: null, min: [0, 'Variant price cannot be negative'] },
    mrpOverride: { type: Number, default: null, min: [0, 'Variant MRP cannot be negative'] },
    images: { type: [ProductImageSchema], default: [] },
    inventoryId: { type: String, required: true, trim: true },
    stockQuantity: { type: Number, default: 0, min: [0, 'Stock quantity cannot be negative'] },
    availability: {
      type: String,
      enum: ['in_stock', 'limited_stock', 'out_of_stock'],
    },
    isActive: { type: Boolean, default: true },
  },
  { _id: false },
);

const ProductPricingSchema = new Schema<IProductPricingDocument>(
  {
    sellingPrice: {
      type: Number,
      required: [true, 'Selling price is required'],
      min: [0, 'Selling price cannot be negative'],
    },
    originalPrice: {
      type: Number,
      required: [true, 'Original price is required'],
      min: [0, 'Original price cannot be negative'],
    },
    discountPercentage: {
      type: Number,
      default: 0,
      min: [0, 'Discount cannot be negative'],
      max: [99, 'Discount cannot exceed 99%'],
    },
    discountType: {
      type: String,
      enum: ['percentage', 'fixed', 'none'],
      default: 'none',
    },
    discountValue: {
      type: Number,
      default: 0,
      min: 0,
    },
    taxPercentage: {
      type: Number,
      default: 18,
      min: [0, 'Tax percentage cannot be negative'],
      max: [100, 'Tax percentage cannot exceed 100%'],
    },
    taxInclusive: { type: Boolean, default: true },
    currency: { type: String, default: 'INR', uppercase: true, trim: true },
    costPrice: {
      type: Number,
      required: true,
      min: [0, 'Cost price cannot be negative'],
      select: false,
    },
    minimumSellingPrice: {
      type: Number,
      required: true,
      min: [0, 'Minimum selling price cannot be negative'],
      select: false,
    },
  },
  { _id: false },
);

const ProductSchema = new Schema<IProductDocument>(
  {
    name: {
      type: String,
      required: [true, 'Product name is required'],
      trim: true,
      maxlength: [200, 'Product name cannot exceed 200 characters'],
    },
    slug: {
      type: String,
      required: [true, 'Product slug is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must be URL-friendly lowercase'],
    },
    sku: {
      type: String,
      required: [true, 'Product SKU is required'],
      unique: true,
      uppercase: true,
      trim: true,
    },
    shortDescription: { type: String, required: true, trim: true, maxlength: 400 },
    fullDescription: { type: String, required: true, trim: true, maxlength: 5000 },
    brand: {
      type: Schema.Types.ObjectId,
      ref: 'Brand',
      required: [true, 'Product brand is required'],
    },
    category: {
      type: Schema.Types.ObjectId,
      ref: 'Category',
      required: [true, 'Product category is required'],
    },
    subcategory: {
      type: Schema.Types.ObjectId,
      ref: 'Category',
      default: null,
    },
    productType: {
      type: String,
      enum: ['physical', 'digital', 'bundle'],
      default: 'physical',
    },
    status: {
      type: String,
      enum: ['active', 'draft', 'archived', 'out_of_stock'],
      default: 'active',
    },
    publicationStatus: {
      type: String,
      enum: ['published', 'scheduled', 'unpublished'],
      default: 'published',
    },
    availability: {
      type: String,
      enum: ['in_stock', 'limited_stock', 'out_of_stock'],
      default: 'in_stock',
    },
    stockCount: { type: Number, default: 0, min: [0, 'Stock count cannot be negative'] },
    tags: { type: [String], default: [] },
    searchKeywords: { type: [String], default: [] },
    pricing: { type: ProductPricingSchema, required: true },
    mainImage: { type: ProductImageSchema, required: true },
    galleryImages: { type: [ProductImageSchema], default: [] },
    specifications: { type: [ProductSpecificationSchema], default: [] },
    attributes: { type: Map, of: String, default: {} },
    variants: { type: [ProductVariantSchema], default: [] },
    warrantyDetails: { type: String, trim: true, default: '1 Year Manufacturer Warranty' },
    warrantyDuration: { type: String, trim: true, default: '1 Year' },
    returnPolicy: {
      returnEligible: { type: Boolean, default: true },
      returnWindowDays: { type: Number, default: 14, min: 0 },
      replacementEligible: { type: Boolean, default: true },
      replacementWindowDays: { type: Number, default: 7, min: 0 },
    },
    returnPolicyDescription: { type: String, trim: true, default: '' },
    modelNumber: { type: String, trim: true, default: '' },
    barcode: { type: String, trim: true, default: '' },
    countryOfOrigin: { type: String, trim: true, default: 'India' },
    manufacturer: {
      name: { type: String, trim: true, default: '' },
      contactDetails: { type: String, trim: true, default: '' },
    },
    packageContents: { type: [String], default: [] },
    dimensions: {
      lengthCm: { type: Number, min: 0 },
      widthCm: { type: Number, min: 0 },
      heightCm: { type: Number, min: 0 },
      weightGrams: { type: Number, min: 0 },
    },
    shippingInfo: {
      freeShippingEligible: { type: Boolean, default: true },
      estimatedDispatchDays: { type: Number, default: 2, min: 0 },
      shippingWeightGrams: { type: Number, min: 0 },
      shippingClass: {
        type: String,
        enum: ['standard', 'express', 'heavy', 'digital'],
        default: 'standard',
      },
      isFragile: { type: Boolean, default: false },
      requiresShipping: { type: Boolean, default: true },
    },
    seo: {
      title: { type: String, trim: true, default: '', maxlength: 160 },
      description: { type: String, trim: true, default: '', maxlength: 320 },
      canonicalUrl: { type: String, trim: true, default: '' },
      ogImage: { type: String, trim: true, default: '' },
    },
    showOnHomepage: { type: Boolean, default: true },
    displayPriority: { type: Number, default: 0 },
    isArchived: { type: Boolean, default: false },
    archivedAt: { type: Date, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    lastModifiedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    safetyInfo: { type: String, trim: true, default: '' },
    condition: {
      type: String,
      enum: ['new', 'refurbished', 'open_box'],
      default: 'new',
    },
    isFeatured: { type: Boolean, default: false },
    isBestSeller: { type: Boolean, default: false },
    isNewArrival: { type: Boolean, default: false },
    isTrending: { type: Boolean, default: false },
    isRecommended: { type: Boolean, default: false },
    publishedAt: { type: Date, default: () => new Date() },
    rating: {
      average: { type: Number, default: 0, min: 0, max: 5 },
      count: { type: Number, default: 0, min: 0 },
    },
    popularityScore: { type: Number, default: 0, min: 0 },
    badge: { type: String, trim: true, default: null },
    lowStockThreshold: { type: Number, default: 10, min: 0 },
    internalMetadata: {
      type: {
        supplierNotes: { type: String, trim: true },
        marginPercent: { type: Number },
      },
      select: false,
      default: undefined,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

ProductSchema.pre('validate', function normalizePricingAndStock() {
  if (this.pricing) {
    if (this.pricing.originalPrice < this.pricing.sellingPrice) {
      throw new Error('Original price must be greater than or equal to selling price.');
    }

    if (this.pricing.originalPrice > this.pricing.sellingPrice && this.pricing.originalPrice > 0) {
      this.pricing.discountPercentage = Math.round(
        ((this.pricing.originalPrice - this.pricing.sellingPrice) / this.pricing.originalPrice) *
          100,
      );
    } else {
      this.pricing.discountPercentage = 0;
    }
  }

  if (this.stockCount === 0 || this.status === 'out_of_stock') {
    this.availability = 'out_of_stock';
  }
});

// Compound and query-specific indexes for fast catalog listing, filtering, sorting, and search
ProductSchema.index({ status: 1, publicationStatus: 1, category: 1, 'pricing.sellingPrice': 1 });
ProductSchema.index({
  status: 1,
  publicationStatus: 1,
  availability: 1,
  'pricing.sellingPrice': 1,
});
ProductSchema.index({ status: 1, subcategory: 1, brand: 1 });
ProductSchema.index({ status: 1, brand: 1, 'pricing.sellingPrice': 1 });
ProductSchema.index({ status: 1, isFeatured: 1, publishedAt: -1 });
ProductSchema.index({ status: 1, isTrending: 1, popularityScore: -1 });
ProductSchema.index({ status: 1, isBestSeller: -1, popularityScore: -1 });
ProductSchema.index({ status: 1, isNewArrival: 1, publishedAt: -1 });
ProductSchema.index({ status: 1, 'pricing.discountPercentage': -1 });
ProductSchema.index({ status: 1, 'rating.average': -1, 'pricing.discountPercentage': -1 });
ProductSchema.index({ status: 1, stockCount: 1, availability: 1 });
ProductSchema.index({ status: 1, publicationStatus: 1, _id: 1 });
ProductSchema.index(
  {
    name: 'text',
    shortDescription: 'text',
    sku: 'text',
    tags: 'text',
    searchKeywords: 'text',
  },
  {
    weights: {
      name: 10,
      sku: 8,
      searchKeywords: 6,
      tags: 4,
      shortDescription: 2,
    },
  },
);

export const ProductModel = mongoose.model<IProductDocument>('Product', ProductSchema);
