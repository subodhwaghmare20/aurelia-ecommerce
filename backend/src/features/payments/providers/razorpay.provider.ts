import Razorpay from 'razorpay';
import {
  validatePaymentVerification,
  validateWebhookSignature,
} from 'razorpay/dist/utils/razorpay-utils';
import { envConfig } from '../../../config/env.config';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import type {
  CreateProviderOrderInput,
  CreateProviderRefundInput,
  NormalizedProviderOrder,
  NormalizedProviderPayment,
  NormalizedProviderRefund,
  PaymentGatewayProvider,
  VerifyProviderPaymentInput,
} from './payment-provider.interface';

export class RazorpayPaymentProvider implements PaymentGatewayProvider {
  public readonly name = 'razorpay' as const;
  public readonly environment = envConfig.paymentEnvironment;

  private client: Razorpay | null = null;

  public isConfigured(): boolean {
    return envConfig.razorpayKeyId.length > 0 && envConfig.razorpayKeySecret.length > 0;
  }

  public getPublicKeyId(): string {
    return envConfig.razorpayKeyId;
  }

  public async createOrder(input: CreateProviderOrderInput): Promise<NormalizedProviderOrder> {
    const sdk = this.requireClient();
    try {
      const order = await sdk.orders.create({
        amount: input.amountMinor,
        currency: input.currency,
        receipt: input.receipt,
        notes: { ...input.notes },
      });

      const rawAmount =
        typeof order.amount === 'string' ? Number.parseInt(order.amount, 10) : order.amount;
      return {
        providerOrderId: order.id,
        amountMinor: Number.isFinite(rawAmount) ? rawAmount : input.amountMinor,
        currency: String(order.currency || input.currency).toUpperCase(),
        receipt: String(order.receipt || input.receipt),
        status: String(order.status || 'created'),
      };
    } catch {
      throw new ApiError(
        HTTP_STATUS.SERVICE_UNAVAILABLE,
        'Unable to initialize payment order with payment gateway. Please try again.',
      );
    }
  }

  public verifyCheckoutSignature(input: VerifyProviderPaymentInput): boolean {
    if (!envConfig.razorpayKeySecret) {
      throw new ApiError(
        HTTP_STATUS.SERVICE_UNAVAILABLE,
        'Payment verification credentials are not configured',
      );
    }
    try {
      return Boolean(
        validatePaymentVerification(
          {
            order_id: input.providerOrderId,
            payment_id: input.providerPaymentId,
          },
          input.signature,
          envConfig.razorpayKeySecret,
        ),
      );
    } catch {
      return false;
    }
  }

  public verifyWebhookSignature(rawBody: string, signature: string): boolean {
    if (!envConfig.razorpayWebhookSecret) {
      return false;
    }
    try {
      return Boolean(validateWebhookSignature(rawBody, signature, envConfig.razorpayWebhookSecret));
    } catch {
      return false;
    }
  }

  public async fetchPayment(providerPaymentId: string): Promise<NormalizedProviderPayment> {
    const sdk = this.requireClient();
    try {
      const fetched = await sdk.payments.fetch(providerPaymentId);
      const rawAmount =
        typeof fetched.amount === 'string' ? Number.parseInt(fetched.amount, 10) : fetched.amount;

      const normalizedStatus = this.mapRazorpayPaymentStatus(String(fetched.status || 'created'));

      return {
        providerPaymentId: fetched.id,
        providerOrderId: String(fetched.order_id || ''),
        amountMinor: Number.isFinite(rawAmount) ? rawAmount : 0,
        currency: String(fetched.currency || 'INR').toUpperCase(),
        status: normalizedStatus,
        method: fetched.method ? String(fetched.method).slice(0, 40) : null,
        errorCode: fetched.error_code ? String(fetched.error_code).slice(0, 80) : null,
        errorDescription: fetched.error_description
          ? String(fetched.error_description).slice(0, 300)
          : null,
      };
    } catch {
      throw new ApiError(
        HTTP_STATUS.SERVICE_UNAVAILABLE,
        'Unable to confirm transaction details with payment gateway right now.',
      );
    }
  }

  public async createRefund(input: CreateProviderRefundInput): Promise<NormalizedProviderRefund> {
    const sdk = this.requireClient();
    try {
      const refund = await sdk.payments.refund(input.providerPaymentId, {
        amount: input.amountMinor,
        receipt: input.receipt,
        notes: input.notes ? { ...input.notes } : undefined,
      });

      const rawAmount =
        typeof refund.amount === 'string'
          ? Number.parseInt(refund.amount, 10)
          : (refund.amount ?? input.amountMinor);

      return {
        refundId: refund.id,
        providerPaymentId: String(refund.payment_id || input.providerPaymentId),
        amountMinor: Number.isFinite(rawAmount) ? rawAmount : input.amountMinor,
        status: String(refund.status || 'processed'),
      };
    } catch {
      throw new ApiError(
        HTTP_STATUS.SERVICE_UNAVAILABLE,
        'Payment gateway refund initiation failed. Please try again later.',
      );
    }
  }

  private requireClient(): Razorpay {
    if (!this.isConfigured()) {
      throw new ApiError(
        HTTP_STATUS.SERVICE_UNAVAILABLE,
        'Razorpay test credentials are not configured on the server',
      );
    }
    if (!this.client) {
      this.client = new Razorpay({
        key_id: envConfig.razorpayKeyId,
        key_secret: envConfig.razorpayKeySecret,
      });
    }
    return this.client;
  }

  private mapRazorpayPaymentStatus(rawStatus: string): NormalizedProviderPayment['status'] {
    const s = rawStatus.toLowerCase();
    if (s === 'captured') return 'captured';
    if (s === 'authorized') return 'authorized';
    if (s === 'refunded') return 'refunded';
    if (s === 'failed') return 'failed';
    return 'created';
  }
}

export const razorpayProvider = new RazorpayPaymentProvider();
