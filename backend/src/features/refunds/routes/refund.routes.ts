import { Router, type Request } from 'express';
import { requirePermission } from '../../../authorization/middlewares/authorize-permission.middleware';
import { requireOwnership } from '../../../authorization/middlewares/authorize-resource.middleware';
import { requireAuth, type AuthenticatedRequest } from '../../../middlewares/auth.middleware';
import { requireJsonPayload, verifyOriginHeader } from '../../../middlewares/security.middleware';
import { asyncHandler } from '../../../utils/async-handler.util';
import { refundController } from '../controllers/refund.controller';

export function createRefundRouter(): Router {
  const router = Router();
  const resolveSelfId = (req: Request): string => (req as AuthenticatedRequest).auth?.user.id ?? '';

  router.use(verifyOriginHeader);
  router.use(requireJsonPayload);
  router.use(asyncHandler(requireAuth));
  router.use(requirePermission('orders:read:own'));
  router.use(requireOwnership(resolveSelfId));

  router.get('/:id', asyncHandler(refundController.getMyRefund));

  return router;
}
