import mongoose, { Schema, type Document, type Types } from 'mongoose';
import type { AddressType, PublicAddressDto } from '../types/address.types';

export interface IAddressDocument extends Document {
  user: Types.ObjectId;
  fullName: string;
  mobile: string;
  alternateMobile: string | null;
  addressLine1: string;
  addressLine2: string;
  landmark: string | null;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  addressType: AddressType;
  isDefault: boolean;
  isArchived: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const AddressSchema = new Schema<IAddressDocument>(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    fullName: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    mobile: {
      type: String,
      required: true,
      trim: true,
      maxlength: 20,
    },
    alternateMobile: {
      type: String,
      trim: true,
      default: null,
      maxlength: 20,
    },
    addressLine1: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 150,
    },
    addressLine2: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 150,
    },
    landmark: {
      type: String,
      trim: true,
      default: null,
      maxlength: 150,
    },
    city: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    state: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    postalCode: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 16,
    },
    country: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      default: 'IN',
      minlength: 2,
      maxlength: 2,
    },
    addressType: {
      type: String,
      enum: ['home', 'work', 'other'],
      default: 'home',
    },
    isDefault: {
      type: Boolean,
      default: false,
    },
    isArchived: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

AddressSchema.index({ user: 1, isArchived: 1, createdAt: -1 });

// Physically guarantees at most one active default address per user
AddressSchema.index(
  { user: 1, isDefault: 1 },
  {
    unique: true,
    partialFilterExpression: { isDefault: true, isArchived: false },
  },
);

export function mapAddressToPublicDto(doc: IAddressDocument): PublicAddressDto {
  return {
    id: doc._id.toString(),
    fullName: doc.fullName,
    mobile: doc.mobile,
    alternateMobile: doc.alternateMobile,
    addressLine1: doc.addressLine1,
    addressLine2: doc.addressLine2,
    landmark: doc.landmark,
    city: doc.city,
    state: doc.state,
    postalCode: doc.postalCode,
    country: doc.country,
    addressType: doc.addressType,
    isDefault: Boolean(doc.isDefault),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export const AddressModel = mongoose.model<IAddressDocument>('Address', AddressSchema);
