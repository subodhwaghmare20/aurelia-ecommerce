import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';
import type { CategoryImage, CategorySeo, CategoryStatus } from '../types/category.types';

export interface ICategoryDocument extends Document {
  name: string;
  slug: string;
  description: string;
  image: CategoryImage;
  bannerImage: CategoryImage | null;
  parentCategory: Types.ObjectId | null;
  subcategories: Types.ObjectId[];
  status: CategoryStatus;
  isArchived: boolean;
  archivedAt: Date | null;
  displayOrder: number;
  seo: CategorySeo;
  createdAt: Date;
  updatedAt: Date;
}

const CategoryImageSchema = new Schema<CategoryImage>(
  {
    url: { type: String, required: true, trim: true },
    publicId: { type: String, trim: true, default: '' },
    alt: { type: String, required: true, trim: true },
  },
  { _id: false },
);

const CategorySeoSchema = new Schema<CategorySeo>(
  {
    title: { type: String, trim: true, default: '' },
    description: { type: String, trim: true, default: '' },
  },
  { _id: false },
);

const CategorySchema = new Schema<ICategoryDocument>(
  {
    name: {
      type: String,
      required: [true, 'Category name is required'],
      trim: true,
      maxlength: [100, 'Category name cannot exceed 100 characters'],
    },
    slug: {
      type: String,
      required: [true, 'Category slug is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must be URL-friendly lowercase'],
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: [500, 'Category description cannot exceed 500 characters'],
    },
    image: {
      type: CategoryImageSchema,
      required: true,
      default: () => ({ url: '/images/categories/electronics.svg', alt: 'Category image' }),
    },
    bannerImage: {
      type: CategoryImageSchema,
      default: null,
    },
    parentCategory: {
      type: Schema.Types.ObjectId,
      ref: 'Category',
      default: null,
    },
    subcategories: [
      {
        type: Schema.Types.ObjectId,
        ref: 'Category',
      },
    ],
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
      type: CategorySeoSchema,
      default: () => ({ title: '', description: '' }),
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

CategorySchema.index({ status: 1, displayOrder: 1 });
CategorySchema.index({ status: 1, isArchived: 1, displayOrder: 1 });
CategorySchema.index({ parentCategory: 1, status: 1, displayOrder: 1 });

CategorySchema.pre('validate', async function validateParentHierarchy() {
  if (!this.parentCategory) {
    return;
  }

  if (this._id && this.parentCategory.equals(this._id)) {
    throw new Error('A category cannot reference itself as its parent category.');
  }

  const CategoryRef = this.constructor as Model<ICategoryDocument>;
  const visited = new Set<string>();
  if (this._id) {
    visited.add(String(this._id));
  }

  let currentParentId: Types.ObjectId | null = this.parentCategory;
  let depth = 0;

  while (currentParentId && depth < 10) {
    const parentIdStr = String(currentParentId);
    if (visited.has(parentIdStr)) {
      throw new Error('Circular parent-child category relationship detected.');
    }
    visited.add(parentIdStr);

    const parentDoc: { _id: Types.ObjectId; parentCategory: Types.ObjectId | null } | null =
      await CategoryRef.findById(currentParentId).select('parentCategory').lean();

    if (!parentDoc) {
      throw new Error('Referenced parent category does not exist.');
    }

    currentParentId = parentDoc.parentCategory ?? null;
    depth += 1;
  }
});

export const CategoryModel = mongoose.model<ICategoryDocument>('Category', CategorySchema);
