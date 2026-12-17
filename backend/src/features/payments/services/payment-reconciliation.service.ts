import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import { mapPaymentToPublicDto } from '../models/payment.model';
import type { PaymentGatewayProvider } from '../providers/payment-provider.interface';
import { razorpayProvider } from '../providers/razorpay.provider';
import { PaymentRepository } from '../repositories/payment.repository';
import { canTransitionPaymentStatus, type PublicPaymentDto } from '../types/payment.types';

export interface InitiateRefundInput {
  readonly paymentId: string;
  readonly amountMinor: number;
  readonly reason: string;
  readonly idempotencyKey: string;
}

/**
 * Authorized internal refund boundary for Module 20 / Admin refund execution.
 * Customer routes intentionally cannot invoke arbitrary refunds directly.
 */
export class PaymentReconciliationService {
  constructor(
    private readonly repository: PaymentRepository = new PaymentRepository(),
    private readonly provider: PaymentGatewayProvider = razorpayProvider,
  ) {}

  public async processAuthorizedRefund(input: InitiateRefundInput): Promise<PublicPaymentDto> {
    const payment = await this.repository.findById(input.paymentId);
    if (!payment) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Payment record not found');
    }

    if (payment.status !== 'captured' && payment.status !== 'partially_refunded') {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        `Only captured payments can be refunded (current status: "${payment.status}")`,
      );
    }

    if (!payment.providerPaymentId) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Missing provider payment identifier for refund');
    }

    const remainingMinor = payment.amountMinor - payment.refundedAmountMinor;
    if (
      !Number.isInteger(input.amountMinor) ||
      input.amountMinor <= 0 ||
      input.amountMinor > remainingMinor
    ) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `Refund amount must be between 1 and ${remainingMinor} minor units`,
      );
    }

    const refund = await this.provider.createRefund({
      providerPaymentId: payment.providerPaymentId,
      amountMinor: input.amountMinor,
      receipt: input.idempotencyKey,
      notes: { reason: input.reason.slice(0, 120) },
    });

    payment.refunds.push({
      refundId: refund.refundId,
      amountMinor: refund.amountMinor,
      status: refund.status,
      reason: input.reason,
      createdAt: new Date(),
    });
    payment.refundedAmountMinor += refund.amountMinor;
    const nextStatus =
      payment.refundedAmountMinor >= payment.amountMinor ? 'refunded' : 'partially_refunded';

    if (canTransitionPaymentStatus(payment.status, nextStatus)) {
      payment.status = nextStatus;
      payment.refundedAt = new Date();
    }

    await this.repository.savePayment(payment);
    await this.repository.recordEvent({
      paymentId: payment._id.toString(),
      provider: payment.provider,
      eventType: `refund_${nextStatus}`,
      processingStatus: 'processed',
      safePayloadMetadata: {
        refundId: refund.refundId,
        amountMinor: refund.amountMinor,
      },
    });

    return mapPaymentToPublicDto(payment);
  }
}
