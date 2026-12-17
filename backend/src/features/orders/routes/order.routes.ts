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
import { createSupportAndReturnRateLimiters } from '../../../middlewares/security.middleware';
import { cancellationController } from '../../cancellations/controllers/cancellation.controller';
import { orderController } from '../controllers/order.controller';

export function createOrderMutationLimiter(): ReturnType<typeof rateLimit> {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler(_req: Request, res: Response) {
      sendErrorResponse(
        res,
        'Too many order requests from this address. Please wait before trying again.',
        HTTP_STATUS.TOO_MANY_REQUESTS,
        [],
      );
    },
  });
}

export function createOrderRouter(): Router {
  const router = Router();
  const resolveSelfId = (req: Request): string => (req as AuthenticatedRequest).auth?.user.id ?? '';
  const mutationLimiter = createOrderMutationLimiter();

  router.use(verifyOriginHeader);
  router.use(requireJsonPayload);
  router.use(asyncHandler(requireAuth));
  router.use(requirePermission('orders:read:own'));
  router.use(requireOwnership(resolveSelfId));

  router.post(
    '/',
    mutationLimiter,
    verifyCsrf,
    requirePermission('cart:manage:own'),
    asyncHandler(orderController.placeOrder),
  );

  const { returnRequestWriteLimiter } = createSupportAndReturnRateLimiters();
  router.post(
    '/:orderId/cancellation-requests',
    returnRequestWriteLimiter,
    verifyCsrf,
    asyncHandler(cancellationController.createRequest),
  );
  router.get(
    '/:orderId/cancellation-requests',
    asyncHandler(cancellationController.listOrderRequests),
  );

  return router;
}
