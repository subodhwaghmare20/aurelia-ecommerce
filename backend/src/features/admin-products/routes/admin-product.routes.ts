import { Router } from 'express';
import { requireAnyPermission } from '../../../authorization/middlewares/authorize-permission.middleware';
import {
  createAdminProductRateLimiters,
  verifyCsrf,
} from '../../../middlewares/security.middleware';
import { asyncHandler } from '../../../utils/async-handler.util';
import {
  adminProductController,
  handleProductImagesUpload,
  handleSingleProductImageReplace,
} from '../controllers/admin-product.controller';

export function createAdminProductsRouter(): Router {
  const router = Router();
  const { productWriteLimiter, productImageUploadLimiter } = createAdminProductRateLimiters();

  // Read & Filter Catalog
  router.get(
    '/products',
    requireAnyPermission(['products:read', 'products:manage']),
    asyncHandler(adminProductController.listProducts),
  );
  router.get(
    '/products/:productId',
    requireAnyPermission(['products:read', 'products:manage']),
    asyncHandler(adminProductController.getProductById),
  );

  // Bulk operations (must register before /:productId parameterized routes)
  router.patch(
    '/products/bulk',
    productWriteLimiter,
    verifyCsrf,
    requireAnyPermission([
      'products:publish',
      'products:archive',
      'products:delete',
      'products:manage',
    ]),
    asyncHandler(adminProductController.bulkAction),
  );

  // Create, Edit, Status, Duplicate, Delete
  router.post(
    '/products',
    productWriteLimiter,
    verifyCsrf,
    requireAnyPermission(['products:create', 'products:manage']),
    asyncHandler(adminProductController.createProduct),
  );
  router.patch(
    '/products/:productId',
    productWriteLimiter,
    verifyCsrf,
    requireAnyPermission(['products:update', 'products:manage']),
    asyncHandler(adminProductController.updateProduct),
  );
  router.patch(
    '/products/:productId/status',
    productWriteLimiter,
    verifyCsrf,
    requireAnyPermission([
      'products:publish',
      'products:archive',
      'products:update',
      'products:manage',
    ]),
    asyncHandler(adminProductController.updateProductStatus),
  );
  router.post(
    '/products/:productId/duplicate',
    productWriteLimiter,
    verifyCsrf,
    requireAnyPermission(['products:create', 'products:manage']),
    asyncHandler(adminProductController.duplicateProduct),
  );
  router.delete(
    '/products/:productId',
    productWriteLimiter,
    verifyCsrf,
    requireAnyPermission(['products:delete', 'products:manage']),
    asyncHandler(adminProductController.deleteProduct),
  );

  // Product Image Management
  router.post(
    '/products/:productId/images',
    productImageUploadLimiter,
    verifyCsrf,
    requireAnyPermission(['products:manage_images', 'products:manage']),
    handleProductImagesUpload,
    asyncHandler(adminProductController.uploadImages),
  );
  router.patch(
    '/products/:productId/images/reorder',
    productWriteLimiter,
    verifyCsrf,
    requireAnyPermission(['products:manage_images', 'products:manage']),
    asyncHandler(adminProductController.reorderImages),
  );
  router.patch(
    '/products/:productId/images/:imageId/primary',
    productWriteLimiter,
    verifyCsrf,
    requireAnyPermission(['products:manage_images', 'products:manage']),
    asyncHandler(adminProductController.setPrimaryImage),
  );
  router.patch(
    '/products/:productId/images/:imageId',
    productImageUploadLimiter,
    verifyCsrf,
    requireAnyPermission(['products:manage_images', 'products:manage']),
    handleSingleProductImageReplace,
    asyncHandler(adminProductController.updateImage),
  );
  router.delete(
    '/products/:productId/images/:imageId',
    productWriteLimiter,
    verifyCsrf,
    requireAnyPermission(['products:manage_images', 'products:manage']),
    asyncHandler(adminProductController.deleteImage),
  );

  return router;
}
