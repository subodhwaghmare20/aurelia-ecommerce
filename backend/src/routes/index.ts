import { Router } from 'express';
import { createAdminRouter } from '../modules/admin/routes/admin.routes';
import { createAuthRouter } from '../modules/auth/routes/auth.routes';
import { brandRouter } from '../modules/brands/routes/brand.routes';
import { categoryRouter } from '../modules/categories/routes/category.routes';
import { productRouter } from '../modules/products/routes/product.routes';
import { searchRouter } from '../modules/search/routes/search.routes';
import { createUserRouter } from '../modules/users/routes/user.routes';
import { createCartRouter } from '../features/cart/routes/cart.routes';
import { createCheckoutRouter } from '../features/checkout/routes/checkout.routes';
import { createOrderRouter } from '../features/orders/routes/order.routes';
import { createPaymentRouter } from '../features/payments/routes/payment.routes';
import {
  createPublicCouponRouter,
  createPublicPromotionRouter,
} from '../features/promotions/routes/promotion.routes';
import { createRefundRouter } from '../features/refunds/routes/refund.routes';
import { createReturnRouter } from '../features/returns/routes/return.routes';
import { createSupportRouter } from '../features/support/routes/support.routes';
import { createQuestionRouter } from '../features/reviews/routes/question.routes';
import { createReviewRouter } from '../features/reviews/routes/review.routes';
import { createNotificationRouter } from '../features/notifications/routes/notification.routes';
import { createSeoApiRouter } from '../features/seo/routes/seo.routes';
import { healthRouter } from './health.routes';

export function createApiRouter(): Router {
  const router = Router();

  router.use('/health', healthRouter);
  router.use('/categories', categoryRouter);
  router.use('/brands', brandRouter);
  router.use('/products', productRouter);
  router.use('/search', searchRouter);
  router.use('/auth', createAuthRouter());
  router.use('/users', createUserRouter());
  router.use('/admin', createAdminRouter());
  router.use('/cart', createCartRouter());
  router.use('/checkout', createCheckoutRouter());
  router.use('/orders', createOrderRouter());
  router.use('/payments', createPaymentRouter());
  router.use('/promotions', createPublicPromotionRouter());
  router.use('/coupons', createPublicCouponRouter());
  router.use('/support', createSupportRouter());
  router.use('/returns', createReturnRouter());
  router.use('/refunds', createRefundRouter());
  router.use('/reviews', createReviewRouter());
  router.use('/questions', createQuestionRouter());
  router.use('/notifications', createNotificationRouter());
  router.use('/seo', createSeoApiRouter());

  return router;
}

export const apiRouter = createApiRouter();
