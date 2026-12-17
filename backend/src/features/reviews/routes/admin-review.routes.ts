import { Router } from 'express';
import {
  requireAnyPermission,
  requirePermission,
} from '../../../authorization/middlewares/authorize-permission.middleware';
import { verifyCsrf } from '../../../middlewares/security.middleware';
import { asyncHandler } from '../../../utils/async-handler.util';
import { reviewController } from '../controllers/review.controller';

export function createAdminModerationRouter(): Router {
  const router = Router();

  router.get(
    '/reviews',
    requirePermission('reviews:read'),
    asyncHandler(reviewController.adminListReviews),
  );
  router.get(
    '/reviews/:reviewId',
    requirePermission('reviews:read'),
    asyncHandler(reviewController.adminGetReviewById),
  );
  router.patch(
    '/reviews/:reviewId/moderate',
    verifyCsrf,
    requireAnyPermission(['reviews:moderate', 'reviews:hide', 'reviews:restore', 'reviews:delete']),
    asyncHandler(reviewController.adminModerateReview),
  );

  router.get(
    '/questions',
    requirePermission('questions:read'),
    asyncHandler(reviewController.adminListQuestions),
  );
  router.patch(
    '/questions/:questionId/moderate',
    verifyCsrf,
    requirePermission('questions:moderate'),
    asyncHandler(reviewController.adminModerateQuestion),
  );

  return router;
}
