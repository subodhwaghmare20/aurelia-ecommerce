import { Router } from 'express';
import { requireAnyPermission } from '../../../authorization/middlewares/authorize-permission.middleware';
import { verifyCsrf } from '../../../middlewares/security.middleware';
import { asyncHandler } from '../../../utils/async-handler.util';
import {
  handleSupportAttachmentsUpload,
  supportController,
} from '../controllers/support.controller';

export function createAdminSupportRouter(): Router {
  const router = Router();

  router.get(
    '/support/agents',
    requireAnyPermission(['support:assign', 'support:manage', 'support:read']),
    asyncHandler(supportController.listAgents),
  );
  router.get(
    '/support/tickets',
    requireAnyPermission(['support:read', 'support:manage']),
    asyncHandler(supportController.listAdminTickets),
  );
  router.get(
    '/support/tickets/:id',
    requireAnyPermission(['support:read', 'support:manage']),
    asyncHandler(supportController.getAdminTicket),
  );
  router.patch(
    '/support/tickets/:id/assign',
    verifyCsrf,
    requireAnyPermission(['support:assign', 'support:manage']),
    asyncHandler(supportController.assignAdminTicket),
  );
  router.patch(
    '/support/tickets/:id/status',
    verifyCsrf,
    requireAnyPermission(['support:resolve', 'support:close', 'support:manage']),
    asyncHandler(supportController.updateAdminTicketStatus),
  );
  router.patch(
    '/support/tickets/:id/priority',
    verifyCsrf,
    requireAnyPermission(['support:manage', 'support:assign', 'support:resolve']),
    asyncHandler(supportController.updateAdminTicketPriority),
  );
  router.post(
    '/support/tickets/:id/messages',
    verifyCsrf,
    requireAnyPermission(['support:manage', 'support:resolve']),
    handleSupportAttachmentsUpload,
    asyncHandler(supportController.replyAdminTicket),
  );
  router.post(
    '/support/tickets/:id/internal-notes',
    verifyCsrf,
    requireAnyPermission(['support:notes', 'support:manage']),
    asyncHandler(supportController.addAdminInternalNote),
  );
  router.get(
    '/support/tickets/:id/attachments/:attachmentId',
    requireAnyPermission(['support:read', 'support:manage']),
    asyncHandler(supportController.downloadAdminAttachment),
  );

  return router;
}
