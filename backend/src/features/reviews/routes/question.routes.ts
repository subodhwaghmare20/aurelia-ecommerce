import { Router, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { requirePermission } from '../../../authorization/middlewares/authorize-permission.middleware';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { requireAuth } from '../../../middlewares/auth.middleware';
import {
  requireJsonPayload,
  verifyCsrf,
  verifyOriginHeader,
} from '../../../middlewares/security.middleware';
import { sendErrorResponse } from '../../../utils/api-response.util';
import { asyncHandler } from '../../../utils/async-handler.util';
import { reviewController } from '../controllers/review.controller';

export function createQuestionRouter(): Router {
  const router = Router();

  const qaLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler(_req: Request, res: Response) {
      sendErrorResponse(
        res,
        'Too many Q&A requests. Please wait before trying again.',
        HTTP_STATUS.TOO_MANY_REQUESTS,
        [],
      );
    },
  });

  router.use(verifyOriginHeader);
  router.use(requireJsonPayload);
  router.use(asyncHandler(requireAuth));

  router.post(
    '/:questionId/answers',
    qaLimiter,
    verifyCsrf,
    requirePermission('questions:answer'),
    asyncHandler(reviewController.submitAnswer),
  );

  router.patch('/:questionId', verifyCsrf, asyncHandler(reviewController.updateOwnQuestion));
  router.delete('/:questionId', verifyCsrf, asyncHandler(reviewController.deleteOwnQuestion));

  return router;
}
