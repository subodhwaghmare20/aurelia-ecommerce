import { Router } from 'express';
import { requirePermission } from '../../../authorization/middlewares/authorize-permission.middleware';
import { verifyCsrf } from '../../../middlewares/security.middleware';
import { asyncHandler } from '../../../utils/async-handler.util';
import { adminNotificationController } from '../controllers/admin-notification.controller';
import { notificationController } from '../controllers/notification.controller';

export function createAdminNotificationRouter(): Router {
  const router = Router();

  // Admin personal operational notifications & stats
  router.get(
    '/notifications',
    requirePermission('notifications:read'),
    asyncHandler(notificationController.listMyNotifications),
  );
  router.get(
    '/notifications/stats',
    requirePermission('notifications:read'),
    asyncHandler(adminNotificationController.getStats),
  );

  // Delivery tracking queue, retry & cancel operations
  router.get(
    '/notification-deliveries',
    requirePermission('notifications:read'),
    asyncHandler(adminNotificationController.listDeliveries),
  );
  router.get(
    '/notification-deliveries/:deliveryId',
    requirePermission('notifications:read'),
    asyncHandler(adminNotificationController.getDeliveryById),
  );
  router.post(
    '/notification-deliveries/:deliveryId/retry',
    verifyCsrf,
    requirePermission('notifications:retry'),
    asyncHandler(adminNotificationController.retryDelivery),
  );
  router.post(
    '/notification-deliveries/:deliveryId/cancel',
    verifyCsrf,
    requirePermission('notifications:manage'),
    asyncHandler(adminNotificationController.cancelDelivery),
  );

  // Notification templates catalog & admin toggles
  router.get(
    '/notification-templates',
    requirePermission('notifications:read'),
    asyncHandler(adminNotificationController.listTemplates),
  );
  router.patch(
    '/notification-templates/:templateId',
    verifyCsrf,
    requirePermission('notification_templates:manage'),
    asyncHandler(adminNotificationController.updateTemplate),
  );

  return router;
}
