import { Router, type Request } from 'express';
import { requirePermission } from '../../../authorization/middlewares/authorize-permission.middleware';
import { requireOwnership } from '../../../authorization/middlewares/authorize-resource.middleware';
import { requireAuth, type AuthenticatedRequest } from '../../../middlewares/auth.middleware';
import {
  createSupportAndReturnRateLimiters,
  requireJsonPayload,
  verifyCsrf,
  verifyOriginHeader,
} from '../../../middlewares/security.middleware';
import { asyncHandler } from '../../../utils/async-handler.util';
import { handleReturnEvidenceUpload, returnController } from '../controllers/return.controller';

export function createReturnRouter(): Router {
  const router = Router();
  const resolveSelfId = (req: Request): string => (req as AuthenticatedRequest).auth?.user.id ?? '';
  const { returnRequestWriteLimiter } = createSupportAndReturnRateLimiters();

  router.use(verifyOriginHeader);
  router.use(requireJsonPayload);
  router.use(asyncHandler(requireAuth));
  router.use(requirePermission('orders:read:own'));
  router.use(requireOwnership(resolveSelfId));

  router.post(
    '/',
    returnRequestWriteLimiter,
    verifyCsrf,
    handleReturnEvidenceUpload,
    asyncHandler(returnController.createMyReturn),
  );
  router.get('/', asyncHandler(returnController.listMyReturns));
  router.get('/:id', asyncHandler(returnController.getMyReturn));
  router.post('/:id/cancel', verifyCsrf, asyncHandler(returnController.cancelMyReturn));
  router.get('/:id/attachments/:attachmentId', asyncHandler(returnController.downloadMyAttachment));

  return router;
}
