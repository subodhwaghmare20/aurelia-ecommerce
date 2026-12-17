import type { Types } from 'mongoose';
import { auditLogService } from '../../../features/security/services/audit-log.service';
import { type AuthAuditEventType } from '../../users/models/auth-audit-log.model';
import {
  RefreshSessionModel,
  type RefreshSessionDocument,
  type SessionRevocationReason,
} from '../../users/models/refresh-session.model';

export interface CreateRefreshSessionInput {
  readonly customerId: Types.ObjectId | string;
  readonly refreshTokenHash: string;
  readonly tokenFamilyId: string;
  readonly rememberMe: boolean;
  readonly expiresAt: Date;
  readonly userAgent: string;
  readonly ipAddress: string;
  readonly deviceLabel: string;
}

export interface AuditLogInput {
  readonly eventType: AuthAuditEventType;
  readonly customerId?: Types.ObjectId | string | null;
  readonly maskedIdentifier?: string;
  readonly ipAddress: string;
  readonly userAgent: string;
  readonly outcome: 'success' | 'failure' | 'blocked';
  readonly reason?: string;
}

export class SessionRepository {
  public async createSession(input: CreateRefreshSessionInput): Promise<RefreshSessionDocument> {
    const doc = await RefreshSessionModel.create({
      customerId: input.customerId,
      refreshTokenHash: input.refreshTokenHash,
      tokenFamilyId: input.tokenFamilyId,
      rememberMe: input.rememberMe,
      expiresAt: input.expiresAt,
      revokedAt: null,
      revocationReason: null,
      replacedBySessionId: null,
      deviceInfo: {
        userAgent: input.userAgent.slice(0, 512),
        ipAddress: input.ipAddress.slice(0, 64),
        deviceLabel: input.deviceLabel.slice(0, 120),
      },
      lastUsedAt: new Date(),
    });
    return doc.toObject();
  }

  public async findByTokenHash(refreshTokenHash: string): Promise<RefreshSessionDocument | null> {
    return RefreshSessionModel.findOne({ refreshTokenHash }).lean<RefreshSessionDocument>().exec();
  }

  public async findActiveById(sessionId: string): Promise<RefreshSessionDocument | null> {
    return RefreshSessionModel.findOne({
      _id: sessionId,
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    })
      .lean<RefreshSessionDocument>()
      .exec();
  }

  /**
   * Atomically marks the presented active session as rotated and creates its replacement.
   * Returns null if another request already revoked/rotated the session.
   */
  public async rotateSessionAtomically(
    currentSessionId: Types.ObjectId,
    replacement: CreateRefreshSessionInput,
  ): Promise<RefreshSessionDocument | null> {
    const now = new Date();
    const locked = await RefreshSessionModel.findOneAndUpdate(
      { _id: currentSessionId, revokedAt: null, expiresAt: { $gt: now } },
      { $set: { revokedAt: now, revocationReason: 'rotated', lastUsedAt: now } },
      { returnDocument: 'after' },
    )
      .lean<RefreshSessionDocument>()
      .exec();

    if (!locked) {
      return null;
    }

    const nextSession = await this.createSession(replacement);
    await RefreshSessionModel.updateOne(
      { _id: currentSessionId },
      { $set: { replacedBySessionId: nextSession._id } },
    ).exec();

    return nextSession;
  }

  public async revokeSessionById(
    sessionId: Types.ObjectId | string,
    reason: SessionRevocationReason,
  ): Promise<void> {
    await RefreshSessionModel.updateOne(
      { _id: sessionId, revokedAt: null },
      { $set: { revokedAt: new Date(), revocationReason: reason } },
    ).exec();
  }

  public async revokeTokenFamily(
    tokenFamilyId: string,
    reason: SessionRevocationReason,
  ): Promise<void> {
    await RefreshSessionModel.updateMany(
      { tokenFamilyId, revokedAt: null },
      { $set: { revokedAt: new Date(), revocationReason: reason } },
    ).exec();
  }

  public async revokeAllCustomerSessions(
    customerId: Types.ObjectId | string,
    reason: SessionRevocationReason,
    exceptSessionId?: string,
  ): Promise<void> {
    const filter: Record<string, unknown> = {
      customerId,
      revokedAt: null,
    };
    if (exceptSessionId) {
      filter['_id'] = { $ne: exceptSessionId };
    }
    await RefreshSessionModel.updateMany(filter, {
      $set: { revokedAt: new Date(), revocationReason: reason },
    }).exec();
  }

  public async recordAuditEvent(input: AuditLogInput): Promise<void> {
    await auditLogService.appendAuditRecord({
      eventType: input.eventType,
      actorType: 'customer',
      customerId: input.customerId ?? null,
      actorUserId: input.customerId ?? null,
      action: input.eventType,
      targetResource: input.customerId ? `user:${input.customerId.toString()}` : 'auth',
      maskedIdentifier: input.maskedIdentifier ?? '',
      ipAddress: input.ipAddress,
      userAgent: input.userAgent,
      outcome: input.outcome,
      reason: input.reason ?? '',
    });
  }
}

export const sessionRepository = new SessionRepository();
