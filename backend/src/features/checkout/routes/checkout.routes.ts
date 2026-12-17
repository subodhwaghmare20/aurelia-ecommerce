import { Router, type Request } from 'express';
import { requirePermission } from '../../../authorization/middlewares/authorize-permission.middleware';
import { requireOwnership } from '../../../authorization/middlewares/authorize-resource.middleware';
import { requireAuth, type AuthenticatedRequest } from '../../../middlewares/auth.middleware';
import {
  createCouponValidationRateLimiters,
  requireJsonPayload,
  verifyCsrf,
  verifyOriginHeader,
} from '../../../middlewares/security.middleware';
import { asyncHandler } from '../../../utils/async-handler.util';
import { checkoutController } from '../controllers/checkout.controller';

export function createCheckoutRouter(): Router {
  const router = Router();
  const resolveSelfId = (req: Request): string => (req as AuthenticatedRequest).auth?.user.id ?? '';

  router.use(verifyOriginHeader);
  router.use(requireJsonPayload);
  router.use(requireAuth);
  router.use(requirePermission('cart:manage:own'));
  router.use(requireOwnership(resolveSelfId));

  router.post('/sessions', verifyCsrf, asyncHandler(checkoutController.createSession));
  router.get('/sessions/:sessionId', asyncHandler(checkoutController.getSession));
  router.patch(
    '/sessions/:sessionId/address',
    verifyCsrf,
    asyncHandler(checkoutController.selectAddress),
  );
  router.get(
    '/sessions/:sessionId/shipping-methods',
    asyncHandler(checkoutController.getShippingMethods),
  );
  router.patch(
    '/sessions/:sessionId/shipping',
    verifyCsrf,
    asyncHandler(checkoutController.selectShippingMethod),
  );
  router.post(
    '/sessions/:sessionId/validate',
    verifyCsrf,
    asyncHandler(checkoutController.validateSession),
  );
  router.get('/sessions/:sessionId/summary', asyncHandler(checkoutController.getSummary));
  const { couponValidationLimiter } = createCouponValidationRateLimiters();

  router.post(
    '/validate-coupon',
    couponValidationLimiter,
    verifyCsrf,
    asyncHandler(checkoutController.validateCoupon),
  );
  router.post(
    '/sessions/:sessionId/apply-coupon',
    couponValidationLimiter,
    verifyCsrf,
    asyncHandler(checkoutController.applyCoupon),
  );
  router.delete(
    '/sessions/:sessionId/remove-coupon',
    verifyCsrf,
    asyncHandler(checkoutController.removeCoupon),
  );
  router.post(
    '/sessions/:sessionId/confirm-review',
    verifyCsrf,
    asyncHandler(checkoutController.confirmReview),
  );

  return router;
}
