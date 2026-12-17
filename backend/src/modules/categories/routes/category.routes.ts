import { Router } from 'express';
import { asyncHandler } from '../../../utils/async-handler.util';
import { categoryController } from '../controllers/category.controller';

const categoryRouter = Router();

categoryRouter.get('/', asyncHandler(categoryController.listCategories));
categoryRouter.get('/tree', asyncHandler(categoryController.getCategoryTree));
categoryRouter.get('/slug/:slug', asyncHandler(categoryController.getCategoryBySlug));
categoryRouter.get('/:id/products', asyncHandler(categoryController.getCategoryProducts));
categoryRouter.get('/:id', asyncHandler(categoryController.getCategoryById));

export { categoryRouter };
