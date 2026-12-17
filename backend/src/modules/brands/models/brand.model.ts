import mongoose, { Schema, type Document } from 'mongoose';
import type { BrandSeo, BrandStatus } from '../types/brand.types';

export interface BrandBannerImage {
  url: string;
  publicId?: string;
  alt: string;
}

export interface IBrandDocument extends Document {
  name: string;
  slug: string;
  description: string;
  logoUrl: string;
  logoPublicId: string;
  bannerImage: BrandBannerImage | null;
  website: string;
  countryOfOrigin: string;
  status: BrandStatus;
  isArchived: boolean;
  archivedAt: Date | null;
  displayOrder: number;
  seo: BrandSeo;
  createdAt: Date;
  updatedAt: Date;
}

const BrandBannerImageSchema = new Schema<BrandBannerImage>(
  {
    url: { type: String, required: true, trim: true },
    publicId: { type: String, trim: true, default: '' },
    alt: { type: String, trim: true, default: '' },
  },
  { _id: false },
);

const BrandSeoSchema = new Schema<BrandSeo>(
  {
    title: { type: String, trim: true, default: '' },
    description: { type: String, trim: true, default: '' },
  },
  { _id: false },
);

const BrandSchema = new Schema<IBrandDocument>(
  {
    name: {
      type: String,
      required: [true, 'Brand name is required'],
      trim: true,
      maxlength: [100, 'Brand name cannot exceed 100 characters'],
    },
    slug: {
      type: String,
      required: [true, 'Brand slug is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must be URL-friendly lowercase'],
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: [500, 'Brand description cannot exceed 500 characters'],
    },
    logoUrl: {
      type: String,
      trim: true,
      default: '',
    },
    logoPublicId: {
      type: String,
      trim: true,
      default: '',
    },
    bannerImage: {
      type: BrandBannerImageSchema,
      default: null,
    },
    website: {
      type: String,
      trim: true,
      default: '',
    },
    countryOfOrigin: {
      type: String,
      trim: true,
      default: 'India',
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
    },
    isArchived: {
      type: Boolean,
      default: false,
      index: true,
    },
    archivedAt: {
      type: Date,
      default: null,
    },
    displayOrder: {
      type: Number,
      default: 0,
      min: [0, 'Display order cannot be negative'],
    },
    seo: {
      type: BrandSeoSchema,
      default: () => ({ title: '', description: '' }),
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

BrandSchema.index({ status: 1, displayOrder: 1 });
BrandSchema.index({ status: 1, isArchived: 1, displayOrder: 1 });
BrandSchema.index({ name: 1 });

export const BrandModel = mongoose.model<IBrandDocument>('Brand', BrandSchema);
