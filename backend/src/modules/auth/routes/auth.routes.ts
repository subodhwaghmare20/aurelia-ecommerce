import { Router } from 'express';
import {
  requireAuth,
  requireCustomerRole,
  requireEmailVerified,
} from '../../../middlewares/auth.middleware';
import {
  createAuthRateLimiters,
  requireJsonPayload,
  verifyCsrf,
  verifyOriginHeader,
} from '../../../middlewares/security.middleware';
import { asyncHandler } from '../../../utils/async-handler.util';
import { AuthController } from '../controllers/auth.controller';

export function createAuthRouter(): Router {
  const router = Router();
  const controller = new AuthController();
  const limiters = createAuthRateLimiters();

  router.use(verifyOriginHeader);
  router.use(requireJsonPayload);

  router.get('/csrf', controller.issueCsrf);
  router.post('/register', limiters.registerLimiter, asyncHandler(controller.register));
  router.post('/verify-email', asyncHandler(controller.verifyEmail));
  router.post(
    '/resend-verification',
    limiters.resendLimiter,
    asyncHandler(controller.resendVerification),
  );
  router.post('/login', limiters.loginLimiter, asyncHandler(controller.login));
  router.post('/refresh', verifyCsrf, asyncHandler(controller.refresh));
  router.post('/logout', verifyCsrf, asyncHandler(controller.logout));
  router.post(
    '/logout-all',
    verifyCsrf,
    requireAuth,
    requireCustomerRole,
    asyncHandler(controller.logoutAll),
  );
  router.post(
    '/forgot-password',
    limiters.recoveryLimiter,
    asyncHandler(controller.forgotPassword),
  );
  router.post('/reset-password', limiters.recoveryLimiter, asyncHandler(controller.resetPassword));
  router.post(
    '/change-password',
    verifyCsrf,
    requireAuth,
    requireCustomerRole,
    requireEmailVerified,
    asyncHandler(controller.changePassword),
  );

  return router;
}
