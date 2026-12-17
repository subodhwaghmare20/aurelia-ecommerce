import { envConfig } from '../../../config/env.config';
import type { OrderFulfillmentStatus } from '../../orders/types/order.types';
import type { PaymentStatus } from '../../payments/types/payment.types';

/**
 * Backend-owned accounting, status, threshold, cache, and export rules for
 * Admin Dashboard, Analytics, and Reporting (Module 15).
 */

export const ANALYTICS_BUSINESS_TIMEZONE = envConfig.businessTimezone;
export const ANALYTICS_CACHE_TTL_MS = envConfig.analyticsCacheTtlMs;
export const ANALYTICS_MAX_RANGE_DAYS = envConfig.analyticsMaxRangeDays;
export const ANALYTICS_DEFAULT_LOW_STOCK_THRESHOLD = envConfig.analyticsLowStockThreshold;
export const ANALYTICS_MAX_EXPORT_ROWS = 5000;
export const ANALYTICS_CSV_BATCH_SIZE = 250;
export const ANALYTICS_EXCLUDE_TEST_PAYMENTS_DEFAULT = envConfig.analyticsExcludeTestPayments;
export const ANALYTICS_CURRENCY = 'INR';

/**
 * Payment statuses representing verified funds collected from customers.
 * Failed, cancelled, expired, created, and pending payments are never included in revenue.
 */
export const QUALIFYING_REVENUE_PAYMENT_STATUSES: readonly PaymentStatus[] = [
  'captured',
  'partially_refunded',
  'refunded',
];

export const ACTIVE_REVENUE_PAYMENT_STATUSES: readonly PaymentStatus[] = [
  'captured',
  'partially_refunded',
];

export const COMPLETED_ORDER_STATUSES: readonly OrderFulfillmentStatus[] = [
  'confirmed',
  'processing',
  'packed',
  'shipped',
  'out_for_delivery',
  'delivered',
];

export const OPEN_PROCESSING_ORDER_STATUSES: readonly OrderFulfillmentStatus[] = [
  'pending_confirmation',
  'confirmed',
  'processing',
  'packed',
  'shipped',
  'out_for_delivery',
];

export const CANCELLED_OR_RETURNED_ORDER_STATUSES: readonly OrderFulfillmentStatus[] = [
  'cancelled',
  'returned',
];

export const PENDING_FULFILLMENT_QUEUE_STATUSES: readonly OrderFulfillmentStatus[] = [
  'pending_confirmation',
  'confirmed',
  'processing',
  'packed',
];

export const EXPORT_WARNING_ROW_THRESHOLD = 2000;
