import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { performanceMonitorService } from '../features/performance/services/performance-monitor.service';
import { logger } from '../utils/logger.util';

const LOG_CONTEXT = 'HttpRequest';

export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const startTime = process.hrtime.bigint();
  const existingId = req.get('x-correlation-id') || req.get('x-request-id');
  const correlationId =
    existingId && existingId.trim().length > 0
      ? existingId.trim().slice(0, 64)
      : crypto.randomUUID();
  res.setHeader('X-Correlation-Id', correlationId);

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startTime) / 1_000_000;
    performanceMonitorService.recordHttpRequest({
      method: req.method,
      originalUrl: req.originalUrl,
      statusCode: res.statusCode,
      durationMs,
      correlationId,
    });
    logger.info(
      LOG_CONTEXT,
      `${req.method} ${req.originalUrl} ${res.statusCode} - ${durationMs.toFixed(2)}ms`,
    );
  });

  next();
}
