import type { NextFunction, Request, Response } from 'express';
import { HTTP_STATUS } from '../../constants/http-status.constants';
import { ApiError } from '../../utils/api-error.util';
import type { Permission } from '../constants/permissions';
import { securityDetectionService } from '../../features/security/services/security-detection.service';
import { authorizationService } from '../services/authorization.service';
import { buildAuthorizedSubject, recordSecurityAuditEvent } from '../utils/authorization.utils';

export function requirePermission(permission: Permission) {
  return requireAllPermissions([permission]);
}

export function requireAllPermissions(requiredPermissions: readonly Permission[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const subject = buildAuthorizedSubject(req);
    if (!subject) {
      next(new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required'));
      return;
    }

    if (!authorizationService.hasAllPermissions(subject, requiredPermissions)) {
      void recordSecurityAuditEvent(req, {
        eventType: 'permission_denied',
        actorUserId: subject.id,
        action: `requireAllPermissions(${requiredPermissions.join(',')})`,
        targetResource: req.originalUrl,
        outcome: 'blocked',
        reason: 'Actor lacks required permissions',
      });
      void securityDetectionService.recordUnauthorizedAccessSignal({
        actorUserId: subject.id,
        ipAddress: req.ip ?? 'Unknown',
        resource: req.originalUrl,
      });
      next(new ApiError(HTTP_STATUS.FORBIDDEN, 'Access denied: insufficient permissions'));
      return;
    }

    next();
  };
}

export function requireAnyPermission(allowedPermissions: readonly Permission[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const subject = buildAuthorizedSubject(req);
    if (!subject) {
      next(new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required'));
      return;
    }

    if (!authorizationService.hasAnyPermission(subject, allowedPermissions)) {
      void recordSecurityAuditEvent(req, {
        eventType: 'permission_denied',
        actorUserId: subject.id,
        action: `requireAnyPermission(${allowedPermissions.join(',')})`,
        targetResource: req.originalUrl,
        outcome: 'blocked',
        reason: 'Actor lacks any permitted permission',
      });
      void securityDetectionService.recordUnauthorizedAccessSignal({
        actorUserId: subject.id,
        ipAddress: req.ip ?? 'Unknown',
        resource: req.originalUrl,
      });
      next(new ApiError(HTTP_STATUS.FORBIDDEN, 'Access denied: insufficient permissions'));
      return;
    }

    next();
  };
}
