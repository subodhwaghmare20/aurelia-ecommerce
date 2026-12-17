import { Router, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { requirePermission } from '../../../authorization/middlewares/authorize-permission.middleware';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { optionalAuth, requireAuth } from '../../../middlewares/auth.middleware';
import {
  requireJsonPayload,
  verifyCsrf,
  verifyOriginHeader,
} from '../../../middlewares/security.middleware';
import { sendErrorResponse } from '../../../utils/api-response.util';
import { asyncHandler } from '../../../utils/async-handler.util';
import { handleReviewImagesUpload, reviewController } from '../controllers/review.controller';

export function createReviewRouter(): Router {
  const router = Router();

  const feedbackLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 60,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler(_req: Request, res: Response) {
      sendErrorResponse(
        res,
        'Too many review feedback requests. Please slow down.',
        HTTP_STATUS.TOO_MANY_REQUESTS,
        [],
      );
    },
  });

  router.get(
    '/:reviewId',
    asyncHandler(optionalAuth),
    asyncHandler(reviewController.getReviewById),
  );

  router.patch(
    '/:reviewId',
    verifyOriginHeader,
    requireJsonPayload,
    asyncHandler(requireAuth),
    verifyCsrf,
    requirePermission('reviews:update:own'),
    handleReviewImagesUpload,
    asyncHandler(reviewController.updateOwnReview),
  );

  router.delete(
    '/:reviewId',
    verifyOriginHeader,
    asyncHandler(requireAuth),
    verifyCsrf,
    requirePermission('reviews:delete:own'),
    asyncHandler(reviewController.deleteOwnReview),
  );

  router.post(
    '/:reviewId/helpful',
    verifyOriginHeader,
    requireJsonPayload,
    feedbackLimiter,
    asyncHandler(requireAuth),
    verifyCsrf,
    asyncHandler(reviewController.voteHelpful),
  );

  router.delete(
    '/:reviewId/helpful',
    verifyOriginHeader,
    feedbackLimiter,
    asyncHandler(requireAuth),
    verifyCsrf,
    asyncHandler(reviewController.removeHelpfulVote),
  );

  router.post(
    '/:reviewId/report',
    verifyOriginHeader,
    requireJsonPayload,
    feedbackLimiter,
    asyncHandler(requireAuth),
    verifyCsrf,
    asyncHandler(reviewController.reportReview),
  );

  return router;
}
