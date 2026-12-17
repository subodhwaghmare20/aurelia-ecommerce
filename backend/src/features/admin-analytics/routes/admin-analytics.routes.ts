import { Router } from 'express';
import {
  requireAllPermissions,
  requirePermission,
} from '../../../authorization/middlewares/authorize-permission.middleware';
import { asyncHandler } from '../../../utils/async-handler.util';
import { adminAnalyticsController } from '../controllers/admin-analytics.controller';

export function createAdminAnalyticsRouter(): Router {
  const router = Router();

  // Dashboard Summary (Module 15)
  router.get(
    '/dashboard/summary',
    requirePermission('dashboard:read'),
    asyncHandler(adminAnalyticsController.getDashboardSummary),
  );

  // Analytics Endpoints
  router.get(
    '/analytics/revenue',
    requireAllPermissions(['analytics:read', 'payments:read']),
    asyncHandler(adminAnalyticsController.getRevenueAnalytics),
  );
  router.get(
    '/analytics/orders',
    requireAllPermissions(['analytics:read', 'orders:read']),
    asyncHandler(adminAnalyticsController.getOrderAnalytics),
  );
  router.get(
    '/analytics/products',
    requireAllPermissions(['analytics:read', 'products:read']),
    asyncHandler(adminAnalyticsController.getProductAnalytics),
  );
  router.get(
    '/analytics/customers',
    requireAllPermissions(['analytics:read', 'customers:read']),
    asyncHandler(adminAnalyticsController.getCustomerAnalytics),
  );
  router.get(
    '/analytics/inventory',
    requireAllPermissions(['analytics:read', 'inventory:read']),
    asyncHandler(adminAnalyticsController.getInventoryAnalytics),
  );
  router.get(
    '/analytics/payments',
    requireAllPermissions(['analytics:read', 'payments:read']),
    asyncHandler(adminAnalyticsController.getPaymentAnalytics),
  );
  router.get(
    '/analytics/reviews',
    requireAllPermissions(['analytics:read', 'reviews:read']),
    asyncHandler(adminAnalyticsController.getReviewAnalytics),
  );

  // Structured Reports (GET /reports/sales, /orders, /products, /customers, /payments)
  router.get(
    '/reports/sales',
    requireAllPermissions(['reports:read', 'payments:read']),
    asyncHandler((req, res, next) => adminAnalyticsController.getReport(req, res, next, 'sales')),
  );
  router.get(
    '/reports/orders',
    requireAllPermissions(['reports:read', 'orders:read']),
    asyncHandler((req, res, next) => adminAnalyticsController.getReport(req, res, next, 'orders')),
  );
  router.get(
    '/reports/products',
    requireAllPermissions(['reports:read', 'products:read']),
    asyncHandler((req, res, next) =>
      adminAnalyticsController.getReport(req, res, next, 'products'),
    ),
  );
  router.get(
    '/reports/customers',
    requireAllPermissions(['reports:read', 'customers:read']),
    asyncHandler((req, res, next) =>
      adminAnalyticsController.getReport(req, res, next, 'customers'),
    ),
  );
  router.get(
    '/reports/payments',
    requireAllPermissions(['reports:read', 'payments:read']),
    asyncHandler((req, res, next) =>
      adminAnalyticsController.getReport(req, res, next, 'payments'),
    ),
  );

  // Safe Streaming CSV Report Export (enforces reports:read + reports:export + resource perm in controller)
  router.get(
    '/reports/:reportType/export',
    requireAllPermissions(['reports:read', 'reports:export']),
    asyncHandler(adminAnalyticsController.exportReportCsv),
  );

  return router;
}
