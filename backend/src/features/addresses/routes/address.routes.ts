import { Router, type Request } from 'express';
import { requirePermission } from '../../../authorization/middlewares/authorize-permission.middleware';
import { requireOwnership } from '../../../authorization/middlewares/authorize-resource.middleware';
import { requireAuth, type AuthenticatedRequest } from '../../../middlewares/auth.middleware';
import {
  requireJsonPayload,
  verifyCsrf,
  verifyOriginHeader,
} from '../../../middlewares/security.middleware';
import { asyncHandler } from '../../../utils/async-handler.util';
import { addressController } from '../controllers/address.controller';

export function createAddressRouter(): Router {
  const router = Router();
  const resolveSelfId = (req: Request): string => (req as AuthenticatedRequest).auth?.user.id ?? '';

  router.use(verifyOriginHeader);
  router.use(requireJsonPayload);
  router.use(requireAuth);
  router.use(requireOwnership(resolveSelfId));

  router.get(
    '/',
    requirePermission('profile:read:own'),
    asyncHandler(addressController.listAddresses),
  );
  router.post(
    '/',
    verifyCsrf,
    requirePermission('profile:update:own'),
    asyncHandler(addressController.createAddress),
  );
  router.get(
    '/:addressId',
    requirePermission('profile:read:own'),
    asyncHandler(addressController.getAddress),
  );
  router.patch(
    '/:addressId',
    verifyCsrf,
    requirePermission('profile:update:own'),
    asyncHandler(addressController.updateAddress),
  );
  router.patch(
    '/:addressId/default',
    verifyCsrf,
    requirePermission('profile:update:own'),
    asyncHandler(addressController.setDefault),
  );
  router.delete(
    '/:addressId',
    verifyCsrf,
    requirePermission('profile:update:own'),
    asyncHandler(addressController.deleteAddress),
  );

  return router;
}
