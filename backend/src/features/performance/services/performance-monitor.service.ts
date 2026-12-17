import { envConfig } from '../../../config/env.config';
import {
  publicCatalogCache,
  type PublicCacheStatsDto,
} from '../../seo/services/public-catalog-cache.service';

export type WebVitalName = 'LCP' | 'INP' | 'CLS' | 'FCP' | 'TTFB';

interface RouteBucketState {
  count: number;
  errorCount: number;
  totalDurationMs: number;
  maxDurationMs: number;
  samples: number[];
}

export interface SlowRequestRecordDto {
  readonly method: string;
  readonly routeGroup: string;
  readonly statusCode: number;
  readonly durationMs: number;
  readonly correlationId: string;
  readonly timestamp: string;
}

export interface RouteMetricSummaryDto {
  readonly routeGroup: string;
  readonly count: number;
  readonly errorCount: number;
  readonly avgDurationMs: number;
  readonly p95DurationMs: number;
  readonly maxDurationMs: number;
}

interface WebVitalBucketState {
  count: number;
  sum: number;
  max: number;
  goodCount: number;
  samples: number[];
}

export interface WebVitalSummaryDto {
  readonly metric: WebVitalName;
  readonly count: number;
  readonly avg: number;
  readonly p75: number;
  readonly max: number;
  readonly goodRatioPercent: number;
}

export interface PerformanceMetricsSnapshotDto {
  readonly generatedAt: string;
  readonly uptimeSeconds: number;
  readonly memoryRssMb: number;
  readonly heapUsedMb: number;
  readonly slowRequestThresholdMs: number;
  readonly totalRequests: number;
  readonly totalServerErrors: number;
  readonly errorRatePercent: number;
  readonly routeMetrics: readonly RouteMetricSummaryDto[];
  readonly slowRequests: readonly SlowRequestRecordDto[];
  readonly cache: PublicCacheStatsDto;
  readonly webVitals: readonly WebVitalSummaryDto[];
}

const MAX_SAMPLES_PER_BUCKET = 200;
const MAX_SLOW_REQUESTS = 30;
const MAX_ROUTE_BUCKETS = 80;

const GOOD_VITAL_THRESHOLDS: Readonly<Record<WebVitalName, number>> = {
  LCP: 2500,
  INP: 200,
  CLS: 0.1,
  FCP: 1800,
  TTFB: 800,
};

function normalizeRouteGroup(rawOriginalUrl: string): string {
  const pathOnly = rawOriginalUrl.split('?')[0] ?? '/';
  return pathOnly
    .replace(/\/[a-f0-9]{24}(?=\/|$)/gi, '/:id')
    .replace(/\/slug\/[^/]+/i, '/slug/:slug')
    .replace(/\/products-\d+\.xml$/i, '/products-:page.xml')
    .slice(0, 100);
}

function percentile(values: readonly number[], pct: number): number {
  if (values.length === 0) {
    return 0;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((pct / 100) * sorted.length) - 1));
  return Math.round((sorted[idx] ?? 0) * 100) / 100;
}

export class PerformanceMonitorService {
  private readonly routeBuckets = new Map<string, RouteBucketState>();
  private readonly slowRequests: SlowRequestRecordDto[] = [];
  private readonly vitalBuckets = new Map<WebVitalName, WebVitalBucketState>();
  private totalRequests = 0;
  private totalServerErrors = 0;

  public recordHttpRequest(input: {
    readonly method: string;
    readonly originalUrl: string;
    readonly statusCode: number;
    readonly durationMs: number;
    readonly correlationId: string;
  }): void {
    const routeGroup = `${input.method.toUpperCase()} ${normalizeRouteGroup(input.originalUrl)}`;
    this.totalRequests += 1;
    if (input.statusCode >= 500) {
      this.totalServerErrors += 1;
    }

    let bucket = this.routeBuckets.get(routeGroup);
    if (!bucket) {
      if (this.routeBuckets.size >= MAX_ROUTE_BUCKETS) {
        const oldest = this.routeBuckets.keys().next().value;
        if (oldest) {
          this.routeBuckets.delete(oldest);
        }
      }
      bucket = { count: 0, errorCount: 0, totalDurationMs: 0, maxDurationMs: 0, samples: [] };
      this.routeBuckets.set(routeGroup, bucket);
    }

    const rounded = Math.round(input.durationMs * 100) / 100;
    bucket.count += 1;
    if (input.statusCode >= 500) {
      bucket.errorCount += 1;
    }
    bucket.totalDurationMs += rounded;
    if (rounded > bucket.maxDurationMs) {
      bucket.maxDurationMs = rounded;
    }
    bucket.samples.push(rounded);
    if (bucket.samples.length > MAX_SAMPLES_PER_BUCKET) {
      bucket.samples.shift();
    }

    if (rounded >= envConfig.slowRequestThresholdMs) {
      this.slowRequests.unshift({
        method: input.method.toUpperCase(),
        routeGroup: normalizeRouteGroup(input.originalUrl),
        statusCode: input.statusCode,
        durationMs: rounded,
        correlationId: input.correlationId,
        timestamp: new Date().toISOString(),
      });
      if (this.slowRequests.length > MAX_SLOW_REQUESTS) {
        this.slowRequests.length = MAX_SLOW_REQUESTS;
      }
    }
  }

  public recordWebVital(input: { readonly metric: WebVitalName; readonly value: number }): void {
    let bucket = this.vitalBuckets.get(input.metric);
    if (!bucket) {
      bucket = { count: 0, sum: 0, max: 0, goodCount: 0, samples: [] };
      this.vitalBuckets.set(input.metric, bucket);
    }

    const cleanVal = Math.round(input.value * 1000) / 1000;
    bucket.count += 1;
    bucket.sum += cleanVal;
    if (cleanVal > bucket.max) {
      bucket.max = cleanVal;
    }
    if (cleanVal <= GOOD_VITAL_THRESHOLDS[input.metric]) {
      bucket.goodCount += 1;
    }
    bucket.samples.push(cleanVal);
    if (bucket.samples.length > MAX_SAMPLES_PER_BUCKET) {
      bucket.samples.shift();
    }
  }

  public getMetricsSnapshot(): PerformanceMetricsSnapshotDto {
    const mem = process.memoryUsage();
    const routeMetrics: RouteMetricSummaryDto[] = Array.from(this.routeBuckets.entries())
      .map(([routeGroup, bucket]) => ({
        routeGroup,
        count: bucket.count,
        errorCount: bucket.errorCount,
        avgDurationMs:
          bucket.count > 0 ? Math.round((bucket.totalDurationMs / bucket.count) * 100) / 100 : 0,
        p95DurationMs: percentile(bucket.samples, 95),
        maxDurationMs: bucket.maxDurationMs,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 25);

    const webVitals: WebVitalSummaryDto[] = (['LCP', 'INP', 'CLS', 'FCP', 'TTFB'] as const)
      .map((metric) => {
        const b = this.vitalBuckets.get(metric);
        if (!b || b.count === 0) {
          return null;
        }
        return {
          metric,
          count: b.count,
          avg: Math.round((b.sum / b.count) * 1000) / 1000,
          p75: percentile(b.samples, 75),
          max: b.max,
          goodRatioPercent: Math.round((b.goodCount / b.count) * 1000) / 10,
        };
      })
      .filter((item): item is WebVitalSummaryDto => item !== null);

    return {
      generatedAt: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      memoryRssMb: Math.round((mem.rss / (1024 * 1024)) * 10) / 10,
      heapUsedMb: Math.round((mem.heapUsed / (1024 * 1024)) * 10) / 10,
      slowRequestThresholdMs: envConfig.slowRequestThresholdMs,
      totalRequests: this.totalRequests,
      totalServerErrors: this.totalServerErrors,
      errorRatePercent:
        this.totalRequests > 0
          ? Math.round((this.totalServerErrors / this.totalRequests) * 1000) / 10
          : 0,
      routeMetrics,
      slowRequests: [...this.slowRequests],
      cache: publicCatalogCache.getStats(),
      webVitals,
    };
  }

  public reset(): void {
    this.routeBuckets.clear();
    this.slowRequests.length = 0;
    this.vitalBuckets.clear();
    this.totalRequests = 0;
    this.totalServerErrors = 0;
  }
}

export const performanceMonitorService = new PerformanceMonitorService();
