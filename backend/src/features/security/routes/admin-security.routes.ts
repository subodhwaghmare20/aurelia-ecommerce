import { Router } from 'express';
import { requirePermission } from '../../../authorization/middlewares/authorize-permission.middleware';
import { requireRole } from '../../../authorization/middlewares/authorize-role.middleware';
import { verifyCsrf } from '../../../middlewares/security.middleware';
import { asyncHandler } from '../../../utils/async-handler.util';
import { securityController } from '../controllers/security.controller';

export function createAdminSecurityRouter(): Router {
  const router = Router();

  // Super-admin tamper-evident Audit Log Explorer & Chain Integrity Verification
  router.get(
    '/audit-logs',
    requireRole('super_admin'),
    requirePermission('audit-logs:read'),
    asyncHandler(securityController.listAuditLogs),
  );
  router.get(
    '/audit-logs/verify-integrity',
    requireRole('super_admin'),
    requirePermission('audit-logs:read'),
    asyncHandler(securityController.verifyAuditIntegrity),
  );
  router.get(
    '/audit-logs/:id',
    requireRole('super_admin'),
    requirePermission('audit-logs:read'),
    asyncHandler(securityController.getAuditLogById),
  );

  // Admin & Super-Admin Security Overview, Trends & Suspicious Activity Events
  router.get(
    '/security/overview',
    requirePermission('security:events:read'),
    asyncHandler(securityController.getOverview),
  );
  router.get(
    '/security/trends',
    requirePermission('security:events:read'),
    asyncHandler(securityController.getTrends),
  );
  router.get(
    '/security/events',
    requirePermission('security:events:read'),
    asyncHandler(securityController.listSecurityEvents),
  );
  router.get(
    '/security/events/:id',
    requirePermission('security:events:read'),
    asyncHandler(securityController.getSecurityEventById),
  );
  router.patch(
    '/security/events/:id/status',
    verifyCsrf,
    requirePermission('security:events:manage'),
    asyncHandler(securityController.updateSecurityEventStatus),
  );
  router.post(
    '/security/events/:id/notes',
    verifyCsrf,
    requirePermission('security:events:manage'),
    asyncHandler(securityController.addSecurityEventNote),
  );

  // Session inspection (admin & super_admin) & governance revocation (super_admin)
  router.get(
    '/security/sessions',
    requirePermission('security:sessions:read'),
    asyncHandler(securityController.listAdminSessions),
  );
  router.delete(
    '/security/sessions/:id',
    verifyCsrf,
    requireRole('super_admin'),
    requirePermission('security:sessions:revoke'),
    asyncHandler(securityController.revokeAdminSession),
  );

  // Read-only environment security settings posture (super_admin only)
  router.get(
    '/security/settings',
    requireRole('super_admin'),
    requirePermission('security:settings:read'),
    securityController.getSecuritySettingsSummary,
  );

  return router;
}
