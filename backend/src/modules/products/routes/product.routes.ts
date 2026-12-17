import { Router } from 'express';
import { createComparisonRouter } from '../../../features/comparison/routes/comparison.routes';
import { createProductReviewRouter } from '../../../features/reviews/routes/product-review.routes';
import { asyncHandler } from '../../../utils/async-handler.util';
import { searchController } from '../../search/controllers/search.controller';
import { productController } from '../controllers/product.controller';

const productRouter = Router();

productRouter.use('/compare', createComparisonRouter());
productRouter.get('/', asyncHandler(productController.listProducts));
productRouter.get('/filter-options', asyncHandler(searchController.getFilterOptions));
productRouter.get('/featured', asyncHandler(productController.getFeatured));
productRouter.get('/trending', asyncHandler(productController.getTrending));
productRouter.get('/best-sellers', asyncHandler(productController.getBestSellers));
productRouter.get('/new-arrivals', asyncHandler(productController.getNewArrivals));
productRouter.get('/slug/:slug', asyncHandler(productController.getProductBySlug));
productRouter.get('/related/:productId', asyncHandler(productController.getRelatedProducts));
productRouter.use('/:productId', createProductReviewRouter());
productRouter.get('/:id', asyncHandler(productController.getProductById));

export { productRouter };
