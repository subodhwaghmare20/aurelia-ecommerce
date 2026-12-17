import type { Request, Response } from 'express';
import { buildAuthorizedSubject } from '../../../authorization/utils/authorization.utils';
import { envConfig } from '../../../config/env.config';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import type { AuthenticatedRequest } from '../../../middlewares/auth.middleware';
import { ApiError } from '../../../utils/api-error.util';
import { sendSuccessResponse } from '../../../utils/api-response.util';
import type { SecurityEventStatus } from '../models/security-event.model';
import { auditLogService } from '../services/audit-log.service';
import { privacyService } from '../services/privacy.service';
import { securityDetectionService } from '../services/security-detection.service';

const ALLOWED_EVENT_STATUSES = new Set<SecurityEventStatus>([
  'new',
  'investigating',
  'resolved',
  'dismissed',
]);

function readParam(params: Record<string, string | string[] | undefined>, key: string): string {
  const raw = params[key];
  return (Array.isArray(raw) ? raw[0] : raw) ?? '';
}

export class SecurityController {
  public listAuditLogs = async (req: Request, res: Response): Promise<void> => {
    const pageRaw =
      typeof req.query['page'] === 'string' ? Number.parseInt(req.query['page'], 10) : 1;
    const limitRaw =
      typeof req.query['limit'] === 'string' ? Number.parseInt(req.query['limit'], 10) : 25;
    const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? pageRaw : 1;
    const limit = Number.isFinite(limitRaw) && limitRaw >= 1 && limitRaw <= 100 ? limitRaw : 25;

    const result = await auditLogService.queryAuditLogs({
      search: typeof req.query['search'] === 'string' ? req.query['search'].trim() : undefined,
      eventType:
        typeof req.query['eventType'] === 'string' ? req.query['eventType'].trim() : undefined,
      actorType:
        typeof req.query['actorType'] === 'string' ? req.query['actorType'].trim() : undefined,
      actorUserId:
        typeof req.query['actorUserId'] === 'string' ? req.query['actorUserId'].trim() : undefined,
      resourceType:
        typeof req.query['resourceType'] === 'string'
          ? req.query['resourceType'].trim()
          : undefined,
      outcome: typeof req.query['outcome'] === 'string' ? req.query['outcome'].trim() : undefined,
      dateFrom:
        typeof req.query['dateFrom'] === 'string' ? req.query['dateFrom'].trim() : undefined,
      dateTo: typeof req.query['dateTo'] === 'string' ? req.query['dateTo'].trim() : undefined,
      page,
      limit,
    });

    // Preserve `logs` array alongside paginated `items` & `pagination` for Module 07 compatibility
    sendSuccessResponse(
      res,
      {
        logs: result.items,
        items: result.items,
        pagination: result.pagination,
      },
      'Security audit logs fetched successfully',
    );
  };

  public getAuditLogById = async (req: Request, res: Response): Promise<void> => {
    const id = readParam(req.params, 'id');
    const log = await auditLogService.getAuditLogById(id);
    sendSuccessResponse(res, { log }, 'Audit log record fetched successfully');
  };

  public verifyAuditIntegrity = async (req: Request, res: Response): Promise<void> => {
    const limitRaw =
      typeof req.query['limit'] === 'string' ? Number.parseInt(req.query['limit'], 10) : 500;
    const limit = Number.isFinite(limitRaw) && limitRaw >= 1 && limitRaw <= 2000 ? limitRaw : 500;
    const report = await auditLogService.verifyChainIntegrity(limit);
    sendSuccessResponse(res, report, 'Audit log chain integrity verification completed');
  };

  public getOverview = async (_req: Request, res: Response): Promise<void> => {
    const overview = await securityDetectionService.getOverview();
    sendSuccessResponse(res, overview, 'Security overview fetched successfully');
  };

  public getTrends = async (req: Request, res: Response): Promise<void> => {
    const daysRaw =
      typeof req.query['days'] === 'string' ? Number.parseInt(req.query['days'], 10) : 7;
    const days = Number.isFinite(daysRaw) && daysRaw >= 1 && daysRaw <= 30 ? daysRaw : 7;
    const series = await securityDetectionService.getTrends(days);
    sendSuccessResponse(res, { series }, 'Security trends fetched successfully');
  };

  public listSecurityEvents = async (req: Request, res: Response): Promise<void> => {
    const pageRaw =
      typeof req.query['page'] === 'string' ? Number.parseInt(req.query['page'], 10) : 1;
    const limitRaw =
      typeof req.query['limit'] === 'string' ? Number.parseInt(req.query['limit'], 10) : 20;
    const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? pageRaw : 1;
    const limit = Number.isFinite(limitRaw) && limitRaw >= 1 && limitRaw <= 100 ? limitRaw : 20;

    const result = await securityDetectionService.listEvents({
      status: typeof req.query['status'] === 'string' ? req.query['status'].trim() : undefined,
      severity:
        typeof req.query['severity'] === 'string' ? req.query['severity'].trim() : undefined,
      eventType:
        typeof req.query['eventType'] === 'string' ? req.query['eventType'].trim() : undefined,
      search: typeof req.query['search'] === 'string' ? req.query['search'].trim() : undefined,
      page,
      limit,
    });
    sendSuccessResponse(res, result, 'Security events fetched successfully');
  };

  public getSecurityEventById = async (req: Request, res: Response): Promise<void> => {
    const id = readParam(req.params, 'id');
    const event = await securityDetectionService.getEventById(id);
    sendSuccessResponse(res, { event }, 'Security event fetched successfully');
  };

  public updateSecurityEventStatus = async (req: Request, res: Response): Promise<void> => {
    const actor = buildAuthorizedSubject(req);
    if (!actor) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    }
    const id = readParam(req.params, 'id');
    const body = (req.body ?? {}) as {
      status?: unknown;
      assignedToUserId?: unknown;
      resolutionSummary?: unknown;
    };

    if (
      typeof body.status !== 'string' ||
      !ALLOWED_EVENT_STATUSES.has(body.status as SecurityEventStatus)
    ) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid security event status value');
    }

    const event = await securityDetectionService.updateEventStatus(
      id,
      {
        status: body.status as SecurityEventStatus,
        assignedToUserId:
          body.assignedToUserId === null
            ? null
            : typeof body.assignedToUserId === 'string'
              ? body.assignedToUserId
              : undefined,
        resolutionSummary:
          typeof body.resolutionSummary === 'string' ? body.resolutionSummary : undefined,
      },
      actor,
      req,
    );

    sendSuccessResponse(res, { event }, 'Security event updated successfully');
  };

  public addSecurityEventNote = async (req: Request, res: Response): Promise<void> => {
    const actor = buildAuthorizedSubject(req);
    if (!actor) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    }
    const id = readParam(req.params, 'id');
    const body = (req.body ?? {}) as { note?: unknown };
    if (typeof body.note !== 'string') {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Investigation note text is required');
    }
    const event = await securityDetectionService.addInvestigationNote(id, body.note, actor, req);
    sendSuccessResponse(res, { event }, 'Investigation note added successfully');
  };

  public listAdminSessions = async (req: Request, res: Response): Promise<void> => {
    const pageRaw =
      typeof req.query['page'] === 'string' ? Number.parseInt(req.query['page'], 10) : 1;
    const limitRaw =
      typeof req.query['limit'] === 'string' ? Number.parseInt(req.query['limit'], 10) : 20;
    const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? pageRaw : 1;
    const limit = Number.isFinite(limitRaw) && limitRaw >= 1 && limitRaw <= 100 ? limitRaw : 20;
    const activeOnly = req.query['activeOnly'] !== 'false';
    const userId = typeof req.query['userId'] === 'string' ? req.query['userId'].trim() : undefined;

    const result = await securityDetectionService.listSessions({
      activeOnly,
      userId,
      page,
      limit,
    });
    sendSuccessResponse(res, result, 'Active security sessions fetched successfully');
  };

  public revokeAdminSession = async (req: Request, res: Response): Promise<void> => {
    const actor = buildAuthorizedSubject(req);
    if (!actor) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    }
    const id = readParam(req.params, 'id');
    const result = await securityDetectionService.revokeSessionAsAdmin(id, actor, req);
    sendSuccessResponse(res, result, 'Session revoked by security governance');
  };

  public getSecuritySettingsSummary = (_req: Request, res: Response): void => {
    sendSuccessResponse(
      res,
      {
        environment: envConfig.nodeEnv,
        jwtAccessExpiry: envConfig.jwtAccessExpiry,
        jwtRefreshExpiry: envConfig.jwtRefreshExpiry,
        cookieSecure: envConfig.cookieSecure,
        cookieSameSite: envConfig.cookieSameSite,
        auditRetentionDays: envConfig.auditRetentionDays,
        suspiciousFailedLoginsThreshold: envConfig.securitySuspiciousFailedLoginsThreshold,
        suspiciousWindowMs: envConfig.securitySuspiciousWindowMs,
        rateLimitSpikeThreshold: envConfig.securityRateLimitSpikeThreshold,
        allowedCorsOriginsCount: envConfig.frontendUrls.length,
        paymentEnvironment: envConfig.paymentEnvironment,
        emailProvider: envConfig.emailProvider,
        controlsDisclaimer:
          'Security configuration is environment-driven and read-only from the admin panel to prevent runtime privilege abuse.',
      },
      'Security posture summary fetched successfully',
    );
  };

  public exportMyPrivacyData = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const userId = req.auth?.user.id ?? '';
    const exportPayload = await privacyService.exportCustomerData(userId, req);
    sendSuccessResponse(res, exportPayload, 'Personal data export generated successfully');
  };

  public anonymizeMyAccount = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const userId = req.auth?.user.id ?? '';
    const body = (req.body ?? {}) as { currentPassword?: unknown; reason?: unknown };
    if (typeof body.currentPassword !== 'string' || body.currentPassword.length === 0) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        'Current password is required to confirm account anonymization',
      );
    }
    const reason = typeof body.reason === 'string' ? body.reason : '';
    const result = await privacyService.anonymizeAndDeactivateAccount(
      userId,
      body.currentPassword,
      reason,
      req,
    );
    sendSuccessResponse(res, result, 'Account anonymized and deactivated cleanly');
  };
}

export const securityController = new SecurityController();
