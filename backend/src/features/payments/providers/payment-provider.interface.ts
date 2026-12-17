import type { PaymentEnvironment, PaymentProviderName } from '../types/payment.types';

export interface CreateProviderOrderInput {
  readonly amountMinor: number;
  readonly currency: string;
  readonly receipt: string;
  readonly notes: Readonly<Record<string, string>>;
}

export interface NormalizedProviderOrder {
  readonly providerOrderId: string;
  readonly amountMinor: number;
  readonly currency: string;
  readonly receipt: string;
  readonly status: string;
}

export interface VerifyProviderPaymentInput {
  readonly providerOrderId: string;
  readonly providerPaymentId: string;
  readonly signature: string;
}

export interface NormalizedProviderPayment {
  readonly providerPaymentId: string;
  readonly providerOrderId: string;
  readonly amountMinor: number;
  readonly currency: string;
  readonly status: 'created' | 'authorized' | 'captured' | 'refunded' | 'failed';
  readonly method: string | null;
  readonly errorCode: string | null;
  readonly errorDescription: string | null;
}

export interface CreateProviderRefundInput {
  readonly providerPaymentId: string;
  readonly amountMinor: number;
  readonly receipt: string;
  readonly notes?: Readonly<Record<string, string>>;
}

export interface NormalizedProviderRefund {
  readonly refundId: string;
  readonly providerPaymentId: string;
  readonly amountMinor: number;
  readonly status: string;
}

export interface PaymentGatewayProvider {
  readonly name: PaymentProviderName;
  readonly environment: PaymentEnvironment;
  isConfigured(): boolean;
  getPublicKeyId(): string;
  createOrder(input: CreateProviderOrderInput): Promise<NormalizedProviderOrder>;
  verifyCheckoutSignature(input: VerifyProviderPaymentInput): boolean;
  verifyWebhookSignature(rawBody: string, signature: string): boolean;
  fetchPayment(providerPaymentId: string): Promise<NormalizedProviderPayment>;
  createRefund(input: CreateProviderRefundInput): Promise<NormalizedProviderRefund>;
}
