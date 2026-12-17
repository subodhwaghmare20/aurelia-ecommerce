import crypto from 'node:crypto';
import type { Request } from 'express';
import type { AuthenticatedRequest } from '../../middlewares/auth.middleware';
import { extractRequestMeta } from '../../modules/auth/utils/cookie.util';
import { auditLogService } from '../../features/security/services/audit-log.service';
import { type AuthAuditEventType } from '../../modules/users/models/auth-audit-log.model';
import type { AuthorizedSubject } from '../types/authorization.types';

export function getRequestCorrelationId(req: Request): string {
  const existing = req.headers['x-request-id'];
  if (typeof existing === 'string' && existing.trim().length > 0 && existing.trim().length <= 64) {
    return existing.trim();
  }
  return crypto.randomUUID();
}

export function buildAuthorizedSubject(req: Request): AuthorizedSubject | null {
  const authReq = req as AuthenticatedRequest;
  if (!authReq.auth) {
    return null;
  }
  return {
    id: authReq.auth.user.id,
    roles: authReq.auth.roles,
    permissions: authReq.auth.permissions,
    emailVerified: authReq.auth.emailVerified,
    accountStatus: authReq.auth.user.accountStatus,
  };
}

export async function recordSecurityAuditEvent(
  req: Request | null,
  input: {
    readonly eventType: AuthAuditEventType;
    readonly actorUserId?: string | null;
    readonly action: string;
    readonly targetResource: string;
    readonly outcome: 'success' | 'failure' | 'blocked';
    readonly reason?: string;
    readonly correlationId?: string;
  },
): Promise<void> {
  try {
    const meta = req
      ? extractRequestMeta(req)
      : { ipAddress: 'CLI', userAgent: 'CLI-Bootstrap', deviceLabel: 'CLI' };

    await auditLogService.appendAuditRecord({
      eventType: input.eventType,
      actorUserId: input.actorUserId ?? null,
      customerId: input.actorUserId ?? null,
      action: input.action,
      targetResource: input.targetResource,
      correlationId:
        input.correlationId ?? (req ? getRequestCorrelationId(req) : crypto.randomUUID()),
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      outcome: input.outcome,
      reason: input.reason ?? '',
    });
  } catch {
    // Non-blocking audit hook failure already handled cleanly in auditLogService
  }
}
