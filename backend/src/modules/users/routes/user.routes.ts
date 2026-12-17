import { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { requirePermission } from '../../../authorization/middlewares/authorize-permission.middleware';
import { requireOwnership } from '../../../authorization/middlewares/authorize-resource.middleware';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import {
  requireAuth,
  requireEmailVerified,
  type AuthenticatedRequest,
} from '../../../middlewares/auth.middleware';
import {
  requireJsonPayload,
  verifyCsrf,
  verifyOriginHeader,
} from '../../../middlewares/security.middleware';
import { PROFILE_IMAGE_MAX_BYTES } from '../../../storage/image-upload.util';
import { createAddressRouter } from '../../../features/addresses/routes/address.routes';
import { orderController } from '../../../features/orders/controllers/order.controller';
import { createOrderMutationLimiter } from '../../../features/orders/routes/order.routes';
import { paymentController } from '../../../features/payments/controllers/payment.controller';
import { promotionController } from '../../../features/promotions/controllers/promotion.controller';
import { refundController } from '../../../features/refunds/controllers/refund.controller';
import { returnController } from '../../../features/returns/controllers/return.controller';
import { notificationController } from '../../../features/notifications/controllers/notification.controller';
import { securityController } from '../../../features/security/controllers/security.controller';
import { reviewController } from '../../../features/reviews/controllers/review.controller';
import { createRecentlyViewedRouter } from '../../../features/recently-viewed/routes/recently-viewed.routes';
import { createWishlistRouter } from '../../../features/wishlist/routes/wishlist.routes';
import { ApiError } from '../../../utils/api-error.util';
import { asyncHandler } from '../../../utils/async-handler.util';
import { UserController } from '../controllers/user.controller';

const avatarUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: PROFILE_IMAGE_MAX_BYTES,
    files: 1,
  },
}).single('image');

function handleAvatarUpload(req: Request, res: Response, next: NextFunction): void {
  avatarUpload(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        next(
          new ApiError(
            HTTP_STATUS.BAD_REQUEST,
            `Profile image exceeds the maximum size limit of ${PROFILE_IMAGE_MAX_BYTES / (1024 * 1024)} MB`,
          ),
        );
        return;
      }
      next(new ApiError(HTTP_STATUS.BAD_REQUEST, `Upload error: ${err.message}`));
      return;
    }
    next(err);
  });
}

export function createUserRouter(): Router {
  const router = Router();
  const controller = new UserController();

  const resolveSelfId = (req: Request): string => (req as AuthenticatedRequest).auth?.user.id ?? '';

  router.use(verifyOriginHeader);
  router.use(requireJsonPayload);
  router.use(requireAuth);

  router.get(
    '/me',
    requirePermission('profile:read:own'),
    requireOwnership(resolveSelfId),
    asyncHandler(controller.getMe),
  );
  router.patch(
    '/me',
    verifyCsrf,
    requireEmailVerified,
    requirePermission('profile:update:own'),
    requireOwnership(resolveSelfId),
    asyncHandler(controller.updateMe),
  );

  router.post(
    '/me/profile-image',
    verifyCsrf,
    requireEmailVerified,
    requirePermission('profile:update:own'),
    requireOwnership(resolveSelfId),
    handleAvatarUpload,
    asyncHandler(controller.uploadProfileImage),
  );
  router.delete(
    '/me/profile-image',
    verifyCsrf,
    requireEmailVerified,
    requirePermission('profile:update:own'),
    requireOwnership(resolveSelfId),
    asyncHandler(controller.deleteProfileImage),
  );

  router.get(
    '/me/preferences',
    requirePermission('profile:read:own'),
    requireOwnership(resolveSelfId),
    asyncHandler(controller.getPreferences),
  );
  router.patch(
    '/me/preferences',
    verifyCsrf,
    requireEmailVerified,
    requirePermission('profile:update:own'),
    requireOwnership(resolveSelfId),
    asyncHandler(controller.updatePreferences),
  );

  router.get(
    '/me/notifications/preferences',
    requirePermission('profile:read:own'),
    requireOwnership(resolveSelfId),
    asyncHandler(controller.getNotificationPreferences),
  );
  router.patch(
    '/me/notifications/preferences',
    verifyCsrf,
    requireEmailVerified,
    requirePermission('profile:update:own'),
    requireOwnership(resolveSelfId),
    asyncHandler(controller.updateNotificationPreferences),
  );
  router.get(
    '/me/notification-preferences',
    requirePermission('profile:read:own'),
    requireOwnership(resolveSelfId),
    asyncHandler(controller.getNotificationPreferences),
  );
  router.patch(
    '/me/notification-preferences',
    verifyCsrf,
    requireEmailVerified,
    requirePermission('profile:update:own'),
    requireOwnership(resolveSelfId),
    asyncHandler(controller.updateNotificationPreferences),
  );
  router.get(
    '/me/email-preferences',
    requirePermission('profile:read:own'),
    requireOwnership(resolveSelfId),
    asyncHandler(controller.getNotificationPreferences),
  );
  router.patch(
    '/me/email-preferences',
    verifyCsrf,
    requireEmailVerified,
    requirePermission('profile:update:own'),
    requireOwnership(resolveSelfId),
    asyncHandler(controller.updateNotificationPreferences),
  );
  router.get(
    '/me/notifications',
    requirePermission('profile:read:own'),
    requireOwnership(resolveSelfId),
    asyncHandler(notificationController.listMyNotifications),
  );
  router.get(
    '/me/notifications/unread-count',
    requirePermission('profile:read:own'),
    requireOwnership(resolveSelfId),
    asyncHandler(notificationController.getUnreadCount),
  );
  router.patch(
    '/me/notifications/read-all',
    verifyCsrf,
    requirePermission('profile:read:own'),
    requireOwnership(resolveSelfId),
    asyncHandler(notificationController.markAllNotificationsRead),
  );
  router.get(
    '/me/notifications/:id',
    requirePermission('profile:read:own'),
    requireOwnership(resolveSelfId),
    asyncHandler(notificationController.getNotificationById),
  );
  router.patch(
    '/me/notifications/:id/read',
    verifyCsrf,
    requirePermission('profile:read:own'),
    requireOwnership(resolveSelfId),
    asyncHandler(notificationController.markNotificationRead),
  );
  router.delete(
    '/me/notifications/:id',
    verifyCsrf,
    requirePermission('profile:read:own'),
    requireOwnership(resolveSelfId),
    asyncHandler(notificationController.dismissNotification),
  );

  router.get(
    '/me/security',
    requirePermission('profile:read:own'),
    requireOwnership(resolveSelfId),
    asyncHandler(controller.getSecurityOverview),
  );
  router.patch(
    '/me/change-password',
    verifyCsrf,
    requireEmailVerified,
    requirePermission('profile:update:own'),
    requireOwnership(resolveSelfId),
    asyncHandler(controller.changePassword),
  );

  router.get(
    '/me/sessions',
    requirePermission('profile:read:own'),
    requireOwnership(resolveSelfId),
    asyncHandler(controller.listSessions),
  );
  router.delete(
    '/me/sessions/:sessionId',
    verifyCsrf,
    requirePermission('profile:update:own'),
    requireOwnership(resolveSelfId),
    asyncHandler(controller.revokeSession),
  );
  router.post(
    '/me/sessions/revoke-others',
    verifyCsrf,
    requirePermission('profile:update:own'),
    requireOwnership(resolveSelfId),
    asyncHandler(controller.revokeOtherSessions),
  );
  router.get(
    '/me/privacy/export',
    requirePermission('privacy:export:own'),
    requireOwnership(resolveSelfId),
    asyncHandler(securityController.exportMyPrivacyData),
  );
  router.post(
    '/me/privacy/deactivate',
    verifyCsrf,
    requireEmailVerified,
    requirePermission('privacy:delete:own'),
    requireOwnership(resolveSelfId),
    asyncHandler(securityController.anonymizeMyAccount),
  );
  router.post(
    '/me/logout-all',
    verifyCsrf,
    requirePermission('profile:read:own'),
    requireOwnership(resolveSelfId),
    asyncHandler(controller.logoutAll),
  );

  router.use('/me/wishlist', createWishlistRouter());
  router.use('/me/recently-viewed', createRecentlyViewedRouter());
  router.use('/me/addresses', createAddressRouter());
  router.get(
    '/me/payments',
    requirePermission('cart:manage:own'),
    requireOwnership(resolveSelfId),
    asyncHandler(paymentController.listMyPayments),
  );
  router.get(
    '/me/coupons',
    requirePermission('cart:manage:own'),
    requireOwnership(resolveSelfId),
    asyncHandler(promotionController.listMyCoupons),
  );
  router.get(
    '/me/return-eligibility/:orderId',
    requirePermission('orders:read:own'),
    requireOwnership(resolveSelfId),
    asyncHandler(returnController.getOrderEligibility),
  );
  router.get(
    '/me/refunds',
    requirePermission('orders:read:own'),
    requireOwnership(resolveSelfId),
    asyncHandler(refundController.listMyRefunds),
  );

  const orderMutationLimiter = createOrderMutationLimiter();

  router.get(
    '/me/orders',
    requirePermission('orders:read:own'),
    requireOwnership(resolveSelfId),
    asyncHandler(orderController.listMyOrders),
  );
  router.get(
    '/me/orders/:orderId',
    requirePermission('orders:read:own'),
    requireOwnership(resolveSelfId),
    asyncHandler(orderController.getMyOrderDetail),
  );
  router.get(
    '/me/orders/:orderId/tracking',
    requirePermission('orders:read:own'),
    requireOwnership(resolveSelfId),
    asyncHandler(orderController.getMyOrderTracking),
  );
  router.get(
    '/me/shipments/:shipmentId',
    requirePermission('orders:read:own'),
    requireOwnership(resolveSelfId),
    asyncHandler(orderController.getMyShipmentDetail),
  );
  router.post(
    '/me/orders/:orderId/cancel',
    orderMutationLimiter,
    verifyCsrf,
    requirePermission('orders:read:own'),
    requireOwnership(resolveSelfId),
    asyncHandler(orderController.cancelMyOrder),
  );
  router.get(
    '/me/reviews',
    requirePermission('profile:read:own'),
    requireOwnership(resolveSelfId),
    asyncHandler(reviewController.listMyReviews),
  );

  return router;
}
