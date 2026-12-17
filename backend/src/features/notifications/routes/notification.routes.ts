import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { requirePermission } from '../../../authorization/middlewares/authorize-permission.middleware';
import { requireAuth, requireEmailVerified } from '../../../middlewares/auth.middleware';
import {
  requireJsonPayload,
  verifyCsrf,
  verifyOriginHeader,
} from '../../../middlewares/security.middleware';
import { asyncHandler } from '../../../utils/async-handler.util';
import { notificationController } from '../controllers/notification.controller';

export function createNotificationRouter(): Router {
  const router = Router();
  const publicLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
  });

  // Signed one-click & confirmation promotional unsubscribe endpoint (no session required)
  router.get('/unsubscribe', publicLimiter, asyncHandler(notificationController.handleUnsubscribe));
  router.post(
    '/unsubscribe',
    publicLimiter,
    verifyOriginHeader,
    requireJsonPayload,
    asyncHandler(notificationController.handleUnsubscribe),
  );

  // Authenticated customer/staff notification inbox & SSE stream
  router.use(verifyOriginHeader);
  router.use(asyncHandler(requireAuth));
  router.use(requireEmailVerified);

  router.get(
    '/',
    requirePermission('profile:read:own'),
    asyncHandler(notificationController.listMyNotifications),
  );
  router.get(
    '/unread-count',
    requirePermission('profile:read:own'),
    asyncHandler(notificationController.getUnreadCount),
  );
  router.get(
    '/stream',
    requirePermission('profile:read:own'),
    notificationController.streamRealtime,
  );
  router.post(
    '/read-all',
    verifyCsrf,
    requirePermission('profile:read:own'),
    asyncHandler(notificationController.markAllNotificationsRead),
  );
  router.patch(
    '/read-all',
    verifyCsrf,
    requirePermission('profile:read:own'),
    asyncHandler(notificationController.markAllNotificationsRead),
  );
  router.get(
    '/:notificationId',
    requirePermission('profile:read:own'),
    asyncHandler(notificationController.getNotificationById),
  );
  router.post(
    '/:notificationId/read',
    verifyCsrf,
    requirePermission('profile:read:own'),
    asyncHandler(notificationController.markNotificationRead),
  );
  router.patch(
    '/:notificationId/read',
    verifyCsrf,
    requirePermission('profile:read:own'),
    asyncHandler(notificationController.markNotificationRead),
  );
  router.delete(
    '/:notificationId',
    verifyCsrf,
    requirePermission('profile:read:own'),
    asyncHandler(notificationController.dismissNotification),
  );

  return router;
}
