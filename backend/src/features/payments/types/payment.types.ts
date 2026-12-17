import type { PaginationMeta } from '../../../utils/pagination.util';

export type PaymentProviderName = 'razorpay';
export type PaymentEnvironment = 'test' | 'live';

export type PaymentStatus =
  | 'created'
  | 'pending'
  | 'authorized'
  | 'captured'
  | 'failed'
  | 'cancelled'
  | 'expired'
  | 'refunded'
  | 'partially_refunded';

export type VerificationStatus = 'unverified' | 'verified' | 'failed';

export type PaymentEventProcessingStatus =
  'received' | 'processed' | 'failed' | 'ignored_duplicate';

export const PAYMENT_STATUS_TRANSITIONS: Readonly<Record<PaymentStatus, readonly PaymentStatus[]>> =
  {
    created: ['pending', 'failed', 'cancelled', 'expired'],
    pending: ['authorized', 'captured', 'failed', 'cancelled', 'expired'],
    authorized: ['captured', 'failed', 'cancelled', 'expired'],
    captured: ['partially_refunded', 'refunded'],
    partially_refunded: ['partially_refunded', 'refunded'],
    failed: [],
    cancelled: [],
    expired: [],
    refunded: [],
  };

export function canTransitionPaymentStatus(from: PaymentStatus, to: PaymentStatus): boolean {
  if (from === to) {
    return true;
  }
  return PAYMENT_STATUS_TRANSITIONS[from].includes(to);
}

export interface PaymentRefundRecordDto {
  readonly refundId: string;
  readonly amountMinor: number;
  readonly status: string;
  readonly reason: string | null;
  readonly createdAt: string;
}

export interface PublicPaymentDto {
  readonly id: string;
  readonly paymentReference: string;
  readonly checkoutSessionId: string;
  readonly checkoutReference: string;
  readonly provider: PaymentProviderName;
  readonly environment: PaymentEnvironment;
  readonly providerOrderId: string;
  readonly providerPaymentId: string | null;
  readonly providerMethod: string | null;
  readonly amountMinor: number;
  readonly amount: number;
  readonly refundedAmountMinor: number;
  readonly currency: string;
  readonly status: PaymentStatus;
  readonly verificationStatus: VerificationStatus;
  readonly failureCode: string | null;
  readonly failureReason: string | null;
  readonly refunds: readonly PaymentRefundRecordDto[];
  readonly paidAt: string | null;
  readonly authorizedAt: string | null;
  readonly failedAt: string | null;
  readonly cancelledAt: string | null;
  readonly refundedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface PaymentInitiationResponseDto {
  readonly payment: PublicPaymentDto;
  readonly checkoutOptions: {
    readonly keyId: string;
    readonly providerOrderId: string;
    readonly amountMinor: number;
    readonly currency: string;
    readonly businessName: string;
    readonly description: string;
    readonly environment: PaymentEnvironment;
    readonly prefill: {
      readonly name: string;
      readonly email: string;
      readonly contact: string;
    };
  };
}

export interface PaymentHistoryResponseData {
  readonly items: readonly PublicPaymentDto[];
  readonly pagination: PaginationMeta;
}
