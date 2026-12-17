import express, { Router } from 'express';
import { asyncHandler } from '../../../utils/async-handler.util';
import { adminShipmentController } from '../../admin-orders/controllers/admin-shipment.controller';
import { refundController } from '../../refunds/controllers/refund.controller';
import { webhookController } from '../controllers/webhook.controller';
import { notificationController } from '../../notifications/controllers/notification.controller';

export function createWebhookRouter(): Router {
  const router = Router();

  router.post(
    '/razorpay',
    express.raw({ type: 'application/json', limit: '256kb' }),
    asyncHandler(webhookController.handleRazorpayWebhook),
  );

  router.post(
    '/shipping/:provider',
    express.raw({ type: 'application/json', limit: '256kb' }),
    asyncHandler(adminShipmentController.handleShippingWebhook),
  );

  router.post(
    '/refunds/:provider',
    express.raw({ type: 'application/json', limit: '256kb' }),
    asyncHandler(refundController.handleRefundWebhook),
  );

  router.post(
    '/email/:provider',
    express.raw({ type: 'application/json', limit: '256kb' }),
    asyncHandler(notificationController.handleEmailWebhook),
  );

  return router;
}
