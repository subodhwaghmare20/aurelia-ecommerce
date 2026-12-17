import mongoose from 'mongoose';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import {
  ANALYTICS_DEFAULT_LOW_STOCK_THRESHOLD,
  ANALYTICS_EXCLUDE_TEST_PAYMENTS_DEFAULT,
  ANALYTICS_MAX_EXPORT_ROWS,
} from '../config/analytics-rules.config';
import type {
  AnalyticsGranularity,
  DateRangePreset,
  ReportSortOrder,
  ReportType,
  ResolvedDateRange,
} from '../types/analytics.types';
import { resolveDateRange } from '../utils/date-range.util';

const ALLOWED_PRESETS: readonly DateRangePreset[] = [
  'today',
  'yesterday',
  '7d',
  '30d',
  'this_month',
  'last_month',
  'this_year',
  'custom',
];

const ALLOWED_GRANULARITIES: readonly AnalyticsGranularity[] = ['hour', 'day', 'month'];

const ALLOWED_REPORT_TYPES: readonly ReportType[] = [
  'sales',
  'orders',
  'products',
  'customers',
  'payments',
];

export interface AnalyticsQueryOptions {
  readonly range: ResolvedDateRange;
  readonly includeTestPayments: boolean;
  readonly lowStockThreshold: number;
  readonly bypassCache: boolean;
  readonly categoryId: string | null;
  readonly brandId: string | null;
}

export interface ReportQueryOptions extends AnalyticsQueryOptions {
  readonly reportType: ReportType;
  readonly page: number;
  readonly limit: number;
  readonly sortBy: string;
  readonly sortOrder: ReportSortOrder;
  readonly status: string | null;
  readonly paymentMethod: string | null;
  readonly search: string | null;
  readonly maxExportRows: number;
}

function asOptionalString(value: unknown): string | undefined {
  if (
    value === undefined ||
    value === null ||
    (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean')
  ) {
    return undefined;
  }
  const str = String(value).trim();
  return str.length > 0 ? str : undefined;
}

function parseBooleanFlag(value: unknown, defaultValue: boolean, field: string): boolean {
  const raw = asOptionalString(value);
  if (!raw) {
    return defaultValue;
  }
  const normalized = raw.toLowerCase();
  if (normalized === 'true' || normalized === '1') {
    return true;
  }
  if (normalized === 'false' || normalized === '0') {
    return false;
  }
  throw new ApiError(HTTP_STATUS.BAD_REQUEST, `Invalid boolean flag "${field}".`, [
    { field, message: 'Expected "true" or "false"' },
  ]);
}

function parseOptionalObjectId(value: unknown, field: string): string | null {
  const raw = asOptionalString(value);
  if (!raw) {
    return null;
  }
  if (!mongoose.isValidObjectId(raw)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, `Invalid identifier for "${field}".`, [
      { field, message: 'Must be a valid ObjectId' },
    ]);
  }
  return raw;
}

function parsePositiveInt(
  value: unknown,
  defaultValue: number,
  min: number,
  max: number,
  field: string,
): number {
  const raw = asOptionalString(value);
  if (!raw) {
    return defaultValue;
  }
  const num = Number(raw);
  if (!Number.isInteger(num) || num < min || num > max) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `Query parameter "${field}" must be an integer between ${min} and ${max}.`,
      [{ field, message: `Must be an integer between ${min} and ${max}` }],
    );
  }
  return num;
}

export function parseAnalyticsQuery(query: Record<string, unknown>): AnalyticsQueryOptions {
  const rawPreset = asOptionalString(query['preset']);
  let preset: DateRangePreset | undefined;
  if (rawPreset) {
    if (!ALLOWED_PRESETS.includes(rawPreset as DateRangePreset)) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, `Invalid date range preset "${rawPreset}".`, [
        { field: 'preset', message: `Allowed values: ${ALLOWED_PRESETS.join(', ')}` },
      ]);
    }
    preset = rawPreset as DateRangePreset;
  }

  const rawGranularity = asOptionalString(query['granularity']);
  let granularity: AnalyticsGranularity | undefined;
  if (rawGranularity) {
    if (!ALLOWED_GRANULARITIES.includes(rawGranularity as AnalyticsGranularity)) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, `Invalid granularity "${rawGranularity}".`, [
        { field: 'granularity', message: `Allowed values: ${ALLOWED_GRANULARITIES.join(', ')}` },
      ]);
    }
    granularity = rawGranularity as AnalyticsGranularity;
  }

  const startDate = asOptionalString(query['startDate']);
  const endDate = asOptionalString(query['endDate']);
  const timezone = asOptionalString(query['timezone']);

  const range = resolveDateRange({
    preset,
    startDate,
    endDate,
    granularity,
    timezone,
  });

  const includeTestDefault = !ANALYTICS_EXCLUDE_TEST_PAYMENTS_DEFAULT;
  const includeTestPayments = parseBooleanFlag(
    query['includeTest'],
    includeTestDefault,
    'includeTest',
  );

  const lowStockThreshold = parsePositiveInt(
    query['lowStockThreshold'],
    ANALYTICS_DEFAULT_LOW_STOCK_THRESHOLD,
    1,
    100,
    'lowStockThreshold',
  );

  const bypassCache = parseBooleanFlag(query['refresh'], false, 'refresh');
  const categoryId = parseOptionalObjectId(query['categoryId'], 'categoryId');
  const brandId = parseOptionalObjectId(query['brandId'], 'brandId');

  return {
    range,
    includeTestPayments,
    lowStockThreshold,
    bypassCache,
    categoryId,
    brandId,
  };
}

const REPORT_ALLOWED_SORTS: Readonly<Record<ReportType, readonly string[]>> = {
  sales: ['bucket', 'grossRevenue', 'netRevenue', 'ordersCount', 'refundedAmount'],
  orders: ['createdAt', 'grandTotal', 'orderNumber', 'fulfillmentStatus'],
  products: ['revenue', 'unitsSold', 'name', 'stockCount', 'ratingAverage'],
  customers: ['createdAt', 'totalSpent', 'orderCount', 'name'],
  payments: ['createdAt', 'amount', 'status'],
};

const REPORT_DEFAULT_SORTS: Readonly<Record<ReportType, string>> = {
  sales: 'bucket',
  orders: 'createdAt',
  products: 'revenue',
  customers: 'totalSpent',
  payments: 'createdAt',
};

export function parseReportType(rawType: unknown): ReportType {
  const normalized = asOptionalString(rawType)?.toLowerCase();
  if (!normalized || !ALLOWED_REPORT_TYPES.includes(normalized as ReportType)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, `Unsupported report type "${normalized ?? ''}".`, [
      {
        field: 'reportType',
        message: `Allowed report types: ${ALLOWED_REPORT_TYPES.join(', ')}`,
      },
    ]);
  }
  return normalized as ReportType;
}

export function parseReportQuery(
  rawType: unknown,
  query: Record<string, unknown>,
): ReportQueryOptions {
  const reportType = parseReportType(rawType);
  const base = parseAnalyticsQuery(query);
  const page = parsePositiveInt(query['page'], 1, 1, 1000, 'page');
  const limit = parsePositiveInt(query['limit'], 20, 1, 100, 'limit');

  const rawSortBy = asOptionalString(query['sortBy']) ?? REPORT_DEFAULT_SORTS[reportType];
  const allowedSorts = REPORT_ALLOWED_SORTS[reportType];
  if (!allowedSorts.includes(rawSortBy)) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `Invalid sort field "${rawSortBy}" for ${reportType} report.`,
      [{ field: 'sortBy', message: `Allowed values: ${allowedSorts.join(', ')}` }],
    );
  }

  const rawSortOrder = asOptionalString(query['sortOrder'])?.toLowerCase() ?? 'desc';
  if (rawSortOrder !== 'asc' && rawSortOrder !== 'desc') {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, `Invalid sortOrder "${rawSortOrder}".`, [
      { field: 'sortOrder', message: 'Allowed values: asc, desc' },
    ]);
  }

  const status = asOptionalString(query['status']) ?? null;
  const paymentMethod = asOptionalString(query['paymentMethod']) ?? null;
  const search = asOptionalString(query['search']) ?? null;
  if (search && search.length > 80) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Search query cannot exceed 80 characters.', [
      { field: 'search', message: 'Max 80 characters' },
    ]);
  }

  const maxExportRows = parsePositiveInt(
    query['maxRows'],
    ANALYTICS_MAX_EXPORT_ROWS,
    1,
    ANALYTICS_MAX_EXPORT_ROWS,
    'maxRows',
  );

  return {
    ...base,
    reportType,
    page,
    limit,
    sortBy: rawSortBy,
    sortOrder: rawSortOrder,
    status,
    paymentMethod,
    search,
    maxExportRows,
  };
}
