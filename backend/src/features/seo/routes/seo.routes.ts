import { Router } from 'express';
import { buildLimiter } from '../../../middlewares/security.middleware';
import { asyncHandler } from '../../../utils/async-handler.util';
import { seoController } from '../controllers/seo.controller';

export function createSeoApiRouter(): Router {
  const router = Router();
  const vitalsLimiter = buildLimiter(60 * 1000, 120, 'Telemetry rate limit exceeded.');

  router.get('/robots.txt', seoController.getRobotsTxt);
  router.get('/sitemap.xml', asyncHandler(seoController.getSitemapIndex));
  router.get('/sitemaps/:segment', asyncHandler(seoController.getSitemapSegment));
  router.post('/vitals', vitalsLimiter, seoController.ingestWebVital);

  return router;
}
