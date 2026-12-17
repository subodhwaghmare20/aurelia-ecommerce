import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import { mapPaymentToPublicDto } from '../models/payment.model';
import { notificationDispatcherService } from '../../notifications/services/notification-dispatcher.service';
import { couponRedemptionService } from '../../promotions/services/coupon-redemption.service';
import type { PaymentGatewayProvider } from '../providers/payment-provider.interface';
import { razorpayProvider } from '../providers/razorpay.provider';
import { PaymentRepository } from '../repositories/payment.repository';
import { canTransitionPaymentStatus, type PublicPaymentDto } from '../types/payment.types';

export interface VerifyPaymentRequest {
  readonly userId: string;
  readonly paymentId: string;
  readonly providerOrderId: string;
  readonly providerPaymentId: string;
  readonly signature: string;
}

export class PaymentVerificationService {
  constructor(
    private readonly repository: PaymentRepository = new PaymentRepository(),
    private readonly provider: PaymentGatewayProvider = razorpayProvider,
  ) {}

  public async verifyAndSettle(input: VerifyPaymentRequest): Promise<PublicPaymentDto> {
    const payment = await this.repository.findOwnedById(input.userId, input.paymentId);
    if (!payment) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Payment record not found');
    }

    if (payment.providerOrderId !== input.providerOrderId) {
      await this.repository.recordEvent({
        paymentId: payment._id.toString(),
        provider: payment.provider,
        eventType: 'verification_failed_order_mismatch',
        processingStatus: 'failed',
        errorMessage: 'Provider order ID mismatch during verification',
      });
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Payment order identifier mismatch', [
        { field: 'providerOrderId', message: 'ORDER_ID_MISMATCH' },
      ]);
    }

    // Idempotency guard: if payment is already captured/verified with exact same providerPaymentId, return cleanly
    if (
      payment.status === 'captured' &&
      payment.verificationStatus === 'verified' &&
      payment.providerPaymentId === input.providerPaymentId
    ) {
      return mapPaymentToPublicDto(payment);
    }

    // Prevent double capture with a different paymentId on an already settled transaction
    if (
      payment.status === 'captured' &&
      payment.providerPaymentId &&
      payment.providerPaymentId !== input.providerPaymentId
    ) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        'This payment attempt is already captured with a different transaction ID',
        [{ field: 'providerPaymentId', message: 'ALREADY_CAPTURED' }],
      );
    }

    // Verify official cryptographic signature without ever trusting client success flags
    const signatureValid = this.provider.verifyCheckoutSignature({
      providerOrderId: input.providerOrderId,
      providerPaymentId: input.providerPaymentId,
      signature: input.signature,
    });

    if (!signatureValid) {
      if (canTransitionPaymentStatus(payment.status, 'failed')) {
        payment.status = 'failed';
        payment.verificationStatus = 'failed';
        payment.failureCode = 'INVALID_SIGNATURE';
        payment.failureReason = 'Payment signature verification failed.';
        payment.failedAt = new Date();
        await this.repository.savePayment(payment);
        await couponRedemptionService
          .releasePendingRedemptionsForPayment(
            payment._id.toString(),
            'Payment signature verification failed',
          )
          .catch(() => undefined);
      }

      await this.repository.recordEvent({
        paymentId: payment._id.toString(),
        provider: payment.provider,
        eventType: 'verification_failed_signature',
        processingStatus: 'failed',
        errorMessage: 'Cryptographic payment signature verification failed',
        safePayloadMetadata: { providerOrderId: input.providerOrderId },
      });

      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        'Payment verification failed: invalid signature',
        [{ field: 'signature', message: 'INVALID_PAYMENT_SIGNATURE' }],
      );
    }

    // Fetch authoritative status, order_id, amount, currency from provider SDK before updating state
    const fetched = await this.provider.fetchPayment(input.providerPaymentId);

    if (
      fetched.providerOrderId !== payment.providerOrderId ||
      fetched.amountMinor !== payment.amountMinor ||
      fetched.currency !== payment.currency
    ) {
      await this.repository.recordEvent({
        paymentId: payment._id.toString(),
        provider: payment.provider,
        eventType: 'verification_failed_amount_or_currency',
        processingStatus: 'failed',
        errorMessage: 'Provider payment amount, currency, or order mismatch',
        safePayloadMetadata: {
          expectedAmountMinor: payment.amountMinor,
          fetchedAmountMinor: fetched.amountMinor,
          expectedCurrency: payment.currency,
          fetchedCurrency: fetched.currency,
        },
      });

      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        'Payment details from gateway did not match expected amount or currency',
        [{ field: 'amountMinor', message: 'PAYMENT_MISMATCH' }],
      );
    }

    payment.providerPaymentId = fetched.providerPaymentId;
    payment.providerMethod = fetched.method;

    if (fetched.status === 'captured') {
      if (!canTransitionPaymentStatus(payment.status, 'captured')) {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          `Cannot transition payment from "${payment.status}" to "captured"`,
        );
      }
      payment.status = 'captured';
      payment.verificationStatus = 'verified';
      payment.paidAt = payment.paidAt ?? new Date();
      payment.failureCode = null;
      payment.failureReason = null;
    } else if (fetched.status === 'authorized') {
      if (!canTransitionPaymentStatus(payment.status, 'authorized')) {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          `Cannot transition payment from "${payment.status}" to "authorized"`,
        );
      }
      payment.status = 'authorized';
      payment.verificationStatus = 'verified';
      payment.authorizedAt = payment.authorizedAt ?? new Date();
    } else if (fetched.status === 'failed') {
      if (canTransitionPaymentStatus(payment.status, 'failed')) {
        payment.status = 'failed';
        payment.verificationStatus = 'failed';
        payment.failureCode = fetched.errorCode ?? 'GATEWAY_FAILED';
        payment.failureReason = fetched.errorDescription ?? 'Payment failed at gateway.';
        payment.failedAt = new Date();
        await couponRedemptionService
          .releasePendingRedemptionsForPayment(
            payment._id.toString(),
            `Gateway failure: ${payment.failureCode}`,
          )
          .catch(() => undefined);
      }
    }

    await this.repository.savePayment(payment);
    await this.repository.recordEvent({
      paymentId: payment._id.toString(),
      provider: payment.provider,
      eventType: `verification_${payment.status}`,
      processingStatus: 'processed',
      safePayloadMetadata: {
        providerOrderId: payment.providerOrderId,
        providerPaymentId: payment.providerPaymentId,
        status: payment.status,
      },
    });

    if (payment.status === 'captured') {
      const formattedAmount = `${payment.currency} ${(payment.amountMinor / 100).toFixed(2)}`;
      void notificationDispatcherService.publishUserNotificationSafely({
        eventKey: 'payment.succeeded',
        userId: payment.user.toString(),
        aggregateType: 'payment',
        aggregateId: payment._id.toString(),
        idempotencyKey: `payment.succeeded:${payment._id.toString()}`,
        vars: {
          paymentReference: payment.paymentReference,
          formattedAmount,
        },
        details: [
          { label: 'Payment Reference', value: payment.paymentReference },
          { label: 'Amount', value: formattedAmount },
        ],
        actionUrl: '/account/orders',
      });
    } else if (payment.status === 'failed') {
      const formattedAmount = `${payment.currency} ${(payment.amountMinor / 100).toFixed(2)}`;
      void notificationDispatcherService.publishUserNotificationSafely({
        eventKey: 'payment.failed',
        userId: payment.user.toString(),
        aggregateType: 'payment',
        aggregateId: payment._id.toString(),
        idempotencyKey: `payment.failed:${payment._id.toString()}`,
        vars: {
          paymentReference: payment.paymentReference,
          formattedAmount,
        },
        actionUrl: '/checkout/payment',
      });
      void notificationDispatcherService.publishAdminAlertSafely({
        eventKey: 'payment.failed',
        requiredPermission: 'payments:read',
        aggregateType: 'payment',
        aggregateId: payment._id.toString(),
        idempotencyKey: `admin.payment.failed:${payment._id.toString()}`,
        vars: {
          paymentReference: payment.paymentReference,
          formattedAmount,
        },
        title: `Payment failed (${payment.paymentReference})`,
        message: payment.failureReason || 'Gateway payment failed during verification.',
        actionUrl: '/admin/orders',
      });
    }

    return mapPaymentToPublicDto(payment);
  }
}
