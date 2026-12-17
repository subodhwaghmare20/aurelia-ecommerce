import type { NextFunction, Request, Response } from 'express';
import { HTTP_STATUS } from '../../constants/http-status.constants';
import { ApiError } from '../../utils/api-error.util';
import type { UserRole } from '../constants/roles';
import { authorizationService } from '../services/authorization.service';
import { buildAuthorizedSubject, recordSecurityAuditEvent } from '../utils/authorization.utils';

export function requireAnyRole(allowedRoles: readonly UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const subject = buildAuthorizedSubject(req);
    if (!subject) {
      next(new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required'));
      return;
    }

    // Deny by default when no allowed roles are configured
    if (!authorizationService.hasAnyRole(subject, allowedRoles)) {
      void recordSecurityAuditEvent(req, {
        eventType: 'permission_denied',
        actorUserId: subject.id,
        action: `requireAnyRole(${allowedRoles.join(',')})`,
        targetResource: req.originalUrl,
        outcome: 'blocked',
        reason: 'Actor lacks required role',
      });
      next(new ApiError(HTTP_STATUS.FORBIDDEN, 'Access denied: insufficient privileges'));
      return;
    }

    next();
  };
}

export function requireRole(role: UserRole) {
  return requireAnyRole([role]);
}
