import crypto from 'node:crypto';
import { Schema, model, type Types } from 'mongoose';
import { envConfig } from '../../../config/env.config';

export type AuditActorType = 'customer' | 'admin' | 'system' | 'external_provider';

export type AuthAuditEventType =
  | 'register'
  | 'email_verify'
  | 'email_verify_resend'
  | 'login_success'
  | 'login_failed'
  | 'login_locked'
  | 'token_refresh'
  | 'token_reuse_detected'
  | 'logout'
  | 'logout_all'
  | 'forgot_password'
  | 'reset_password'
  | 'change_password'
  | 'profile_update'
  | 'session_revoked'
  | 'other_sessions_revoked'
  | 'admin_session_revoked'
  | 'csrf_rejected'
  | 'role_assigned'
  | 'permission_denied'
  | 'admin_access_granted'
  | 'super_admin_bootstrap'
  | 'report_exported'
  | 'product_created'
  | 'product_updated'
  | 'product_published'
  | 'product_unpublished'
  | 'product_archived'
  | 'product_deleted'
  | 'product_duplicated'
  | 'product_images_updated'
  | 'product_bulk_updated'
  | 'category_created'
  | 'category_updated'
  | 'category_deleted'
  | 'category_reordered'
  | 'category_media_updated'
  | 'brand_created'
  | 'brand_updated'
  | 'brand_deleted'
  | 'brand_media_updated'
  | 'warehouse_created'
  | 'warehouse_updated'
  | 'warehouse_deactivated'
  | 'inventory_received'
  | 'inventory_adjusted'
  | 'inventory_threshold_updated'
  | 'stock_transfer_created'
  | 'stock_transfer_updated'
  | 'stock_transfer_completed'
  | 'stock_transfer_cancelled'
  | 'order_status_updated'
  | 'order_assigned'
  | 'order_note_added'
  | 'order_cancellation_processed'
  | 'orders_bulk_updated'
  | 'orders_exported'
  | 'shipment_created'
  | 'shipment_updated'
  | 'shipment_status_updated'
  | 'shipment_cancelled'
  | 'shipment_tracking_added'
  | 'shipment_webhook_processed'
  | 'shipment_label_accessed'
  | 'coupon_created'
  | 'coupon_updated'
  | 'coupon_status_updated'
  | 'coupon_archived'
  | 'coupon_bulk_generated'
  | 'promotion_created'
  | 'promotion_updated'
  | 'promotion_status_updated'
  | 'promotion_archived'
  | 'promotion_banner_updated'
  | 'coupon_redemption_pending'
  | 'coupon_redemption_confirmed'
  | 'coupon_redemption_released'
  | 'support_ticket_created'
  | 'support_ticket_updated'
  | 'support_ticket_assigned'
  | 'support_ticket_replied'
  | 'support_ticket_note_added'
  | 'support_ticket_closed'
  | 'support_ticket_reopened'
  | 'return_policy_created'
  | 'return_policy_updated'
  | 'return_request_created'
  | 'return_request_approved'
  | 'return_request_rejected'
  | 'return_request_status_updated'
  | 'return_inspection_recorded'
  | 'return_request_cancelled'
  | 'cancellation_requested'
  | 'cancellation_approved'
  | 'cancellation_rejected'
  | 'refund_initiated'
  | 'refund_retried'
  | 'refund_succeeded'
  | 'refund_failed'
  | 'refund_webhook_processed'
  | 'notification_preferences_updated'
  | 'notification_unsubscribed'
  | 'notification_delivery_retried'
  | 'notification_delivery_cancelled'
  | 'notification_template_updated'
  | 'email_webhook_processed'
  | 'email_suppressed'
  | 'privacy_data_exported'
  | 'account_anonymized'
  | 'security_event_detected'
  | 'security_event_updated'
  | 'security_event_note_added'
  | 'rate_limit_exceeded'
  | 'malicious_upload_blocked'
  | 'webhook_signature_rejected';

export interface AuthAuditLogDocument {
  _id: Types.ObjectId;
  eventId: string;
  eventType: AuthAuditEventType;
  actorType: AuditActorType;
  customerId: Types.ObjectId | null;
  actorUserId: Types.ObjectId | null;
  action: string;
  targetResource: string;
  resourceType: string;
  resourceId: string;
  description: string;
  previousStateSummary: Record<string, unknown> | null;
  newStateSummary: Record<string, unknown> | null;
  metadata: Record<string, unknown>;
  correlationId: string;
  maskedIdentifier: string;
  ipAddress: string;
  userAgent: string;
  outcome: 'success' | 'failure' | 'blocked';
  reason: string;
  sequenceNumber: number | null;
  previousHash: string | null;
  recordHash: string | null;
  hashVersion: number;
  createdAt: Date;
}

const AuthAuditLogSchema = new Schema<AuthAuditLogDocument>(
  {
    eventId: {
      type: String,
      default: () => crypto.randomUUID(),
      trim: true,
      maxlength: 64,
    },
    eventType: { type: String, required: true, index: true },
    actorType: {
      type: String,
      enum: ['customer', 'admin', 'system', 'external_provider'],
      default: 'system',
      index: true,
    },
    customerId: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    actorUserId: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    action: { type: String, default: '', maxlength: 160, index: true },
    targetResource: { type: String, default: '', maxlength: 160 },
    resourceType: { type: String, default: '', maxlength: 80, index: true },
    resourceId: { type: String, default: '', maxlength: 100 },
    description: { type: String, default: '', maxlength: 400 },
    previousStateSummary: { type: Schema.Types.Mixed, default: null },
    newStateSummary: { type: Schema.Types.Mixed, default: null },
    metadata: { type: Schema.Types.Mixed, default: {} },
    correlationId: { type: String, default: '', maxlength: 64, index: true },
    maskedIdentifier: { type: String, default: '', maxlength: 120 },
    ipAddress: { type: String, default: 'Unknown', maxlength: 64 },
    userAgent: { type: String, default: 'Unknown', maxlength: 512 },
    outcome: { type: String, enum: ['success', 'failure', 'blocked'], required: true, index: true },
    reason: { type: String, default: '', maxlength: 240 },
    sequenceNumber: { type: Number, default: null },
    previousHash: { type: String, default: null, maxlength: 128 },
    recordHash: { type: String, default: null, maxlength: 128 },
    hashVersion: { type: Number, default: 0 },
    createdAt: { type: Date, default: () => new Date() },
  },
  {
    timestamps: false,
    collection: 'auth_audit_logs',
  },
);

AuthAuditLogSchema.index({ eventId: 1 }, { unique: true, sparse: true });
AuthAuditLogSchema.index({ sequenceNumber: 1 }, { unique: true, sparse: true });
AuthAuditLogSchema.index({ createdAt: -1, eventType: 1 });
AuthAuditLogSchema.index(
  { createdAt: 1 },
  { expireAfterSeconds: envConfig.auditRetentionDays * 86400 },
);

// Enforce append-only semantics at the Mongoose model boundary
const APPEND_ONLY_MSG =
  'Audit logs are strictly append-only and cannot be modified or deleted by application queries.';

for (const op of [
  'updateOne',
  'updateMany',
  'findOneAndUpdate',
  'replaceOne',
  'deleteOne',
  'findOneAndDelete',
] as const) {
  AuthAuditLogSchema.pre(op, function () {
    throw new Error(APPEND_ONLY_MSG);
  });
}

AuthAuditLogSchema.pre('deleteMany', function () {
  if (!envConfig.isTest) {
    throw new Error(APPEND_ONLY_MSG);
  }
});

export const AuthAuditLogModel = model<AuthAuditLogDocument>('AuthAuditLog', AuthAuditLogSchema);
