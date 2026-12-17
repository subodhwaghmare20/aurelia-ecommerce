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
import {
  handleSupportAttachmentsUpload,
  supportController,
} from '../controllers/support.controller';

export function createSupportRouter(): Router {
  const router = Router();
  const resolveSelfId = (req: Request): string => (req as AuthenticatedRequest).auth?.user.id ?? '';
  const { supportTicketWriteLimiter } = createSupportAndReturnRateLimiters();

  router.use(verifyOriginHeader);
  router.use(requireJsonPayload);
  router.use(asyncHandler(requireAuth));
  router.use(requirePermission('profile:read:own'));
  router.use(requireOwnership(resolveSelfId));

  router.post(
    '/tickets',
    supportTicketWriteLimiter,
    verifyCsrf,
    handleSupportAttachmentsUpload,
    asyncHandler(supportController.createMyTicket),
  );
  router.get('/tickets', asyncHandler(supportController.listMyTickets));
  router.get('/tickets/:id', asyncHandler(supportController.getMyTicket));
  router.post(
    '/tickets/:id/messages',
    supportTicketWriteLimiter,
    verifyCsrf,
    handleSupportAttachmentsUpload,
    asyncHandler(supportController.replyMyTicket),
  );
  router.patch('/tickets/:id/close', verifyCsrf, asyncHandler(supportController.closeMyTicket));
  router.patch('/tickets/:id/reopen', verifyCsrf, asyncHandler(supportController.reopenMyTicket));
  router.get(
    '/tickets/:id/attachments/:attachmentId',
    asyncHandler(supportController.downloadMyAttachment),
  );

  return router;
}
