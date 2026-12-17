import type { NextFunction, Request, Response } from 'express';
import { HTTP_STATUS } from '../../constants/http-status.constants';
import { ApiError } from '../../utils/api-error.util';
import { authorizationService } from '../services/authorization.service';
import type { AuthorizedSubject, PolicyDecision } from '../types/authorization.types';
import { buildAuthorizedSubject, recordSecurityAuditEvent } from '../utils/authorization.utils';

export function requireOwnership(
  resolveTargetOwnerId: (req: Request) => string = (req) => {
    const raw = req.params['userId'];
    return typeof raw === 'string' ? raw : '';
  },
) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const subject = buildAuthorizedSubject(req);
    if (!subject) {
      next(new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required'));
      return;
    }

    const targetOwnerId = resolveTargetOwnerId(req);
    const decision = authorizationService.requireOwnership(subject, targetOwnerId);
    if (!decision.allowed) {
      void recordSecurityAuditEvent(req, {
        eventType: 'permission_denied',
        actorUserId: subject.id,
        action: 'requireOwnership',
        targetResource: req.originalUrl,
        outcome: 'blocked',
        reason: decision.reason,
      });
      next(new ApiError(HTTP_STATUS.FORBIDDEN, 'Access denied: resource ownership mismatch'));
      return;
    }

    next();
  };
}

export function requireResourceAccess(
  evaluator: (req: Request, subject: AuthorizedSubject) => PolicyDecision | Promise<PolicyDecision>,
) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const subject = buildAuthorizedSubject(req);
    if (!subject) {
      next(new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required'));
      return;
    }

    try {
      const decision = await evaluator(req, subject);
      if (!decision.allowed) {
        void recordSecurityAuditEvent(req, {
          eventType: 'permission_denied',
          actorUserId: subject.id,
          action: 'requireResourceAccess',
          targetResource: req.originalUrl,
          outcome: 'blocked',
          reason: decision.reason,
        });
        next(new ApiError(HTTP_STATUS.FORBIDDEN, 'Access denied for the requested resource'));
        return;
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}
