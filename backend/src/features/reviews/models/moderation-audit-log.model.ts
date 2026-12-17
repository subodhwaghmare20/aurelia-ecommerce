import mongoose, { Schema, type Document, type Types } from 'mongoose';

export type ModerationTargetType = 'review' | 'question' | 'answer';
export type ModerationAuditAction =
  'approve' | 'reject' | 'hide' | 'restore' | 'delete' | 'auto_flag';

export interface IModerationAuditLogDocument extends Document {
  targetType: ModerationTargetType;
  targetId: Types.ObjectId;
  productId: Types.ObjectId | null;
  moderator: Types.ObjectId | null;
  action: ModerationAuditAction;
  previousStatus: string | null;
  newStatus: string;
  reason: string | null;
  createdAt: Date;
}

const ModerationAuditLogSchema = new Schema<IModerationAuditLogDocument>(
  {
    targetType: {
      type: String,
      enum: ['review', 'question', 'answer'],
      required: true,
    },
    targetId: {
      type: Schema.Types.ObjectId,
      required: true,
    },
    productId: {
      type: Schema.Types.ObjectId,
      ref: 'Product',
      default: null,
    },
    moderator: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    action: {
      type: String,
      enum: ['approve', 'reject', 'hide', 'restore', 'delete', 'auto_flag'],
      required: true,
    },
    previousStatus: {
      type: String,
      default: null,
    },
    newStatus: {
      type: String,
      required: true,
    },
    reason: {
      type: String,
      trim: true,
      default: null,
      maxlength: 400,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  },
);

ModerationAuditLogSchema.index({ targetType: 1, targetId: 1, createdAt: -1 });
ModerationAuditLogSchema.index({ createdAt: -1 });

export const ModerationAuditLogModel = mongoose.model<IModerationAuditLogDocument>(
  'ModerationAuditLog',
  ModerationAuditLogSchema,
);
