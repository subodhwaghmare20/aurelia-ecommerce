import { Router } from 'express';
import { asyncHandler } from '../../../utils/async-handler.util';
import { brandController } from '../controllers/brand.controller';

const brandRouter = Router();

brandRouter.get('/', asyncHandler(brandController.listBrands));
brandRouter.get('/slug/:slug', asyncHandler(brandController.getBrandBySlug));
brandRouter.get('/:id/products', asyncHandler(brandController.getBrandProducts));
brandRouter.get('/:id', asyncHandler(brandController.getBrandById));

export { brandRouter };
