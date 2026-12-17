import { Router } from 'express';
import { requireAnyPermission } from '../../../authorization/middlewares/authorize-permission.middleware';
import { verifyCsrf } from '../../../middlewares/security.middleware';
import { asyncHandler } from '../../../utils/async-handler.util';
import { adminBrandController } from '../controllers/admin-brand.controller';
import {
  adminCategoryController,
  handleCatalogMediaUpload,
} from '../controllers/admin-category.controller';

export function createAdminCatalogRouter(): Router {
  const router = Router();

  // Categories CRUD, Reordering, Media & Archive/Delete
  router.get(
    '/categories',
    requireAnyPermission(['categories:read', 'categories:manage']),
    asyncHandler(adminCategoryController.listCategories),
  );
  router.patch(
    '/categories/reorder',
    verifyCsrf,
    requireAnyPermission(['categories:update', 'categories:manage']),
    asyncHandler(adminCategoryController.reorderCategories),
  );
  router.get(
    '/categories/:categoryId',
    requireAnyPermission(['categories:read', 'categories:manage']),
    asyncHandler(adminCategoryController.getCategoryById),
  );
  router.post(
    '/categories',
    verifyCsrf,
    requireAnyPermission(['categories:create', 'categories:manage']),
    asyncHandler(adminCategoryController.createCategory),
  );
  router.patch(
    '/categories/:categoryId',
    verifyCsrf,
    requireAnyPermission(['categories:update', 'categories:manage']),
    asyncHandler(adminCategoryController.updateCategory),
  );
  router.post(
    '/categories/:categoryId/media',
    verifyCsrf,
    requireAnyPermission(['categories:update', 'categories:manage']),
    handleCatalogMediaUpload,
    asyncHandler(adminCategoryController.uploadMedia),
  );
  router.delete(
    '/categories/:categoryId',
    verifyCsrf,
    requireAnyPermission(['categories:delete', 'categories:manage']),
    asyncHandler(adminCategoryController.deleteCategory),
  );

  // Brands CRUD, Media & Archive/Delete
  router.get(
    '/brands',
    requireAnyPermission(['brands:read', 'brands:manage']),
    asyncHandler(adminBrandController.listBrands),
  );
  router.get(
    '/brands/:brandId',
    requireAnyPermission(['brands:read', 'brands:manage']),
    asyncHandler(adminBrandController.getBrandById),
  );
  router.post(
    '/brands',
    verifyCsrf,
    requireAnyPermission(['brands:create', 'brands:manage']),
    asyncHandler(adminBrandController.createBrand),
  );
  router.patch(
    '/brands/:brandId',
    verifyCsrf,
    requireAnyPermission(['brands:update', 'brands:manage']),
    asyncHandler(adminBrandController.updateBrand),
  );
  router.post(
    '/brands/:brandId/media',
    verifyCsrf,
    requireAnyPermission(['brands:update', 'brands:manage']),
    handleCatalogMediaUpload,
    asyncHandler(adminBrandController.uploadMedia),
  );
  router.delete(
    '/brands/:brandId',
    verifyCsrf,
    requireAnyPermission(['brands:delete', 'brands:manage']),
    asyncHandler(adminBrandController.deleteBrand),
  );

  return router;
}
