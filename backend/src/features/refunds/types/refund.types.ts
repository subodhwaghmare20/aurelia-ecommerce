import type { PaginationMeta } from '../../../utils/pagination.util';
import type { PaymentProviderName } from '../../payments/types/payment.types';

export const REFUND_STATUSES = [
  'requested',
  'pending',
  'processing',
  'succeeded',
  'failed',
  'cancelled',
] as const;

export type RefundStatus = (typeof REFUND_STATUSES)[number];

export const REFUND_ACTIVE_RESERVATION_STATUSES: readonly RefundStatus[] = [
  'requested',
  'pending',
  'processing',
  'succeeded',
];

export const REFUND_STATUS_TRANSITIONS: Readonly<Record<RefundStatus, readonly RefundStatus[]>> = {
  requested: ['pending', 'processing', 'succeeded', 'failed', 'cancelled'],
  pending: ['processing', 'succeeded', 'failed', 'cancelled'],
  processing: ['succeeded', 'failed'],
  succeeded: [],
  failed: ['pending', 'processing', 'succeeded', 'cancelled'],
  cancelled: [],
};

export function canTransitionRefundStatus(from: RefundStatus, to: RefundStatus): boolean {
  if (from === to) {
    return false;
  }
  return REFUND_STATUS_TRANSITIONS[from].includes(to);
}

export interface RefundBreakdownDto {
  readonly merchandisePaise: number;
  readonly taxPaise: number;
  readonly shippingPaise: number;
  readonly deductionPaise: number;
  readonly totalRefundPaise: number;
  readonly couponDispositionNote: string;
}

export interface RefundDto {
  readonly id: string;
  readonly refundReference: string;
  readonly orderId: string;
  readonly orderNumber: string;
  readonly paymentId: string;
  readonly returnRequestId: string | null;
  readonly cancellationRequestId: string | null;
  readonly customerId: string;
  readonly customerName?: string;
  readonly customerEmail?: string;
  readonly amountPaise: number;
  readonly amount: number;
  readonly currency: string;
  readonly reason: string;
  readonly refundMethod: 'original_payment_method';
  readonly provider: PaymentProviderName;
  readonly providerRefundId: string | null;
  readonly status: RefundStatus;
  readonly breakdown: RefundBreakdownDto;
  readonly failureReason: string | null;
  readonly retryCount: number;
  readonly initiatedBy: string | null;
  readonly completedAt: string | null;
  readonly failedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface AdminRefundsSummaryDto {
  readonly totalRefunds: number;
  readonly pendingRefunds: number;
  readonly succeededRefunds: number;
  readonly failedRefunds: number;
  readonly totalRefundedAmountPaise: number;
  readonly totalRefundedAmount: number;
}

export interface AdminRefundsListResponseDto {
  readonly refunds: readonly RefundDto[];
  readonly pagination: PaginationMeta;
  readonly summary: AdminRefundsSummaryDto;
}

export interface CustomerRefundsListResponseDto {
  readonly refunds: readonly RefundDto[];
  readonly pagination: PaginationMeta;
}
