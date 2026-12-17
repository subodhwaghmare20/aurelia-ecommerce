import type { Response } from 'express';
import { recordSecurityAuditEvent } from '../../../authorization/utils/authorization.utils';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import type { AuthenticatedRequest } from '../../../middlewares/auth.middleware';
import { ApiError } from '../../../utils/api-error.util';
import { sendSuccessResponse } from '../../../utils/api-response.util';
import { adminNotificationService } from '../services/admin-notification.service';

function readParam(params: Record<string, string | string[] | undefined>, key: string): string {
  const val = params[key];
  return (Array.isArray(val) ? val[0] : val) ?? '';
}

export class AdminNotificationController {
  public getStats = async (_req: AuthenticatedRequest, res: Response): Promise<void> => {
    const stats = await adminNotificationService.getStats();
    sendSuccessResponse(res, stats, 'Notification delivery stats fetched successfully');
  };

  public listDeliveries = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const pageRaw =
      typeof req.query['page'] === 'string' ? Number.parseInt(req.query['page'], 10) : 1;
    const limitRaw =
      typeof req.query['limit'] === 'string' ? Number.parseInt(req.query['limit'], 10) : 20;
    const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? pageRaw : 1;
    const limit = Number.isFinite(limitRaw) && limitRaw >= 1 && limitRaw <= 100 ? limitRaw : 20;

    const data = await adminNotificationService.listDeliveries({
      status: typeof req.query['status'] === 'string' ? req.query['status'].trim() : undefined,
      channel: typeof req.query['channel'] === 'string' ? req.query['channel'].trim() : undefined,
      category:
        typeof req.query['category'] === 'string' ? req.query['category'].trim() : undefined,
      search: typeof req.query['search'] === 'string' ? req.query['search'].trim() : undefined,
      page,
      limit,
    });
    sendSuccessResponse(res, data, 'Notification deliveries listed successfully');
  };

  public getDeliveryById = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const deliveryId = readParam(req.params, 'deliveryId');
    const delivery = await adminNotificationService.getDeliveryById(deliveryId);
    sendSuccessResponse(res, { delivery }, 'Notification delivery fetched successfully');
  };

  public retryDelivery = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const actorId = req.auth?.user.id;
    if (!actorId) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    }
    const deliveryId = readParam(req.params, 'deliveryId');
    const delivery = await adminNotificationService.retryDelivery(deliveryId);

    await recordSecurityAuditEvent(req, {
      eventType: 'notification_delivery_retried',
      actorUserId: actorId,
      action: 'Retry failed notification email delivery',
      targetResource: deliveryId,
      outcome: 'success',
    });

    sendSuccessResponse(res, { delivery }, 'Notification delivery retried');
  };

  public cancelDelivery = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const actorId = req.auth?.user.id;
    if (!actorId) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    }
    const deliveryId = readParam(req.params, 'deliveryId');
    const reason =
      req.body && typeof (req.body as { reason?: unknown }).reason === 'string'
        ? (req.body as { reason: string }).reason
        : undefined;
    const delivery = await adminNotificationService.cancelDelivery(deliveryId, reason);

    await recordSecurityAuditEvent(req, {
      eventType: 'notification_delivery_cancelled',
      actorUserId: actorId,
      action: 'Cancel notification delivery',
      targetResource: deliveryId,
      outcome: 'success',
    });

    sendSuccessResponse(res, { delivery }, 'Notification delivery cancelled');
  };

  public listTemplates = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const templates = await adminNotificationService.listTemplates({
      category:
        typeof req.query['category'] === 'string' ? req.query['category'].trim() : undefined,
      search: typeof req.query['search'] === 'string' ? req.query['search'].trim() : undefined,
    });
    sendSuccessResponse(res, { templates }, 'Notification templates listed successfully');
  };

  public updateTemplate = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const actorId = req.auth?.user.id;
    if (!actorId) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    }
    const templateId = readParam(req.params, 'templateId');
    const body = (req.body ?? {}) as {
      isEnabled?: unknown;
      channels?: { inApp?: unknown; email?: unknown };
      subjectTemplate?: unknown;
      titleTemplate?: unknown;
      description?: unknown;
    };

    const template = await adminNotificationService.updateTemplate(
      templateId,
      {
        isEnabled: typeof body.isEnabled === 'boolean' ? body.isEnabled : undefined,
        channels:
          body.channels && typeof body.channels === 'object'
            ? {
                inApp: typeof body.channels.inApp === 'boolean' ? body.channels.inApp : undefined,
                email: typeof body.channels.email === 'boolean' ? body.channels.email : undefined,
              }
            : undefined,
        subjectTemplate:
          typeof body.subjectTemplate === 'string' ? body.subjectTemplate : undefined,
        titleTemplate: typeof body.titleTemplate === 'string' ? body.titleTemplate : undefined,
        description: typeof body.description === 'string' ? body.description : undefined,
      },
      actorId,
    );

    await recordSecurityAuditEvent(req, {
      eventType: 'notification_template_updated',
      actorUserId: actorId,
      action: 'Update notification template configuration',
      targetResource: template.templateKey,
      outcome: 'success',
    });

    sendSuccessResponse(res, { template }, 'Notification template updated successfully');
  };
}

export const adminNotificationController = new AdminNotificationController();
