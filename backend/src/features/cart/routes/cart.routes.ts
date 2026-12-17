import { Router } from 'express';
import { requirePermission } from '../../../authorization/middlewares/authorize-permission.middleware';
import { requireAuth } from '../../../middlewares/auth.middleware';
import {
  createCouponValidationRateLimiters,
  requireJsonPayload,
  verifyCsrf,
  verifyOriginHeader,
} from '../../../middlewares/security.middleware';
import { asyncHandler } from '../../../utils/async-handler.util';
import { cartController } from '../controllers/cart.controller';
import {
  ensureCartCsrfCookie,
  resolveOptionalCartActor,
  verifyCartMutationCsrf,
} from '../middlewares/cart-actor.middleware';

export function createCartRouter(): Router {
  const router = Router();

  router.use(verifyOriginHeader);
  router.use(requireJsonPayload);

  router.get(
    '/',
    ensureCartCsrfCookie,
    asyncHandler(resolveOptionalCartActor),
    asyncHandler(cartController.getCart),
  );

  router.get(
    '/summary',
    ensureCartCsrfCookie,
    asyncHandler(resolveOptionalCartActor),
    asyncHandler(cartController.getSummary),
  );

  router.post(
    '/items',
    verifyCartMutationCsrf,
    asyncHandler(resolveOptionalCartActor),
    asyncHandler(cartController.addItem),
  );

  router.patch(
    '/items/:itemId',
    verifyCartMutationCsrf,
    asyncHandler(resolveOptionalCartActor),
    asyncHandler(cartController.updateItemQuantity),
  );

  router.delete(
    '/items/:itemId',
    verifyCartMutationCsrf,
    asyncHandler(resolveOptionalCartActor),
    asyncHandler(cartController.removeItem),
  );

  router.delete(
    '/',
    verifyCartMutationCsrf,
    asyncHandler(resolveOptionalCartActor),
    asyncHandler(cartController.clearCart),
  );

  router.post(
    '/merge',
    asyncHandler(requireAuth),
    requirePermission('cart:manage:own'),
    verifyCsrf,
    asyncHandler(resolveOptionalCartActor),
    asyncHandler(cartController.mergeCart),
  );

  const { couponValidationLimiter } = createCouponValidationRateLimiters();

  router.post(
    '/apply-coupon',
    couponValidationLimiter,
    verifyCartMutationCsrf,
    asyncHandler(resolveOptionalCartActor),
    asyncHandler(cartController.applyCoupon),
  );

  router.delete(
    '/remove-coupon',
    verifyCartMutationCsrf,
    asyncHandler(resolveOptionalCartActor),
    asyncHandler(cartController.removeCoupon),
  );

  router.post(
    '/validate',
    verifyCartMutationCsrf,
    asyncHandler(resolveOptionalCartActor),
    asyncHandler(cartController.validateCart),
  );

  return router;
}
