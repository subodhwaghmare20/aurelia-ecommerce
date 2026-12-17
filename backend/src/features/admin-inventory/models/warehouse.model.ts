import mongoose, { Schema, type Document, type Types } from 'mongoose';

export type WarehouseStatus = 'active' | 'inactive';

export interface IWarehouseDocument extends Document {
  name: string;
  code: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  contactName: string;
  contactPhone: string;
  contactEmail: string;
  isPrimary: boolean;
  status: WarehouseStatus;
  notes: string;
  createdBy: Types.ObjectId | null;
  updatedBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const WarehouseSchema = new Schema<IWarehouseDocument>(
  {
    name: {
      type: String,
      required: [true, 'Warehouse name is required'],
      trim: true,
      maxlength: [120, 'Warehouse name cannot exceed 120 characters'],
    },
    code: {
      type: String,
      required: [true, 'Warehouse code is required'],
      unique: true,
      uppercase: true,
      trim: true,
      match: [
        /^[A-Z0-9_-]{2,24}$/,
        'Warehouse code must contain 2-24 uppercase alphanumeric characters, hyphens, or underscores',
      ],
    },
    addressLine1: { type: String, required: true, trim: true, maxlength: 200 },
    addressLine2: { type: String, trim: true, maxlength: 200, default: '' },
    city: { type: String, required: true, trim: true, maxlength: 100 },
    state: { type: String, required: true, trim: true, maxlength: 100 },
    postalCode: { type: String, required: true, trim: true, maxlength: 20 },
    country: { type: String, trim: true, maxlength: 80, default: 'India' },
    contactName: { type: String, trim: true, maxlength: 120, default: '' },
    contactPhone: { type: String, trim: true, maxlength: 30, default: '' },
    contactEmail: { type: String, trim: true, lowercase: true, maxlength: 160, default: '' },
    isPrimary: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
    },
    notes: { type: String, trim: true, maxlength: 500, default: '' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

WarehouseSchema.index({ status: 1, isPrimary: -1, name: 1 });

export const WarehouseModel = mongoose.model<IWarehouseDocument>('Warehouse', WarehouseSchema);
