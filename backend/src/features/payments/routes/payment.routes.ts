import { Router, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { requirePermission } from '../../../authorization/middlewares/authorize-permission.middleware';
import { requireOwnership } from '../../../authorization/middlewares/authorize-resource.middleware';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { requireAuth, type AuthenticatedRequest } from '../../../middlewares/auth.middleware';
import {
  requireJsonPayload,
  verifyCsrf,
  verifyOriginHeader,
} from '../../../middlewares/security.middleware';
import { sendErrorResponse } from '../../../utils/api-response.util';
import { asyncHandler } from '../../../utils/async-handler.util';
import { paymentController } from '../controllers/payment.controller';

export function createPaymentRouter(): Router {
  const router = Router();
  const resolveSelfId = (req: Request): string => (req as AuthenticatedRequest).auth?.user.id ?? '';

  const paymentMutationLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler(_req: Request, res: Response) {
      sendErrorResponse(
        res,
        'Too many payment attempts from this address. Please wait before trying again.',
        HTTP_STATUS.TOO_MANY_REQUESTS,
        [],
      );
    },
  });

  router.use(verifyOriginHeader);
  router.use(requireJsonPayload);
  router.use(asyncHandler(requireAuth));
  router.use(requirePermission('cart:manage:own'));
  router.use(requireOwnership(resolveSelfId));

  router.post(
    '/initiate',
    paymentMutationLimiter,
    verifyCsrf,
    asyncHandler(paymentController.initiate),
  );
  router.post(
    '/verify',
    paymentMutationLimiter,
    verifyCsrf,
    asyncHandler(paymentController.verify),
  );
  router.get('/:paymentId', asyncHandler(paymentController.getPayment));
  router.post('/:paymentId/cancel', verifyCsrf, asyncHandler(paymentController.markCancelled));
  router.post('/:paymentId/fail', verifyCsrf, asyncHandler(paymentController.markFailed));
  router.post(
    '/:paymentId/retry',
    paymentMutationLimiter,
    verifyCsrf,
    asyncHandler(paymentController.retry),
  );

  return router;
}
