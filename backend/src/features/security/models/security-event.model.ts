import { Schema, model, type Document, type Types } from 'mongoose';

export type SecurityEventType =
  | 'repeated_failed_logins'
  | 'refresh_token_reuse'
  | 'password_reset_abuse'
  | 'rapid_account_creation'
  | 'coupon_validation_abuse'
  | 'rate_limit_spike'
  | 'repeated_unauthorized_access'
  | 'unexpected_permission_change'
  | 'unusual_refund_activity'
  | 'suspicious_admin_action'
  | 'malicious_upload_attempt'
  | 'invalid_webhook_signature';

export type SecurityEventSeverity = 'low' | 'medium' | 'high' | 'critical';
export type SecurityEventStatus = 'new' | 'investigating' | 'resolved' | 'dismissed';

export interface ISecurityInvestigationNoteSubdoc {
  _id: Types.ObjectId;
  author: Types.ObjectId;
  authorName: string;
  note: string;
  createdAt: Date;
}

export interface ISecurityEventDocument extends Document {
  eventType: SecurityEventType;
  severity: SecurityEventSeverity;
  actorUser: Types.ObjectId | null;
  actorType: 'customer' | 'admin' | 'system' | 'external_provider';
  relatedResource: string;
  ipAddress: string;
  description: string;
  detectionRule: string;
  thresholdValue: number;
  observedCount: number;
  status: SecurityEventStatus;
  assignedTo: Types.ObjectId | null;
  investigationNotes: ISecurityInvestigationNoteSubdoc[];
  resolutionSummary: string | null;
  resolvedAt: Date | null;
  resolvedBy: Types.ObjectId | null;
  correlationId: string;
  detectedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const SecurityInvestigationNoteSchema = new Schema<ISecurityInvestigationNoteSubdoc>(
  {
    author: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    authorName: { type: String, required: true, trim: true, maxlength: 120 },
    note: { type: String, required: true, trim: true, maxlength: 1200 },
    createdAt: { type: Date, default: () => new Date() },
  },
  { _id: true },
);

const SecurityEventSchema = new Schema<ISecurityEventDocument>(
  {
    eventType: {
      type: String,
      enum: [
        'repeated_failed_logins',
        'refresh_token_reuse',
        'password_reset_abuse',
        'rapid_account_creation',
        'coupon_validation_abuse',
        'rate_limit_spike',
        'repeated_unauthorized_access',
        'unexpected_permission_change',
        'unusual_refund_activity',
        'suspicious_admin_action',
        'malicious_upload_attempt',
        'invalid_webhook_signature',
      ],
      required: true,
      index: true,
    },
    severity: {
      type: String,
      enum: ['low', 'medium', 'high', 'critical'],
      default: 'medium',
      index: true,
    },
    actorUser: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    actorType: {
      type: String,
      enum: ['customer', 'admin', 'system', 'external_provider'],
      default: 'system',
    },
    relatedResource: { type: String, default: '', trim: true, maxlength: 180 },
    ipAddress: { type: String, default: 'Unknown', trim: true, maxlength: 64, index: true },
    description: { type: String, required: true, trim: true, maxlength: 600 },
    detectionRule: { type: String, required: true, trim: true, maxlength: 120 },
    thresholdValue: { type: Number, default: 1, min: 1 },
    observedCount: { type: Number, default: 1, min: 1 },
    status: {
      type: String,
      enum: ['new', 'investigating', 'resolved', 'dismissed'],
      default: 'new',
      index: true,
    },
    assignedTo: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    investigationNotes: { type: [SecurityInvestigationNoteSchema], default: [] },
    resolutionSummary: { type: String, default: null, trim: true, maxlength: 600 },
    resolvedAt: { type: Date, default: null },
    resolvedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    correlationId: { type: String, default: '', trim: true, maxlength: 64 },
    detectedAt: { type: Date, default: () => new Date(), index: true },
  },
  {
    timestamps: true,
    collection: 'security_events',
  },
);

SecurityEventSchema.index({ status: 1, severity: 1, detectedAt: -1 });
SecurityEventSchema.index({ eventType: 1, ipAddress: 1, status: 1 });

export const SecurityEventModel = model<ISecurityEventDocument>(
  'SecurityEvent',
  SecurityEventSchema,
);

export interface SecurityEventDto {
  readonly id: string;
  readonly eventType: SecurityEventType;
  readonly severity: SecurityEventSeverity;
  readonly actorUserId: string | null;
  readonly actorType: ISecurityEventDocument['actorType'];
  readonly relatedResource: string;
  readonly ipAddress: string;
  readonly description: string;
  readonly detectionRule: string;
  readonly thresholdValue: number;
  readonly observedCount: number;
  readonly status: SecurityEventStatus;
  readonly assignedToId: string | null;
  readonly investigationNotes: ReadonlyArray<{
    readonly id: string;
    readonly authorId: string;
    readonly authorName: string;
    readonly note: string;
    readonly createdAt: string;
  }>;
  readonly resolutionSummary: string | null;
  readonly resolvedAt: string | null;
  readonly correlationId: string;
  readonly detectedAt: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export function mapSecurityEventToDto(doc: ISecurityEventDocument): SecurityEventDto {
  return {
    id: doc._id.toString(),
    eventType: doc.eventType,
    severity: doc.severity,
    actorUserId: doc.actorUser ? doc.actorUser.toString() : null,
    actorType: doc.actorType,
    relatedResource: doc.relatedResource,
    ipAddress: doc.ipAddress,
    description: doc.description,
    detectionRule: doc.detectionRule,
    thresholdValue: doc.thresholdValue,
    observedCount: doc.observedCount,
    status: doc.status,
    assignedToId: doc.assignedTo ? doc.assignedTo.toString() : null,
    investigationNotes: (doc.investigationNotes ?? []).map((n) => ({
      id: n._id.toString(),
      authorId: n.author.toString(),
      authorName: n.authorName,
      note: n.note,
      createdAt: n.createdAt.toISOString(),
    })),
    resolutionSummary: doc.resolutionSummary ?? null,
    resolvedAt: doc.resolvedAt ? doc.resolvedAt.toISOString() : null,
    correlationId: doc.correlationId || '',
    detectedAt: doc.detectedAt.toISOString(),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}
