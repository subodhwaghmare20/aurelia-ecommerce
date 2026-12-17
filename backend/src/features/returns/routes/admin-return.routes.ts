import { Router } from 'express';
import { requireAnyPermission } from '../../../authorization/middlewares/authorize-permission.middleware';
import { verifyCsrf } from '../../../middlewares/security.middleware';
import { asyncHandler } from '../../../utils/async-handler.util';
import { handleReturnEvidenceUpload, returnController } from '../controllers/return.controller';

export function createAdminReturnRouter(): Router {
  const router = Router();

  // Policy Configuration
  router.get(
    '/returns/policies',
    requireAnyPermission(['returns:policy:manage', 'returns:manage', 'returns:review']),
    asyncHandler(returnController.listPolicies),
  );
  router.post(
    '/returns/policies',
    verifyCsrf,
    requireAnyPermission(['returns:policy:manage', 'returns:manage']),
    asyncHandler(returnController.createPolicy),
  );
  router.patch(
    '/returns/policies/:policyId',
    verifyCsrf,
    requireAnyPermission(['returns:policy:manage', 'returns:manage']),
    asyncHandler(returnController.updatePolicy),
  );

  // Return Queue & Lifecycle
  router.get(
    '/returns',
    requireAnyPermission(['returns:review', 'returns:manage', 'returns:inspect']),
    asyncHandler(returnController.listAdminReturns),
  );
  router.get(
    '/returns/:id',
    requireAnyPermission(['returns:review', 'returns:manage', 'returns:inspect']),
    asyncHandler(returnController.getAdminReturn),
  );
  router.patch(
    '/returns/:id/approve',
    verifyCsrf,
    requireAnyPermission(['returns:approve', 'returns:manage', 'returns:review']),
    asyncHandler(returnController.approveAdminReturn),
  );
  router.patch(
    '/returns/:id/reject',
    verifyCsrf,
    requireAnyPermission(['returns:reject', 'returns:manage', 'returns:review']),
    asyncHandler(returnController.rejectAdminReturn),
  );
  router.patch(
    '/returns/:id/status',
    verifyCsrf,
    requireAnyPermission(['returns:manage', 'returns:review', 'returns:inspect']),
    asyncHandler(returnController.updateAdminReturnStatus),
  );
  router.post(
    '/returns/:id/inspection',
    verifyCsrf,
    requireAnyPermission(['returns:inspect', 'returns:manage', 'returns:review']),
    handleReturnEvidenceUpload,
    asyncHandler(returnController.recordInspection),
  );
  router.post(
    '/returns/:id/notes',
    verifyCsrf,
    requireAnyPermission(['returns:review', 'returns:manage', 'returns:inspect']),
    asyncHandler(returnController.addAdminNote),
  );
  router.get(
    '/returns/:id/attachments/:attachmentId',
    requireAnyPermission(['returns:review', 'returns:manage', 'returns:inspect']),
    asyncHandler(returnController.downloadAdminAttachment),
  );

  return router;
}
