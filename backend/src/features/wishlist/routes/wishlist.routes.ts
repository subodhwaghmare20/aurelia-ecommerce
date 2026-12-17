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
import { WishlistController } from '../controllers/wishlist.controller';

export function createWishlistRouter(): Router {
  const router = Router();
  const controller = new WishlistController();

  const resolveSelfId = (req: Request): string => (req as AuthenticatedRequest).auth?.user.id ?? '';

  router.use(verifyOriginHeader);
  router.use(requireJsonPayload);
  router.use(requireAuth);
  router.use(requirePermission('wishlist:manage:own'));
  router.use(requireOwnership(resolveSelfId));

  router.get('/', asyncHandler(controller.getWishlist));
  router.post('/', verifyCsrf, asyncHandler(controller.addItem));
  router.delete('/:productId', verifyCsrf, asyncHandler(controller.removeItem));
  router.delete('/', verifyCsrf, asyncHandler(controller.clearAll));

  return router;
}
