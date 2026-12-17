import { Router, type Request } from 'express';
import { requirePermission } from '../../../authorization/middlewares/authorize-permission.middleware';
import { requireOwnership } from '../../../authorization/middlewares/authorize-resource.middleware';
import { requireAuth, type AuthenticatedRequest } from '../../../middlewares/auth.middleware';
import {
  requireJsonPayload,
  verifyCsrf,
  verifyOriginHeader,
} from '../../../middlewares/security.middleware';
import { asyncHandler } from '../../../utils/async-handler.util';
import { RecentlyViewedController } from '../controllers/recently-viewed.controller';

export function createRecentlyViewedRouter(): Router {
  const router = Router();
  const controller = new RecentlyViewedController();

  const resolveSelfId = (req: Request): string => (req as AuthenticatedRequest).auth?.user.id ?? '';

  router.use(verifyOriginHeader);
  router.use(requireJsonPayload);
  router.use(requireAuth);
  router.use(requireOwnership(resolveSelfId));

  router.get('/', requirePermission('profile:read:own'), asyncHandler(controller.getHistory));
  router.post(
    '/',
    verifyCsrf,
    requirePermission('profile:read:own'),
    asyncHandler(controller.trackView),
  );
  router.post(
    '/merge',
    verifyCsrf,
    requirePermission('profile:read:own'),
    asyncHandler(controller.mergeHistory),
  );
  router.delete(
    '/:productId',
    verifyCsrf,
    requirePermission('profile:update:own'),
    asyncHandler(controller.removeItem),
  );
  router.delete(
    '/',
    verifyCsrf,
    requirePermission('profile:update:own'),
    asyncHandler(controller.clearAll),
  );

  return router;
}
