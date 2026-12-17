import { Router, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { requirePermission } from '../../../authorization/middlewares/authorize-permission.middleware';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import {
  optionalAuth,
  requireAuth,
  requireEmailVerified,
} from '../../../middlewares/auth.middleware';
import {
  requireJsonPayload,
  verifyCsrf,
  verifyOriginHeader,
} from '../../../middlewares/security.middleware';
import { sendErrorResponse } from '../../../utils/api-response.util';
import { asyncHandler } from '../../../utils/async-handler.util';
import { handleReviewImagesUpload, reviewController } from '../controllers/review.controller';

export function createProductReviewRouter(): Router {
  const router = Router({ mergeParams: true });

  const submissionLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler(_req: Request, res: Response) {
      sendErrorResponse(
        res,
        'Too many review or question submissions. Please wait before trying again.',
        HTTP_STATUS.TOO_MANY_REQUESTS,
        [],
      );
    },
  });

  router.get(
    '/reviews',
    asyncHandler(optionalAuth),
    asyncHandler(reviewController.listProductReviews),
  );
  router.get('/reviews/summary', asyncHandler(reviewController.getProductRatingSummary));
  router.get(
    '/reviews/eligibility',
    asyncHandler(requireAuth),
    asyncHandler(reviewController.getEligibility),
  );
  router.post(
    '/reviews',
    verifyOriginHeader,
    requireJsonPayload,
    submissionLimiter,
    asyncHandler(requireAuth),
    requireEmailVerified,
    verifyCsrf,
    requirePermission('reviews:create'),
    handleReviewImagesUpload,
    asyncHandler(reviewController.submitReview),
  );

  router.get(
    '/questions',
    asyncHandler(optionalAuth),
    asyncHandler(reviewController.listProductQuestions),
  );
  router.post(
    '/questions',
    verifyOriginHeader,
    requireJsonPayload,
    submissionLimiter,
    asyncHandler(requireAuth),
    verifyCsrf,
    requirePermission('questions:create'),
    asyncHandler(reviewController.submitQuestion),
  );

  return router;
}
