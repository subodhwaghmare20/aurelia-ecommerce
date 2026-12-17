import { Router } from 'express';
import { requireAnyPermission } from '../../../authorization/middlewares/authorize-permission.middleware';
import {
  createSupportAndReturnRateLimiters,
  verifyCsrf,
} from '../../../middlewares/security.middleware';
import { asyncHandler } from '../../../utils/async-handler.util';
import { refundController } from '../controllers/refund.controller';

export function createAdminRefundRouter(): Router {
  const router = Router();
  const { adminRefundWriteLimiter } = createSupportAndReturnRateLimiters();

  router.get(
    '/refunds',
    requireAnyPermission(['refunds:read', 'refunds:review', 'payments:read']),
    asyncHandler(refundController.listAdminRefunds),
  );
  router.get(
    '/refunds/:id',
    requireAnyPermission(['refunds:read', 'refunds:review', 'payments:read']),
    asyncHandler(refundController.getAdminRefund),
  );
  router.post(
    '/refunds',
    adminRefundWriteLimiter,
    verifyCsrf,
    requireAnyPermission(['refunds:create']),
    asyncHandler(refundController.initiateAdminRefund),
  );
  router.post(
    '/refunds/:id/retry',
    adminRefundWriteLimiter,
    verifyCsrf,
    requireAnyPermission(['refunds:retry', 'refunds:create']),
    asyncHandler(refundController.retryAdminRefund),
  );

  return router;
}
