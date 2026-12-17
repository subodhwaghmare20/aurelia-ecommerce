import { Router } from 'express';
import { ADMIN_PANEL_ROLES } from '../../../authorization/constants/roles';
import {
  requireAuthentication,
  requireVerifiedEmail,
} from '../../../authorization/middlewares/authenticate.middleware';
import {
  requireAnyPermission,
  requirePermission,
} from '../../../authorization/middlewares/authorize-permission.middleware';
import {
  requireAnyRole,
  requireRole,
} from '../../../authorization/middlewares/authorize-role.middleware';
import {
  requireJsonPayload,
  verifyCsrf,
  verifyOriginHeader,
} from '../../../middlewares/security.middleware';
import { asyncHandler } from '../../../utils/async-handler.util';
import { createAdminModerationRouter } from '../../../features/reviews/routes/admin-review.routes';
import { createAdminAnalyticsRouter } from '../../../features/admin-analytics/routes/admin-analytics.routes';
import { createAdminCatalogRouter } from '../../../features/admin-catalog/routes/admin-catalog.routes';
import { createAdminInventoryRouter } from '../../../features/admin-inventory/routes/admin-inventory.routes';
import { createAdminOrderShipmentRouter } from '../../../features/admin-orders/routes/admin-order-shipment.routes';
import { createAdminProductsRouter } from '../../../features/admin-products/routes/admin-product.routes';
import { createAdminPromotionRouter } from '../../../features/promotions/routes/admin-promotion.routes';
import { createAdminCancellationRouter } from '../../../features/cancellations/routes/admin-cancellation.routes';
import { createAdminRefundRouter } from '../../../features/refunds/routes/admin-refund.routes';
import { createAdminNotificationRouter } from '../../../features/notifications/routes/admin-notification.routes';
import { createAdminSecurityRouter } from '../../../features/security/routes/admin-security.routes';
import { createAdminPerformanceRouter } from '../../../features/performance/routes/admin-performance.routes';
import { createAdminReturnRouter } from '../../../features/returns/routes/admin-return.routes';
import { createAdminSupportRouter } from '../../../features/support/routes/admin-support.routes';
import { AdminController } from '../controllers/admin.controller';

export function createAdminRouter(): Router {
  const router = Router();
  const controller = new AdminController();

  router.use(verifyOriginHeader);
  router.use(requireJsonPayload);
  router.use(requireAuthentication());
  router.use(requireVerifiedEmail());
  router.use(requireAnyRole(ADMIN_PANEL_ROLES));

  router.get(
    '/summary',
    requirePermission('dashboard:read'),
    asyncHandler(controller.getDashboardSummary),
  );

  router.get('/roles', requirePermission('roles:read'), controller.listRoles);
  router.get('/permissions', requirePermission('roles:read'), controller.listPermissions);

  router.get(
    '/users',
    requireAnyPermission(['customers:read', 'customers:read:limited', 'roles:read']),
    asyncHandler(controller.listUsers),
  );
  router.get(
    '/customers/:userId',
    requireAnyPermission(['customers:read', 'customers:read:limited']),
    asyncHandler(controller.getCustomerById),
  );

  router.get(
    '/users/:userId/roles',
    requirePermission('roles:read'),
    asyncHandler(controller.getUserRoles),
  );
  router.patch(
    '/users/:userId/roles',
    verifyCsrf,
    requireRole('super_admin'),
    requirePermission('roles:assign'),
    asyncHandler(controller.assignUserRoles),
  );
  router.get(
    '/users/:userId/permissions',
    requirePermission('roles:read'),
    asyncHandler(controller.getUserPermissions),
  );

  router.use('/', createAdminSecurityRouter());
  router.use('/', createAdminPerformanceRouter());
  router.use('/', createAdminModerationRouter());
  router.use('/', createAdminAnalyticsRouter());
  router.use('/', createAdminProductsRouter());
  router.use('/', createAdminCatalogRouter());
  router.use('/', createAdminInventoryRouter());
  router.use('/', createAdminOrderShipmentRouter());
  router.use('/', createAdminPromotionRouter());
  router.use('/', createAdminSupportRouter());
  router.use('/', createAdminReturnRouter());
  router.use('/', createAdminCancellationRouter());
  router.use('/', createAdminRefundRouter());
  router.use('/', createAdminNotificationRouter());

  return router;
}
