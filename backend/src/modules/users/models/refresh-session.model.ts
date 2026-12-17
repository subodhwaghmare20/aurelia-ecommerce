import { Schema, model, type Types } from 'mongoose';

export type SessionRevocationReason =
  | 'logout'
  | 'logout_all'
  | 'rotated'
  | 'reuse_detected'
  | 'password_reset'
  | 'password_change'
  | 'user_revoked'
  | 'role_changed'
  | 'revoke_others'
  | 'admin_revoked';

export interface RefreshSessionDocument {
  _id: Types.ObjectId;
  customerId: Types.ObjectId;
  refreshTokenHash: string;
  tokenFamilyId: string;
  rememberMe: boolean;
  expiresAt: Date;
  revokedAt: Date | null;
  revocationReason: SessionRevocationReason | null;
  replacedBySessionId: Types.ObjectId | null;
  deviceInfo: {
    userAgent: string;
    ipAddress: string;
    deviceLabel: string;
  };
  lastUsedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const RefreshSessionSchema = new Schema<RefreshSessionDocument>(
  {
    customerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    refreshTokenHash: {
      type: String,
      required: true,
    },
    tokenFamilyId: {
      type: String,
      required: true,
    },
    rememberMe: {
      type: Boolean,
      default: false,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    revocationReason: {
      type: String,
      enum: [
        'logout',
        'logout_all',
        'rotated',
        'reuse_detected',
        'password_reset',
        'password_change',
        'user_revoked',
        'role_changed',
        'revoke_others',
        'admin_revoked',
      ],
      default: null,
    },
    replacedBySessionId: {
      type: Schema.Types.ObjectId,
      ref: 'RefreshSession',
      default: null,
    },
    deviceInfo: {
      userAgent: { type: String, default: 'Unknown', maxlength: 512 },
      ipAddress: { type: String, default: 'Unknown', maxlength: 64 },
      deviceLabel: { type: String, default: 'Web Browser', maxlength: 120 },
    },
    lastUsedAt: {
      type: Date,
      default: () => new Date(),
    },
  },
  {
    timestamps: true,
    collection: 'refresh_sessions',
  },
);

RefreshSessionSchema.index({ refreshTokenHash: 1 }, { unique: true });
RefreshSessionSchema.index({ customerId: 1, revokedAt: 1, expiresAt: 1 });
RefreshSessionSchema.index({ tokenFamilyId: 1 });
// Retain expired sessions briefly (24h) for token reuse detection before TTL cleanup
RefreshSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 86400 });

export const RefreshSessionModel = model<RefreshSessionDocument>(
  'RefreshSession',
  RefreshSessionSchema,
);
