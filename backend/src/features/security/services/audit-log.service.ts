import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { envConfig } from '../../../config/env.config';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import {
  AuthAuditLogModel,
  type AuditActorType,
  type AuthAuditEventType,
  type AuthAuditLogDocument,
} from '../../../modules/users/models/auth-audit-log.model';
import { ApiError } from '../../../utils/api-error.util';
import { logger } from '../../../utils/logger.util';
import { buildPaginationMeta, type PaginationMeta } from '../../../utils/pagination.util';
import { AuditChainStateModel } from '../models/audit-chain-state.model';
import { redactSensitiveData } from '../utils/redaction.util';

const LOG_CONTEXT = 'AuditLogService';
const CHAIN_KEY = 'primary_audit_chain_v1';

export interface AppendAuditRecordInput {
  readonly eventType: AuthAuditEventType;
  readonly actorType?: AuditActorType;
  readonly actorUserId?: string | mongoose.Types.ObjectId | null;
  readonly customerId?: string | mongoose.Types.ObjectId | null;
  readonly action?: string;
  readonly targetResource?: string;
  readonly resourceType?: string;
  readonly resourceId?: string;
  readonly description?: string;
  readonly previousStateSummary?: Record<string, unknown> | null;
  readonly newStateSummary?: Record<string, unknown> | null;
  readonly metadata?: Record<string, unknown>;
  readonly correlationId?: string;
  readonly maskedIdentifier?: string;
  readonly ipAddress?: string;
  readonly userAgent?: string;
  readonly outcome: 'success' | 'failure' | 'blocked';
  readonly reason?: string;
}

export interface AuditLogEntryDto {
  readonly id: string;
  readonly eventId: string;
  readonly eventType: AuthAuditEventType;
  readonly actorType: AuditActorType;
  readonly actorUserId: string | null;
  readonly action: string;
  readonly targetResource: string;
  readonly resourceType: string;
  readonly resourceId: string;
  readonly description: string;
  readonly previousStateSummary: Record<string, unknown> | null;
  readonly newStateSummary: Record<string, unknown> | null;
  readonly metadata: Record<string, unknown>;
  readonly correlationId: string;
  readonly maskedIdentifier: string;
  readonly ipAddress: string;
  readonly outcome: 'success' | 'failure' | 'blocked';
  readonly reason: string;
  readonly sequenceNumber: number | null;
  readonly hashVersion: number;
  readonly recordHash: string | null;
  readonly previousHash: string | null;
  readonly createdAt: string;
}

export interface AuditIntegrityReport {
  readonly valid: boolean;
  readonly checkedAt: string;
  readonly totalInspected: number;
  readonly chainedRecordsVerified: number;
  readonly legacyRecordsSkipped: number;
  readonly firstBrokenSequence: number | null;
  readonly firstBrokenId: string | null;
  readonly brokenReason: string | null;
  readonly disclaimer: string;
}

function deriveResourceParts(targetResource: string): {
  readonly resourceType: string;
  readonly resourceId: string;
} {
  const cleaned = targetResource.trim();
  if (!cleaned) {
    return { resourceType: '', resourceId: '' };
  }
  const colonIdx = cleaned.indexOf(':');
  if (colonIdx > 0) {
    return {
      resourceType: cleaned.slice(0, colonIdx).slice(0, 80),
      resourceId: cleaned.slice(colonIdx + 1).slice(0, 100),
    };
  }
  return { resourceType: cleaned.slice(0, 80), resourceId: '' };
}

function computeCanonicalHash(input: {
  readonly eventId: string;
  readonly sequenceNumber: number;
  readonly eventType: string;
  readonly actorType: string;
  readonly actorUserId: string | null;
  readonly action: string;
  readonly targetResource: string;
  readonly outcome: string;
  readonly createdAtIso: string;
  readonly previousHash: string;
}): string {
  const canonical = JSON.stringify([
    input.eventId,
    input.sequenceNumber,
    input.eventType,
    input.actorType,
    input.actorUserId ?? '',
    input.action,
    input.targetResource,
    input.outcome,
    input.createdAtIso,
    input.previousHash,
  ]);
  return crypto
    .createHmac('sha256', envConfig.auditHashSecret)
    .update(canonical, 'utf8')
    .digest('hex');
}

export function mapAuditLogToDto(doc: AuthAuditLogDocument): AuditLogEntryDto {
  return {
    id: doc._id.toString(),
    eventId: doc.eventId || doc._id.toString(),
    eventType: doc.eventType,
    actorType: doc.actorType || 'system',
    actorUserId: doc.actorUserId
      ? doc.actorUserId.toString()
      : doc.customerId
        ? doc.customerId.toString()
        : null,
    action: doc.action || '',
    targetResource: doc.targetResource || '',
    resourceType: doc.resourceType || '',
    resourceId: doc.resourceId || '',
    description: doc.description || doc.reason || '',
    previousStateSummary: doc.previousStateSummary ?? null,
    newStateSummary: doc.newStateSummary ?? null,
    metadata: doc.metadata && typeof doc.metadata === 'object' ? doc.metadata : {},
    correlationId: doc.correlationId || '',
    maskedIdentifier: doc.maskedIdentifier || '',
    ipAddress: doc.ipAddress || 'Unknown',
    outcome: doc.outcome,
    reason: doc.reason || '',
    sequenceNumber: doc.sequenceNumber ?? null,
    hashVersion: doc.hashVersion ?? 0,
    recordHash: doc.recordHash ?? null,
    previousHash: doc.previousHash ?? null,
    createdAt: doc.createdAt.toISOString(),
  };
}

export class AuditLogService {
  private writeQueue: Promise<unknown> = Promise.resolve();

  public appendAuditRecord(input: AppendAuditRecordInput): Promise<void> {
    const task = this.writeQueue.then(() => this.persistChainedRecord(input));
    this.writeQueue = task.catch(() => undefined);
    return task;
  }

  public async queryAuditLogs(query: {
    readonly search?: string;
    readonly eventType?: string;
    readonly actorType?: string;
    readonly actorUserId?: string;
    readonly resourceType?: string;
    readonly outcome?: string;
    readonly dateFrom?: string;
    readonly dateTo?: string;
    readonly page: number;
    readonly limit: number;
  }): Promise<{
    readonly items: readonly AuditLogEntryDto[];
    readonly pagination: PaginationMeta;
  }> {
    const filter: Record<string, unknown> = {};

    if (query.eventType && query.eventType !== 'all') {
      filter['eventType'] = query.eventType;
    }
    if (query.actorType && query.actorType !== 'all') {
      filter['actorType'] = query.actorType;
    }
    if (query.actorUserId && mongoose.isValidObjectId(query.actorUserId)) {
      const uid = new mongoose.Types.ObjectId(query.actorUserId);
      filter['$or'] = [{ actorUserId: uid }, { customerId: uid }];
    }
    if (query.resourceType && query.resourceType !== 'all') {
      filter['resourceType'] = query.resourceType;
    }
    if (query.outcome && query.outcome !== 'all') {
      filter['outcome'] = query.outcome;
    }
    if (query.dateFrom || query.dateTo) {
      const createdAt: Record<string, Date> = {};
      if (query.dateFrom) {
        const d = new Date(query.dateFrom);
        if (!Number.isNaN(d.getTime())) createdAt['$gte'] = d;
      }
      if (query.dateTo) {
        const d = new Date(query.dateTo);
        if (!Number.isNaN(d.getTime())) createdAt['$lte'] = d;
      }
      if (Object.keys(createdAt).length > 0) {
        filter['createdAt'] = createdAt;
      }
    }
    if (query.search) {
      const rx = new RegExp(query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      const searchClauses = [
        { eventType: rx },
        { action: rx },
        { targetResource: rx },
        { reason: rx },
        { correlationId: rx },
        { maskedIdentifier: rx },
        { eventId: rx },
      ];
      if (Array.isArray(filter['$or'])) {
        filter['$and'] = [{ $or: filter['$or'] }, { $or: searchClauses }];
        delete filter['$or'];
      } else {
        filter['$or'] = searchClauses;
      }
    }

    const skip = (query.page - 1) * query.limit;
    const [docs, totalItems] = await Promise.all([
      AuthAuditLogModel.find(filter)
        .sort({ createdAt: -1, sequenceNumber: -1 })
        .skip(skip)
        .limit(query.limit)
        .lean<AuthAuditLogDocument[]>()
        .exec(),
      AuthAuditLogModel.countDocuments(filter).exec(),
    ]);

    return {
      items: docs.map(mapAuditLogToDto),
      pagination: buildPaginationMeta(query.page, query.limit, totalItems),
    };
  }

  public async getAuditLogById(id: string): Promise<AuditLogEntryDto> {
    if (!mongoose.isValidObjectId(id)) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid audit log identifier');
    }
    const doc = await AuthAuditLogModel.findById(id).lean<AuthAuditLogDocument>().exec();
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Audit log record not found');
    }
    return mapAuditLogToDto(doc);
  }

  public async verifyChainIntegrity(limit = 500): Promise<AuditIntegrityReport> {
    const capped = Math.max(1, Math.min(2000, limit));
    const recentChainedDesc = await AuthAuditLogModel.find({
      hashVersion: { $gte: 1 },
      sequenceNumber: { $ne: null },
    })
      .sort({ sequenceNumber: -1 })
      .limit(capped)
      .lean<AuthAuditLogDocument[]>()
      .exec();

    const ordered = [...recentChainedDesc].reverse();
    const legacyRecordsSkipped = await AuthAuditLogModel.countDocuments({
      $or: [{ hashVersion: 0 }, { hashVersion: { $exists: false } }],
    }).exec();

    let chainedRecordsVerified = 0;
    let firstBrokenSequence: number | null = null;
    let firstBrokenId: string | null = null;
    let brokenReason: string | null = null;

    for (let i = 0; i < ordered.length; i++) {
      const entry = ordered[i]!;
      const seq = entry.sequenceNumber ?? 0;
      const actorId = entry.actorUserId
        ? entry.actorUserId.toString()
        : entry.customerId
          ? entry.customerId.toString()
          : null;

      if (i > 0) {
        const prev = ordered[i - 1]!;
        if (entry.previousHash !== prev.recordHash) {
          firstBrokenSequence = seq;
          firstBrokenId = entry._id.toString();
          brokenReason = `Hash chain link mismatch before sequence #${seq}`;
          break;
        }
        if ((prev.sequenceNumber ?? 0) + 1 !== seq) {
          firstBrokenSequence = seq;
          firstBrokenId = entry._id.toString();
          brokenReason = `Sequence gap detected between #${prev.sequenceNumber} and #${seq}`;
          break;
        }
      }

      const expectedHash = computeCanonicalHash({
        eventId: entry.eventId || entry._id.toString(),
        sequenceNumber: seq,
        eventType: entry.eventType,
        actorType: entry.actorType || 'system',
        actorUserId: actorId,
        action: entry.action || '',
        targetResource: entry.targetResource || '',
        outcome: entry.outcome,
        createdAtIso: entry.createdAt.toISOString(),
        previousHash: entry.previousHash || 'GENESIS',
      });

      if (expectedHash !== entry.recordHash) {
        firstBrokenSequence = seq;
        firstBrokenId = entry._id.toString();
        brokenReason = `Canonical HMAC digest mismatch on sequence #${seq}`;
        break;
      }

      chainedRecordsVerified += 1;
    }

    return {
      valid: brokenReason === null,
      checkedAt: new Date().toISOString(),
      totalInspected: ordered.length + legacyRecordsSkipped,
      chainedRecordsVerified,
      legacyRecordsSkipped,
      firstBrokenSequence,
      firstBrokenId,
      brokenReason,
      disclaimer:
        'Hash chaining detects post-write tampering across chained records inside MongoDB; external write-once WORM/SIEM replication is still required for full compliance-grade immutability.',
    };
  }

  private async persistChainedRecord(input: AppendAuditRecordInput): Promise<void> {
    try {
      const targetResource = (input.targetResource ?? '').slice(0, 160);
      const derived = deriveResourceParts(targetResource);
      const resourceType = (input.resourceType ?? derived.resourceType).slice(0, 80);
      const resourceId = (input.resourceId ?? derived.resourceId).slice(0, 100);
      const action = (input.action ?? input.eventType).slice(0, 160);
      const eventId = crypto.randomUUID();
      const createdAt = new Date();

      const actorObjId =
        input.actorUserId && mongoose.isValidObjectId(input.actorUserId)
          ? new mongoose.Types.ObjectId(input.actorUserId)
          : null;
      const customerObjId =
        input.customerId && mongoose.isValidObjectId(input.customerId)
          ? new mongoose.Types.ObjectId(input.customerId)
          : actorObjId;

      const resolvedActorType: AuditActorType =
        input.actorType ??
        (action.startsWith('admin_') || input.eventType === 'role_assigned'
          ? 'admin'
          : customerObjId
            ? 'customer'
            : 'system');

      // Advance chain state counter atomically in MongoDB
      const currentState = await AuditChainStateModel.findOneAndUpdate(
        { key: CHAIN_KEY },
        { $inc: { lastSequenceNumber: 1 }, $setOnInsert: { key: CHAIN_KEY, lastHash: 'GENESIS' } },
        { upsert: true, returnDocument: 'after' },
      )
        .lean()
        .exec();

      const sequenceNumber = currentState?.lastSequenceNumber ?? 1;
      const previousHash = currentState?.lastHash ?? 'GENESIS';
      const actorStr = actorObjId
        ? actorObjId.toString()
        : customerObjId
          ? customerObjId.toString()
          : null;

      const recordHash = computeCanonicalHash({
        eventId,
        sequenceNumber,
        eventType: input.eventType,
        actorType: resolvedActorType,
        actorUserId: actorStr,
        action,
        targetResource,
        outcome: input.outcome,
        createdAtIso: createdAt.toISOString(),
        previousHash,
      });

      const safePrev = input.previousStateSummary
        ? (redactSensitiveData(input.previousStateSummary) as Record<string, unknown>)
        : null;
      const safeNew = input.newStateSummary
        ? (redactSensitiveData(input.newStateSummary) as Record<string, unknown>)
        : null;
      const safeMeta = input.metadata
        ? (redactSensitiveData(input.metadata) as Record<string, unknown>)
        : {};

      await AuthAuditLogModel.create({
        eventId,
        eventType: input.eventType,
        actorType: resolvedActorType,
        customerId: customerObjId,
        actorUserId: actorObjId,
        action,
        targetResource,
        resourceType,
        resourceId,
        description: (input.description ?? input.reason ?? '').slice(0, 400),
        previousStateSummary: safePrev,
        newStateSummary: safeNew,
        metadata: safeMeta,
        correlationId: (input.correlationId ?? crypto.randomUUID()).slice(0, 64),
        maskedIdentifier: (input.maskedIdentifier ?? '').slice(0, 120),
        ipAddress: (input.ipAddress ?? 'Unknown').slice(0, 64),
        userAgent: (input.userAgent ?? 'Unknown').slice(0, 512),
        outcome: input.outcome,
        reason: (input.reason ?? '').slice(0, 240),
        sequenceNumber,
        previousHash,
        recordHash,
        hashVersion: 1,
        createdAt,
      });

      await AuditChainStateModel.updateOne(
        { key: CHAIN_KEY, lastSequenceNumber: sequenceNumber },
        { $set: { lastHash: recordHash } },
      ).exec();
    } catch (error) {
      logger.warn(LOG_CONTEXT, `Failed to persist audit record: ${String(error)}`);
    }
  }
}

export const auditLogService = new AuditLogService();
