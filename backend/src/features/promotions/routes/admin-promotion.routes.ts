import { Router } from 'express';
import { requireAnyPermission } from '../../../authorization/middlewares/authorize-permission.middleware';
import {
  createCouponValidationRateLimiters,
  verifyCsrf,
} from '../../../middlewares/security.middleware';
import { asyncHandler } from '../../../utils/async-handler.util';
import {
  adminPromotionController,
  handlePromotionBannerUpload,
} from '../controllers/admin-promotion.controller';

export function createAdminPromotionRouter(): Router {
  const router = Router();
  const { adminPromotionWriteLimiter } = createCouponValidationRateLimiters();

  // Admin Coupons
  router.get(
    '/coupons',
    requireAnyPermission(['coupons:read', 'coupons:manage']),
    asyncHandler(adminPromotionController.listCoupons),
  );
  router.get(
    '/coupons/:id',
    requireAnyPermission(['coupons:read', 'coupons:manage']),
    asyncHandler(adminPromotionController.getCouponById),
  );
  router.post(
    '/coupons',
    adminPromotionWriteLimiter,
    verifyCsrf,
    requireAnyPermission(['coupons:create', 'coupons:manage']),
    asyncHandler(adminPromotionController.createCoupon),
  );
  router.patch(
    '/coupons/:id',
    adminPromotionWriteLimiter,
    verifyCsrf,
    requireAnyPermission(['coupons:update', 'coupons:manage']),
    asyncHandler(adminPromotionController.updateCoupon),
  );
  router.patch(
    '/coupons/:id/status',
    adminPromotionWriteLimiter,
    verifyCsrf,
    requireAnyPermission(['coupons:update', 'coupons:manage']),
    asyncHandler(adminPromotionController.updateCouponStatus),
  );
  router.delete(
    '/coupons/:id',
    adminPromotionWriteLimiter,
    verifyCsrf,
    requireAnyPermission(['coupons:delete', 'coupons:manage']),
    asyncHandler(adminPromotionController.archiveCoupon),
  );
  router.get(
    '/coupons/:id/redemptions',
    requireAnyPermission(['coupons:read', 'coupons:manage']),
    asyncHandler(adminPromotionController.listCouponRedemptions),
  );

  // Admin Promotional Campaigns
  router.get(
    '/promotions/analytics',
    requireAnyPermission(['promotions:read', 'promotions:manage', 'analytics:read']),
    asyncHandler(adminPromotionController.getPromotionAnalytics),
  );
  router.get(
    '/promotions',
    requireAnyPermission(['promotions:read', 'promotions:manage']),
    asyncHandler(adminPromotionController.listCampaigns),
  );
  router.get(
    '/promotions/:id',
    requireAnyPermission(['promotions:read', 'promotions:manage']),
    asyncHandler(adminPromotionController.getCampaignById),
  );
  router.post(
    '/promotions',
    adminPromotionWriteLimiter,
    verifyCsrf,
    requireAnyPermission(['promotions:create', 'promotions:manage']),
    asyncHandler(adminPromotionController.createCampaign),
  );
  router.patch(
    '/promotions/:id',
    adminPromotionWriteLimiter,
    verifyCsrf,
    requireAnyPermission(['promotions:update', 'promotions:manage']),
    asyncHandler(adminPromotionController.updateCampaign),
  );
  router.patch(
    '/promotions/:id/status',
    adminPromotionWriteLimiter,
    verifyCsrf,
    requireAnyPermission(['promotions:update', 'promotions:manage']),
    asyncHandler(adminPromotionController.updateCampaignStatus),
  );
  router.post(
    '/promotions/:id/banner',
    adminPromotionWriteLimiter,
    verifyCsrf,
    requireAnyPermission(['promotions:update', 'promotions:manage']),
    handlePromotionBannerUpload,
    asyncHandler(adminPromotionController.uploadBanner),
  );
  router.delete(
    '/promotions/:id',
    adminPromotionWriteLimiter,
    verifyCsrf,
    requireAnyPermission(['promotions:delete', 'promotions:manage']),
    asyncHandler(adminPromotionController.archiveCampaign),
  );

  return router;
}
