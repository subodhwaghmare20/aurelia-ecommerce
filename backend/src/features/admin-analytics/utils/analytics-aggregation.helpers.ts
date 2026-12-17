import mongoose, { type PipelineStage } from 'mongoose';
import {
  ANALYTICS_CURRENCY,
  COMPLETED_ORDER_STATUSES,
  QUALIFYING_REVENUE_PAYMENT_STATUSES,
} from '../config/analytics-rules.config';
import type { AccountingRulesMetadataDto, ComparisonMetricDto } from '../types/analytics.types';

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function paiseToRupeesRounded(paise: number): number {
  return round2((paise || 0) / 100);
}

export function buildComparisonMetric(current: number, previous: number): ComparisonMetricDto {
  const safeCurrent = round2(current || 0);
  const safePrevious = round2(previous || 0);
  const delta = round2(safeCurrent - safePrevious);

  let percentageChange: number | null;
  if (safePrevious === 0) {
    percentageChange = safeCurrent === 0 ? 0 : null;
  } else {
    percentageChange = round2((delta / Math.abs(safePrevious)) * 100);
  }

  const trend: 'up' | 'down' | 'flat' = delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat';

  return {
    current: safeCurrent,
    previous: safePrevious,
    delta,
    percentageChange,
    trend,
  };
}

export function buildPaymentEnvironmentFilter(
  includeTestPayments: boolean,
): Record<string, unknown> {
  return includeTestPayments ? {} : { environment: 'live' };
}

export function buildOrderEnvironmentFilterStages(
  includeTestPayments: boolean,
): PipelineStage.FacetPipelineStage[] {
  if (includeTestPayments) {
    return [];
  }

  return [
    {
      $lookup: {
        from: 'payments',
        localField: 'payment',
        foreignField: '_id',
        as: '_envPayment',
      },
    },
    {
      $match: {
        '_envPayment.environment': 'live',
      },
    },
  ];
}

export function buildQualifyingOrderMatch(startDate: Date, endDate: Date): Record<string, unknown> {
  return {
    createdAt: { $gte: startDate, $lte: endDate },
    fulfillmentStatus: { $in: [...COMPLETED_ORDER_STATUSES, 'pending_confirmation'] },
    'paymentSnapshot.status': { $in: [...QUALIFYING_REVENUE_PAYMENT_STATUSES] },
  };
}

export function escapeRegex(raw: string): string {
  return raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function toObjectId(id: string | null): mongoose.Types.ObjectId | null {
  if (!id || !mongoose.isValidObjectId(id)) {
    return null;
  }
  return new mongoose.Types.ObjectId(id);
}

export function buildAccountingRulesMetadata(
  timezone: string,
  includeTestPayments: boolean,
): AccountingRulesMetadataDto {
  return {
    timezone,
    currency: ANALYTICS_CURRENCY,
    environmentScope: includeTestPayments ? 'all_environments' : 'live_only',
    excludeTestPayments: !includeTestPayments,
    grossRevenueRule:
      'Sum of verified payments in captured, partially_refunded, or refunded states ordered by paidAt (fallback createdAt). Failed, cancelled, pending, and expired payments are excluded.',
    netRevenueRule:
      'Gross verified revenue minus refundedAmountMinor across qualifying verified payments within the selected period and environment scope.',
    aovRule:
      'Qualifying paid non-cancelled/non-returned order grandTotal sum divided by qualifying paid order count (0 when count is 0).',
    refundRule:
      'Refunded totals come directly from PaymentModel.refundedAmountMinor on verified transactions.',
    returningCustomerRule:
      'Derived dynamically from distinct customer IDs with >= 2 qualifying non-cancelled paid orders.',
  };
}
