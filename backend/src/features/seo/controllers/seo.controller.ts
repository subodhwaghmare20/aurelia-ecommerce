import type { Request, Response } from 'express';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import { sendSuccessResponse } from '../../../utils/api-response.util';
import {
  performanceMonitorService,
  type WebVitalName,
} from '../../performance/services/performance-monitor.service';
import { seoSitemapService } from '../services/seo-sitemap.service';

const ALLOWED_WEB_VITALS = new Set<WebVitalName>(['LCP', 'INP', 'CLS', 'FCP', 'TTFB']);

function resolveRequestOrigin(req: Request): string | undefined {
  const host = req.get('x-forwarded-host') || req.get('host');
  if (!host) {
    return undefined;
  }
  const protoHeader = (req.get('x-forwarded-proto') || req.protocol || 'http')
    .split(',')[0]
    ?.trim()
    .toLowerCase();
  const scheme = protoHeader === 'https' ? 'https' : 'http';
  return `${scheme}://${host}`;
}

export class SeoController {
  public readonly getRobotsTxt = (req: Request, res: Response): void => {
    const content = seoSitemapService.getRobotsTxt(resolveRequestOrigin(req));
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
    res.status(HTTP_STATUS.OK).send(content);
  };

  public readonly getSitemapIndex = async (req: Request, res: Response): Promise<void> => {
    const xml = await seoSitemapService.getSitemapIndexXml(resolveRequestOrigin(req));
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
    res.status(HTTP_STATUS.OK).send(xml);
  };

  public readonly getSitemapSegment = async (req: Request, res: Response): Promise<void> => {
    const segment = req.params['segment'];
    if (typeof segment !== 'string' || !segment.trim()) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Sitemap segment not found.');
    }

    const xml = await seoSitemapService.getSegmentXml(segment, resolveRequestOrigin(req));
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
    res.status(HTTP_STATUS.OK).send(xml);
  };

  public readonly ingestWebVital = (req: Request, res: Response): void => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const metricRaw = typeof body['metric'] === 'string' ? body['metric'].trim().toUpperCase() : '';
    const valueRaw = typeof body['value'] === 'number' ? body['value'] : Number.NaN;

    if (!ALLOWED_WEB_VITALS.has(metricRaw as WebVitalName)) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Unsupported Web Vital metric name.');
    }
    if (!Number.isFinite(valueRaw) || valueRaw < 0 || valueRaw > 120_000) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid Web Vital measurement value.');
    }

    performanceMonitorService.recordWebVital({
      metric: metricRaw as WebVitalName,
      value: valueRaw,
    });

    sendSuccessResponse(res, { recorded: true }, 'Telemetry recorded', HTTP_STATUS.OK);
  };
}

export const seoController = new SeoController();
