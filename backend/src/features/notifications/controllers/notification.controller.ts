import type { Request, Response } from 'express';
import { recordSecurityAuditEvent } from '../../../authorization/utils/authorization.utils';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import type { AuthenticatedRequest } from '../../../middlewares/auth.middleware';
import { UserModel } from '../../../modules/users/models/user.model';
import { ApiError } from '../../../utils/api-error.util';
import { sendSuccessResponse } from '../../../utils/api-response.util';
import { EmailSuppressionModel } from '../models/email-suppression.model';
import { emailWebhookService } from '../services/email-webhook.service';
import { notificationRealtimeService } from '../services/notification-realtime.service';
import { notificationService } from '../services/notification.service';
import { verifySignedUnsubscribeToken } from '../utils/unsubscribe-token.util';

function readParam(params: Record<string, string | string[] | undefined>, key: string): string {
  const val = params[key];
  return (Array.isArray(val) ? val[0] : val) ?? '';
}

export class NotificationController {
  public listMyNotifications = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const userId = req.auth?.user.id;
    if (!userId) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    }
    const pageRaw =
      typeof req.query['page'] === 'string' ? Number.parseInt(req.query['page'], 10) : 1;
    const limitRaw =
      typeof req.query['limit'] === 'string' ? Number.parseInt(req.query['limit'], 10) : 20;
    const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? pageRaw : 1;
    const limit = Number.isFinite(limitRaw) && limitRaw >= 1 && limitRaw <= 50 ? limitRaw : 20;
    const unreadOnly = req.query['unreadOnly'] === 'true';
    const category =
      typeof req.query['category'] === 'string' ? req.query['category'].trim() : undefined;

    const data = await notificationService.listMyNotifications(
      userId,
      page,
      limit,
      unreadOnly,
      category,
    );
    sendSuccessResponse(res, data, 'Notifications retrieved successfully');
  };

  public getUnreadCount = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const userId = req.auth?.user.id;
    if (!userId) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    }
    const unreadCount = await notificationService.getUnreadCount(userId);
    sendSuccessResponse(res, { unreadCount }, 'Unread notification count fetched successfully');
  };

  public getNotificationById = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const userId = req.auth?.user.id;
    if (!userId) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    }
    const notificationId = readParam(req.params, 'notificationId') || readParam(req.params, 'id');
    const notification = await notificationService.getOwnedNotification(userId, notificationId);
    if (!notification) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Notification not found');
    }
    sendSuccessResponse(res, { notification }, 'Notification fetched successfully');
  };

  public markNotificationRead = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const userId = req.auth?.user.id;
    if (!userId) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    }
    const notificationId = readParam(req.params, 'notificationId') || readParam(req.params, 'id');
    const updated = await notificationService.markNotificationRead(userId, notificationId);
    if (!updated) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Notification not found');
    }
    sendSuccessResponse(res, { updated: true }, 'Notification marked as read');
  };

  public markAllNotificationsRead = async (
    req: AuthenticatedRequest,
    res: Response,
  ): Promise<void> => {
    const userId = req.auth?.user.id;
    if (!userId) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    }
    const modifiedCount = await notificationService.markAllNotificationsRead(userId);
    sendSuccessResponse(res, { modifiedCount }, 'All notifications marked as read');
  };

  public dismissNotification = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const userId = req.auth?.user.id;
    if (!userId) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    }
    const notificationId = readParam(req.params, 'notificationId') || readParam(req.params, 'id');
    const dismissed = await notificationService.dismissNotification(userId, notificationId);
    if (!dismissed) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Notification not found');
    }
    sendSuccessResponse(res, { deleted: true }, 'Notification dismissed successfully');
  };

  public streamRealtime = (req: AuthenticatedRequest, res: Response): void => {
    const userId = req.auth?.user.id;
    if (!userId) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    }
    notificationRealtimeService.subscribe(userId, res);
  };

  public handleUnsubscribe = async (req: Request, res: Response): Promise<void> => {
    const queryToken = typeof req.query['token'] === 'string' ? req.query['token'] : '';
    const bodyToken =
      req.body && typeof (req.body as { token?: unknown }).token === 'string'
        ? (req.body as { token: string }).token
        : '';
    const token = (queryToken || bodyToken).trim();

    if (!token) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Unsubscribe token is required');
    }

    const parsed = verifySignedUnsubscribeToken(token);
    if (!parsed) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Unsubscribe link is invalid or has expired');
    }

    const user = await UserModel.findByIdAndUpdate(
      parsed.userId,
      {
        $set: {
          'notificationPreferences.promotionalEmails': false,
          'notificationPreferences.productAnnouncements': false,
          'preferences.notifications.promotions': false,
          'preferences.marketingEmails': false,
        },
      },
      { returnDocument: 'after' },
    )
      .select('_id email')
      .lean()
      .exec();

    if (!user) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Account not found for unsubscribe link');
    }

    await EmailSuppressionModel.findOneAndUpdate(
      { email: user.email.trim().toLowerCase() },
      {
        $setOnInsert: {
          email: user.email.trim().toLowerCase(),
          user: user._id,
          reason: 'unsubscribed',
          provider: 'system',
          details: 'Promotional opt-out via signed unsubscribe token',
          active: false,
          suppressedAt: new Date(),
        },
      },
      { upsert: true },
    ).exec();

    await recordSecurityAuditEvent(req, {
      eventType: 'notification_unsubscribed',
      action: 'Unsubscribe from promotional emails',
      targetResource: 'promotionalEmails',
      outcome: 'success',
    });

    sendSuccessResponse(
      res,
      {
        unsubscribed: true,
        scope: parsed.scope,
      },
      'You have been unsubscribed from promotional emails. Essential security and order notifications remain active.',
    );
  };

  public handleEmailWebhook = async (req: Request, res: Response): Promise<void> => {
    const provider = readParam(req.params, 'provider') || 'dev';
    const rawBody = Buffer.isBuffer(req.body)
      ? req.body.toString('utf8')
      : typeof req.body === 'string'
        ? req.body
        : JSON.stringify(req.body ?? {});

    const result = await emailWebhookService.processWebhook(provider, rawBody, req.headers, req);
    sendSuccessResponse(res, result, 'Email provider webhook processed');
  };
}

export const notificationController = new NotificationController();
