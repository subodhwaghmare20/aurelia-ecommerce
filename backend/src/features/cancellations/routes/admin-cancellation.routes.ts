import { Router } from 'express';
import { requireAnyPermission } from '../../../authorization/middlewares/authorize-permission.middleware';
import { verifyCsrf } from '../../../middlewares/security.middleware';
import { asyncHandler } from '../../../utils/async-handler.util';
import { cancellationController } from '../controllers/cancellation.controller';

export function createAdminCancellationRouter(): Router {
  const router = Router();

  router.get(
    '/cancellations',
    requireAnyPermission(['cancellations:read', 'cancellations:review', 'orders:manage']),
    asyncHandler(cancellationController.listAdminCancellations),
  );
  router.patch(
    '/cancellations/:id/approve',
    verifyCsrf,
    requireAnyPermission(['cancellations:review', 'orders:manage', 'orders:update']),
    asyncHandler(cancellationController.approveAdminCancellation),
  );
  router.patch(
    '/cancellations/:id/reject',
    verifyCsrf,
    requireAnyPermission(['cancellations:review', 'orders:manage', 'orders:update']),
    asyncHandler(cancellationController.rejectAdminCancellation),
  );

  return router;
}
