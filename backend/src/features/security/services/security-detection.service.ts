import type { Request } from 'express';
import mongoose from 'mongoose';
import type { AuthorizedSubject } from '../../../authorization/types/authorization.types';
import { envConfig } from '../../../config/env.config';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { sessionRepository } from '../../../modules/auth/repositories/session.repository';
import { AuthAuditLogModel } from '../../../modules/users/models/auth-audit-log.model';
import { RefreshSessionModel } from '../../../modules/users/models/refresh-session.model';
import { extractUserRoles, UserModel } from '../../../modules/users/models/user.model';
import { ApiError } from '../../../utils/api-error.util';
import { logger } from '../../../utils/logger.util';
import { buildPaginationMeta, type PaginationMeta } from '../../../utils/pagination.util';
import { notificationDispatcherService } from '../../notifications/services/notification-dispatcher.service';
import {
  mapSecurityEventToDto,
  SecurityEventModel,
  type ISecurityEventDocument,
  type SecurityEventDto,
  type SecurityEventSeverity,
  type SecurityEventStatus,
  type SecurityEventType,
} from '../models/security-event.model';
import { auditLogService } from './audit-log.service';

const LOG_CONTEXT = 'SecurityDetectionService';

export interface SecurityOverviewDto {
  readonly openEventsCount: number;
  readonly investigatingEventsCount: number;
  readonly criticalOrHighOpenCount: number;
  readonly failedLoginsLast24h: number;
  readonly rateLimitIncidentsLast24h: number;
  readonly sessionRevocationsLast24h: number;
  readonly activeSessionsCount: number;
  readonly adminActionsLast24h: number;
  readonly recentEvents: readonly SecurityEventDto[];
}

export interface SecurityTrendPointDto {
  readonly date: string;
  readonly failedLogins: number;
  readonly blockedRequests: number;
  readonly securityEvents: number;
  readonly adminActions: number;
}

export interface AdminSecuritySessionDto {
  readonly id: string;
  readonly userId: string;
  readonly userEmail: string | null;
  readonly userName: string | null;
  readonly tokenFamilyId: string;
  readonly deviceLabel: string;
  readonly userAgent: string;
  readonly ipAddress: string;
  readonly rememberMe: boolean;
  readonly isActive: boolean;
  readonly revokedAt: string | null;
  readonly revocationReason: string | null;
  readonly lastUsedAt: string;
  readonly expiresAt: string;
  readonly createdAt: string;
}

export class SecurityDetectionService {
  public async evaluateLoginFailureSignal(input: {
    readonly userId?: string | null;
    readonly maskedIdentifier: string;
    readonly ipAddress: string;
    readonly correlationId?: string;
  }): Promise<void> {
    try {
      const windowStart = new Date(Date.now() - envConfig.securitySuspiciousWindowMs);
      const count = await AuthAuditLogModel.countDocuments({
        eventType: { $in: ['login_failed', 'login_locked'] },
        createdAt: { $gte: windowStart },
        $or: [
          ...(input.userId && mongoose.isValidObjectId(input.userId)
            ? [{ customerId: new mongoose.Types.ObjectId(input.userId) }]
            : []),
          { ipAddress: input.ipAddress },
        ],
      }).exec();

      if (count >= envConfig.securitySuspiciousFailedLoginsThreshold) {
        await this.recordOrEscalateEvent({
          eventType: 'repeated_failed_logins',
          severity:
            count >= envConfig.securitySuspiciousFailedLoginsThreshold * 2 ? 'high' : 'medium',
          actorUserId: input.userId ?? null,
          actorType: 'customer',
          relatedResource: input.maskedIdentifier
            ? `account:${input.maskedIdentifier}`
            : `ip:${input.ipAddress}`,
          ipAddress: input.ipAddress,
          description: `Detected ${count} failed sign-in attempts within configured monitoring window.`,
          detectionRule: 'rule_failed_logins_window_threshold',
          thresholdValue: envConfig.securitySuspiciousFailedLoginsThreshold,
          observedCount: count,
          correlationId: input.correlationId,
        });
      }
    } catch (error) {
      logger.warn(LOG_CONTEXT, `Failed login evaluation failed: ${String(error)}`);
    }
  }

  public async recordRefreshTokenReuseSignal(input: {
    readonly userId: string;
    readonly ipAddress: string;
    readonly tokenFamilyId: string;
  }): Promise<void> {
    await this.recordOrEscalateEvent({
      eventType: 'refresh_token_reuse',
      severity: 'critical',
      actorUserId: input.userId,
      actorType: 'customer',
      relatedResource: `token_family:${input.tokenFamilyId}`,
      ipAddress: input.ipAddress,
      description: `Refresh token reuse detected for family ${input.tokenFamilyId}; entire session family revoked.`,
      detectionRule: 'rule_refresh_token_family_replay',
      thresholdValue: 1,
      observedCount: 1,
    });
  }

  public async evaluatePasswordResetAbuse(input: {
    readonly ipAddress: string;
    readonly maskedIdentifier: string;
  }): Promise<void> {
    try {
      const windowStart = new Date(Date.now() - envConfig.securitySuspiciousWindowMs);
      const count = await AuthAuditLogModel.countDocuments({
        eventType: 'forgot_password',
        ipAddress: input.ipAddress,
        createdAt: { $gte: windowStart },
      }).exec();

      if (count >= 4) {
        await this.recordOrEscalateEvent({
          eventType: 'password_reset_abuse',
          severity: 'medium',
          actorType: 'customer',
          relatedResource: input.maskedIdentifier
            ? `recovery:${input.maskedIdentifier}`
            : 'auth:recovery',
          ipAddress: input.ipAddress,
          description: `Elevated password recovery activity (${count} requests in window from same IP).`,
          detectionRule: 'rule_password_reset_frequency',
          thresholdValue: 4,
          observedCount: count,
        });
      }
    } catch (error) {
      logger.warn(LOG_CONTEXT, `Password reset check failed: ${String(error)}`);
    }
  }

  public async recordUnauthorizedAccessSignal(input: {
    readonly actorUserId: string | null;
    readonly ipAddress: string;
    readonly resource: string;
    readonly correlationId?: string;
  }): Promise<void> {
    try {
      const windowStart = new Date(Date.now() - envConfig.securitySuspiciousWindowMs);
      const filter: Record<string, unknown> = {
        eventType: 'permission_denied',
        createdAt: { $gte: windowStart },
      };
      if (input.actorUserId && mongoose.isValidObjectId(input.actorUserId)) {
        filter['$or'] = [
          { actorUserId: new mongoose.Types.ObjectId(input.actorUserId) },
          { ipAddress: input.ipAddress },
        ];
      } else {
        filter['ipAddress'] = input.ipAddress;
      }

      const count = await AuthAuditLogModel.countDocuments(filter).exec();
      if (count >= 5) {
        await this.recordOrEscalateEvent({
          eventType: 'repeated_unauthorized_access',
          severity: 'high',
          actorUserId: input.actorUserId,
          actorType: input.actorUserId ? 'customer' : 'system',
          relatedResource: input.resource.slice(0, 160),
          ipAddress: input.ipAddress,
          description: `Detected ${count} denied authorization attempts across protected endpoints.`,
          detectionRule: 'rule_repeated_permission_denied',
          thresholdValue: 5,
          observedCount: count,
          correlationId: input.correlationId,
        });
      }
    } catch (error) {
      logger.warn(LOG_CONTEXT, `Unauthorized access evaluation failed: ${String(error)}`);
    }
  }

  public async recordRateLimitHit(input: {
    readonly ipAddress: string;
    readonly endpoint: string;
  }): Promise<void> {
    try {
      await auditLogService.appendAuditRecord({
        eventType: 'rate_limit_exceeded',
        actorType: 'system',
        action: 'rate_limit_exceeded',
        targetResource: input.endpoint.slice(0, 160),
        ipAddress: input.ipAddress,
        outcome: 'blocked',
        reason: `Exceeded rate limit on ${input.endpoint}`,
      });

      const windowStart = new Date(Date.now() - envConfig.securitySuspiciousWindowMs);
      const count = await AuthAuditLogModel.countDocuments({
        eventType: 'rate_limit_exceeded',
        ipAddress: input.ipAddress,
        createdAt: { $gte: windowStart },
      }).exec();

      if (count >= envConfig.securityRateLimitSpikeThreshold) {
        await this.recordOrEscalateEvent({
          eventType: 'rate_limit_spike',
          severity: 'high',
          actorType: 'system',
          relatedResource: input.endpoint.slice(0, 160),
          ipAddress: input.ipAddress,
          description: `Observed ${count} rate-limit rejections from ${input.ipAddress}.`,
          detectionRule: 'rule_rate_limit_spike',
          thresholdValue: envConfig.securityRateLimitSpikeThreshold,
          observedCount: count,
        });
      }
    } catch (error) {
      logger.warn(LOG_CONTEXT, `Rate limit signal failed: ${String(error)}`);
    }
  }

  public async recordPrivilegeChangeSignal(input: {
    readonly actorUserId: string;
    readonly targetUserId: string;
    readonly previousRoles: readonly string[];
    readonly newRoles: readonly string[];
    readonly ipAddress: string;
  }): Promise<void> {
    const elevatedToSuper =
      !input.previousRoles.includes('super_admin') && input.newRoles.includes('super_admin');
    if (elevatedToSuper) {
      await this.recordOrEscalateEvent({
        eventType: 'unexpected_permission_change',
        severity: 'high',
        actorUserId: input.actorUserId,
        actorType: 'admin',
        relatedResource: `user:${input.targetUserId}`,
        ipAddress: input.ipAddress,
        description: `User ${input.targetUserId} granted super_admin role by ${input.actorUserId}.`,
        detectionRule: 'rule_super_admin_grant_review',
        thresholdValue: 1,
        observedCount: 1,
      });
    }
  }

  public async recordWebhookSignatureRejected(input: {
    readonly provider: string;
    readonly reason: string;
    readonly ipAddress: string;
  }): Promise<void> {
    await auditLogService.appendAuditRecord({
      eventType: 'webhook_signature_rejected',
      actorType: 'external_provider',
      action: `webhook_verify:${input.provider}`,
      targetResource: `webhook:${input.provider}`,
      ipAddress: input.ipAddress,
      outcome: 'blocked',
      reason: input.reason.slice(0, 220),
    });

    await this.recordOrEscalateEvent({
      eventType: 'invalid_webhook_signature',
      severity: 'high',
      actorType: 'external_provider',
      relatedResource: `webhook:${input.provider}`,
      ipAddress: input.ipAddress,
      description: `Rejected unsigned or invalid ${input.provider} webhook payload: ${input.reason}`,
      detectionRule: 'rule_webhook_signature_verification',
      thresholdValue: 1,
      observedCount: 1,
    });
  }

  public async recordMaliciousUploadAttempt(input: {
    readonly actorUserId: string | null;
    readonly endpoint: string;
    readonly reason: string;
    readonly ipAddress: string;
  }): Promise<void> {
    await auditLogService.appendAuditRecord({
      eventType: 'malicious_upload_blocked',
      actorUserId: input.actorUserId,
      actorType: input.actorUserId ? 'customer' : 'system',
      action: 'upload_rejected',
      targetResource: input.endpoint,
      ipAddress: input.ipAddress,
      outcome: 'blocked',
      reason: input.reason,
    });

    await this.recordOrEscalateEvent({
      eventType: 'malicious_upload_attempt',
      severity: 'high',
      actorUserId: input.actorUserId,
      actorType: input.actorUserId ? 'customer' : 'system',
      relatedResource: input.endpoint,
      ipAddress: input.ipAddress,
      description: `Blocked unsafe file upload: ${input.reason}`,
      detectionRule: 'rule_upload_content_verification',
      thresholdValue: 1,
      observedCount: 1,
    });
  }

  public async getOverview(): Promise<SecurityOverviewDto> {
    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const now = new Date();

    const [
      openEventsCount,
      investigatingEventsCount,
      criticalOrHighOpenCount,
      failedLoginsLast24h,
      rateLimitIncidentsLast24h,
      sessionRevocationsLast24h,
      activeSessionsCount,
      adminActionsLast24h,
      recentEventDocs,
    ] = await Promise.all([
      SecurityEventModel.countDocuments({ status: 'new' }).exec(),
      SecurityEventModel.countDocuments({ status: 'investigating' }).exec(),
      SecurityEventModel.countDocuments({
        status: { $in: ['new', 'investigating'] },
        severity: { $in: ['high', 'critical'] },
      }).exec(),
      AuthAuditLogModel.countDocuments({
        eventType: { $in: ['login_failed', 'login_locked'] },
        createdAt: { $gte: since24h },
      }).exec(),
      AuthAuditLogModel.countDocuments({
        eventType: 'rate_limit_exceeded',
        createdAt: { $gte: since24h },
      }).exec(),
      AuthAuditLogModel.countDocuments({
        eventType: {
          $in: [
            'session_revoked',
            'other_sessions_revoked',
            'admin_session_revoked',
            'token_reuse_detected',
          ],
        },
        createdAt: { $gte: since24h },
      }).exec(),
      RefreshSessionModel.countDocuments({ revokedAt: null, expiresAt: { $gt: now } }).exec(),
      AuthAuditLogModel.countDocuments({
        actorType: 'admin',
        createdAt: { $gte: since24h },
      }).exec(),
      SecurityEventModel.find({}).sort({ detectedAt: -1 }).limit(8).exec(),
    ]);

    return {
      openEventsCount,
      investigatingEventsCount,
      criticalOrHighOpenCount,
      failedLoginsLast24h,
      rateLimitIncidentsLast24h,
      sessionRevocationsLast24h,
      activeSessionsCount,
      adminActionsLast24h,
      recentEvents: recentEventDocs.map(mapSecurityEventToDto),
    };
  }

  public async getTrends(days = 7): Promise<readonly SecurityTrendPointDto[]> {
    const safeDays = Math.max(1, Math.min(30, days));
    const start = new Date(Date.now() - (safeDays - 1) * 86400_000);
    start.setUTCHours(0, 0, 0, 0);

    const [auditBuckets, secBuckets] = await Promise.all([
      AuthAuditLogModel.aggregate<{
        _id: string;
        failedLogins: number;
        blockedRequests: number;
        adminActions: number;
      }>([
        { $match: { createdAt: { $gte: start } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'UTC' } },
            failedLogins: {
              $sum: {
                $cond: [{ $in: ['$eventType', ['login_failed', 'login_locked']] }, 1, 0],
              },
            },
            blockedRequests: { $sum: { $cond: [{ $eq: ['$outcome', 'blocked'] }, 1, 0] } },
            adminActions: { $sum: { $cond: [{ $eq: ['$actorType', 'admin'] }, 1, 0] } },
          },
        },
      ]).exec(),
      SecurityEventModel.aggregate<{ _id: string; count: number }>([
        { $match: { detectedAt: { $gte: start } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$detectedAt', timezone: 'UTC' } },
            count: { $sum: 1 },
          },
        },
      ]).exec(),
    ]);

    const auditMap = new Map(auditBuckets.map((b) => [b._id, b]));
    const secMap = new Map(secBuckets.map((b) => [b._id, b.count]));

    const series: SecurityTrendPointDto[] = [];
    for (let i = 0; i < safeDays; i++) {
      const day = new Date(start.getTime() + i * 86400_000).toISOString().slice(0, 10);
      const a = auditMap.get(day);
      series.push({
        date: day,
        failedLogins: a?.failedLogins ?? 0,
        blockedRequests: a?.blockedRequests ?? 0,
        adminActions: a?.adminActions ?? 0,
        securityEvents: secMap.get(day) ?? 0,
      });
    }
    return series;
  }

  public async listEvents(query: {
    readonly status?: string;
    readonly severity?: string;
    readonly eventType?: string;
    readonly search?: string;
    readonly page: number;
    readonly limit: number;
  }): Promise<{
    readonly items: readonly SecurityEventDto[];
    readonly pagination: PaginationMeta;
  }> {
    const filter: Record<string, unknown> = {};
    if (query.status && query.status !== 'all') filter['status'] = query.status;
    if (query.severity && query.severity !== 'all') filter['severity'] = query.severity;
    if (query.eventType && query.eventType !== 'all') filter['eventType'] = query.eventType;
    if (query.search) {
      const rx = new RegExp(query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter['$or'] = [
        { description: rx },
        { relatedResource: rx },
        { ipAddress: rx },
        { detectionRule: rx },
      ];
    }

    const skip = (query.page - 1) * query.limit;
    const [docs, totalItems] = await Promise.all([
      SecurityEventModel.find(filter).sort({ detectedAt: -1 }).skip(skip).limit(query.limit).exec(),
      SecurityEventModel.countDocuments(filter).exec(),
    ]);

    return {
      items: docs.map(mapSecurityEventToDto),
      pagination: buildPaginationMeta(query.page, query.limit, totalItems),
    };
  }

  public async getEventById(eventId: string): Promise<SecurityEventDto> {
    if (!mongoose.isValidObjectId(eventId)) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid security event identifier');
    }
    const doc = await SecurityEventModel.findById(eventId).exec();
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Security event not found');
    }
    return mapSecurityEventToDto(doc);
  }

  public async updateEventStatus(
    eventId: string,
    input: {
      readonly status: SecurityEventStatus;
      readonly assignedToUserId?: string | null;
      readonly resolutionSummary?: string;
    },
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<SecurityEventDto> {
    if (!mongoose.isValidObjectId(eventId)) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid security event identifier');
    }
    const doc = await SecurityEventModel.findById(eventId).exec();
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Security event not found');
    }

    const prevStatus = doc.status;
    doc.status = input.status;
    if (input.assignedToUserId !== undefined) {
      doc.assignedTo =
        input.assignedToUserId && mongoose.isValidObjectId(input.assignedToUserId)
          ? new mongoose.Types.ObjectId(input.assignedToUserId)
          : null;
    }
    if (input.status === 'resolved' || input.status === 'dismissed') {
      doc.resolvedAt = new Date();
      doc.resolvedBy = new mongoose.Types.ObjectId(actor.id);
      if (input.resolutionSummary) {
        doc.resolutionSummary = input.resolutionSummary.trim().slice(0, 600);
      }
    }

    await doc.save();

    await auditLogService.appendAuditRecord({
      eventType: 'security_event_updated',
      actorType: 'admin',
      actorUserId: actor.id,
      action: `security_event:${prevStatus}->${input.status}`,
      targetResource: `security_event:${doc._id.toString()}`,
      previousStateSummary: { status: prevStatus },
      newStateSummary: {
        status: doc.status,
        resolutionSummary: doc.resolutionSummary,
      },
      ipAddress: req.ip ?? 'Unknown',
      outcome: 'success',
    });

    return mapSecurityEventToDto(doc);
  }

  public async addInvestigationNote(
    eventId: string,
    noteText: string,
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<SecurityEventDto> {
    if (!mongoose.isValidObjectId(eventId)) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid security event identifier');
    }
    const trimmed = noteText.trim();
    if (trimmed.length < 3) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        'Investigation note must be at least 3 characters',
      );
    }

    const [doc, actorDoc] = await Promise.all([
      SecurityEventModel.findById(eventId).exec(),
      UserModel.findById(actor.id).select('firstName lastName email').lean().exec(),
    ]);

    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Security event not found');
    }

    const authorName = actorDoc
      ? `${actorDoc.firstName} ${actorDoc.lastName}`.trim() || 'Admin'
      : 'Admin';

    doc.investigationNotes.push({
      _id: new mongoose.Types.ObjectId(),
      author: new mongoose.Types.ObjectId(actor.id),
      authorName,
      note: trimmed.slice(0, 1200),
      createdAt: new Date(),
    });
    if (doc.status === 'new') {
      doc.status = 'investigating';
    }
    await doc.save();

    await auditLogService.appendAuditRecord({
      eventType: 'security_event_note_added',
      actorType: 'admin',
      actorUserId: actor.id,
      action: 'add_investigation_note',
      targetResource: `security_event:${doc._id.toString()}`,
      ipAddress: req.ip ?? 'Unknown',
      outcome: 'success',
    });

    return mapSecurityEventToDto(doc);
  }

  public async listSessions(query: {
    readonly activeOnly?: boolean;
    readonly userId?: string;
    readonly page: number;
    readonly limit: number;
  }): Promise<{
    readonly items: readonly AdminSecuritySessionDto[];
    readonly pagination: PaginationMeta;
  }> {
    const filter: Record<string, unknown> = {};
    if (query.activeOnly) {
      filter['revokedAt'] = null;
      filter['expiresAt'] = { $gt: new Date() };
    }
    if (query.userId && mongoose.isValidObjectId(query.userId)) {
      filter['customerId'] = new mongoose.Types.ObjectId(query.userId);
    }

    const skip = (query.page - 1) * query.limit;
    const [docs, totalItems] = await Promise.all([
      RefreshSessionModel.find(filter)
        .select('-refreshTokenHash')
        .populate('customerId', 'firstName lastName email')
        .sort({ lastUsedAt: -1 })
        .skip(skip)
        .limit(query.limit)
        .lean()
        .exec(),
      RefreshSessionModel.countDocuments(filter).exec(),
    ]);

    const nowMs = Date.now();
    const items: AdminSecuritySessionDto[] = docs.map((s) => {
      const pop = s.customerId as unknown as {
        _id?: mongoose.Types.ObjectId;
        firstName?: string;
        lastName?: string;
        email?: string;
      } | null;
      const uid = pop && pop._id ? pop._id.toString() : String(s.customerId);
      const userName = pop?.firstName ? `${pop.firstName} ${pop.lastName ?? ''}`.trim() : null;
      return {
        id: s._id.toString(),
        userId: uid,
        userEmail: pop?.email ?? null,
        userName,
        tokenFamilyId: s.tokenFamilyId,
        deviceLabel: s.deviceInfo?.deviceLabel || 'Web Browser',
        userAgent: s.deviceInfo?.userAgent || 'Unknown',
        ipAddress: s.deviceInfo?.ipAddress || 'Unknown',
        rememberMe: Boolean(s.rememberMe),
        isActive: s.revokedAt === null && s.expiresAt.getTime() > nowMs,
        revokedAt: s.revokedAt ? s.revokedAt.toISOString() : null,
        revocationReason: s.revocationReason ?? null,
        lastUsedAt: s.lastUsedAt.toISOString(),
        expiresAt: s.expiresAt.toISOString(),
        createdAt: s.createdAt.toISOString(),
      };
    });

    return {
      items,
      pagination: buildPaginationMeta(query.page, query.limit, totalItems),
    };
  }

  public async revokeSessionAsAdmin(
    sessionId: string,
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<{ readonly revoked: boolean }> {
    if (!mongoose.isValidObjectId(sessionId)) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid session identifier');
    }
    const existing = await RefreshSessionModel.findById(sessionId).exec();
    if (!existing) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Session record not found');
    }
    if (existing.revokedAt === null) {
      await sessionRepository.revokeSessionById(existing._id, 'admin_revoked');
      const targetUser = await UserModel.findById(existing.customerId)
        .select('roles')
        .lean()
        .exec();
      if (targetUser && extractUserRoles(targetUser).length > 0) {
        await auditLogService.appendAuditRecord({
          eventType: 'admin_session_revoked',
          actorType: 'admin',
          actorUserId: actor.id,
          customerId: existing.customerId,
          action: 'admin_revoke_session',
          targetResource: `session:${sessionId}`,
          ipAddress: req.ip ?? 'Unknown',
          outcome: 'success',
          reason: `Admin revoked session for user ${existing.customerId.toString()}`,
        });
      }
    }
    return { revoked: true };
  }

  private async recordOrEscalateEvent(input: {
    readonly eventType: SecurityEventType;
    readonly severity: SecurityEventSeverity;
    readonly actorUserId?: string | null;
    readonly actorType: ISecurityEventDocument['actorType'];
    readonly relatedResource: string;
    readonly ipAddress: string;
    readonly description: string;
    readonly detectionRule: string;
    readonly thresholdValue: number;
    readonly observedCount: number;
    readonly correlationId?: string;
  }): Promise<void> {
    const recentWindow = new Date(Date.now() - envConfig.securitySuspiciousWindowMs);
    const existing = await SecurityEventModel.findOne({
      eventType: input.eventType,
      ipAddress: input.ipAddress,
      status: { $in: ['new', 'investigating'] },
      detectedAt: { $gte: recentWindow },
    }).exec();

    if (existing) {
      existing.observedCount = Math.max(existing.observedCount + 1, input.observedCount);
      existing.severity = input.severity;
      existing.description = input.description.slice(0, 600);
      existing.detectedAt = new Date();
      await existing.save();
      return;
    }

    const created = await SecurityEventModel.create({
      eventType: input.eventType,
      severity: input.severity,
      actorUser:
        input.actorUserId && mongoose.isValidObjectId(input.actorUserId)
          ? new mongoose.Types.ObjectId(input.actorUserId)
          : null,
      actorType: input.actorType,
      relatedResource: input.relatedResource.slice(0, 180),
      ipAddress: input.ipAddress.slice(0, 64),
      description: input.description.slice(0, 600),
      detectionRule: input.detectionRule.slice(0, 120),
      thresholdValue: input.thresholdValue,
      observedCount: input.observedCount,
      status: 'new',
      correlationId: (input.correlationId ?? '').slice(0, 64),
      detectedAt: new Date(),
    });

    await auditLogService.appendAuditRecord({
      eventType: 'security_event_detected',
      actorType: 'system',
      actorUserId: input.actorUserId ?? null,
      action: input.detectionRule,
      targetResource: `security_event:${created._id.toString()}`,
      ipAddress: input.ipAddress,
      outcome: 'blocked',
      reason: input.description,
    });

    if (input.severity === 'high' || input.severity === 'critical') {
      void notificationDispatcherService.publishAdminAlertSafely({
        eventKey: 'user.security_alert',
        requiredPermission: 'security:events:read',
        aggregateType: 'system',
        aggregateId: created._id.toString(),
        idempotencyKey: `security.event:${created._id.toString()}`,
        vars: { alertReason: input.description },
        title: `Security alert: ${input.eventType.replaceAll('_', ' ')}`,
        message: input.description,
        actionUrl: '/admin/security/events',
      });
    }
  }
}

export const securityDetectionService = new SecurityDetectionService();
