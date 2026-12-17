import { Router } from 'express';
import {
  createCouponValidationRateLimiters,
  requireJsonPayload,
  verifyOriginHeader,
} from '../../../middlewares/security.middleware';
import { asyncHandler } from '../../../utils/async-handler.util';
import {
  ensureCartCsrfCookie,
  resolveOptionalCartActor,
  verifyCartMutationCsrf,
} from '../../cart/middlewares/cart-actor.middleware';
import { promotionController } from '../controllers/promotion.controller';

export function createPublicPromotionRouter(): Router {
  const router = Router();
  router.get('/active', asyncHandler(promotionController.listActivePromotions));
  router.get('/:id', asyncHandler(promotionController.getPublicPromotionById));
  return router;
}

export function createPublicCouponRouter(): Router {
  const router = Router();
  const { couponValidationLimiter } = createCouponValidationRateLimiters();

  router.use(verifyOriginHeader);
  router.use(requireJsonPayload);

  router.post(
    '/validate',
    couponValidationLimiter,
    ensureCartCsrfCookie,
    verifyCartMutationCsrf,
    asyncHandler(resolveOptionalCartActor),
    asyncHandler(promotionController.validateCouponCode),
  );

  return router;
}
