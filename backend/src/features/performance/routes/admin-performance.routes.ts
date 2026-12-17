import { Router } from 'express';
import { requirePermission } from '../../../authorization/middlewares/authorize-permission.middleware';
import { verifyCsrf } from '../../../middlewares/security.middleware';
import { sendSuccessResponse } from '../../../utils/api-response.util';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { publicCatalogCache } from '../../seo/services/public-catalog-cache.service';
import { performanceMonitorService } from '../services/performance-monitor.service';

export function createAdminPerformanceRouter(): Router {
  const router = Router();

  router.get('/performance/metrics', requirePermission('analytics:read'), (_req, res) => {
    sendSuccessResponse(
      res,
      performanceMonitorService.getMetricsSnapshot(),
      'Performance and cache telemetry retrieved successfully',
      HTTP_STATUS.OK,
    );
  });

  router.post(
    '/performance/cache/invalidate',
    verifyCsrf,
    requirePermission('products:manage'),
    (_req, res) => {
      const clearedEntries = publicCatalogCache.invalidateAll();
      sendSuccessResponse(
        res,
        { clearedEntries, cache: publicCatalogCache.getStats() },
        'Public catalog cache invalidated successfully',
        HTTP_STATUS.OK,
      );
    },
  );

  return router;
}
