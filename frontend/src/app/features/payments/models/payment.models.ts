import type { PaginationMeta } from '../../../core/models/catalog.model';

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

export interface VerifyPaymentPayload {
  readonly paymentId: string;
  readonly providerOrderId: string;
  readonly providerPaymentId: string;
  readonly signature: string;
}

export interface RazorpaySuccessCallbackPayload {
  readonly razorpay_order_id: string;
  readonly razorpay_payment_id: string;
  readonly razorpay_signature: string;
}

export interface RazorpayFailureCallbackPayload {
  readonly error?: {
    readonly code?: string;
    readonly description?: string;
    readonly reason?: string;
  };
}

export interface RazorpayCheckoutInstance {
  open(): void;
  on(event: 'payment.failed', callback: (response: RazorpayFailureCallbackPayload) => void): void;
}

export type RazorpayCheckoutConstructor = new (
  options: Record<string, unknown>,
) => RazorpayCheckoutInstance;
