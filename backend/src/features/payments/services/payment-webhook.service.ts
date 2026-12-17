import crypto from 'node:crypto';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import type { IPaymentDocument } from '../models/payment.model';
import { notificationDispatcherService } from '../../notifications/services/notification-dispatcher.service';
import { couponRedemptionService } from '../../promotions/services/coupon-redemption.service';
import { refundService } from '../../refunds/services/refund.service';
import type { PaymentGatewayProvider } from '../providers/payment-provider.interface';
import { razorpayProvider } from '../providers/razorpay.provider';
import { PaymentRepository } from '../repositories/payment.repository';
import { securityDetectionService } from '../../security/services/security-detection.service';
import { canTransitionPaymentStatus } from '../types/payment.types';

interface WebhookPaymentEntity {
  readonly id?: string;
  readonly order_id?: string;
  readonly amount?: number;
  readonly currency?: string;
  readonly method?: string;
  readonly error_code?: string;
  readonly error_description?: string;
}

interface WebhookRefundEntity {
  readonly id?: string;
  readonly payment_id?: string;
  readonly amount?: number;
  readonly status?: string;
}

interface ParsedRazorpayWebhook {
  readonly event?: string;
  readonly payload?: {
    readonly payment?: { readonly entity?: WebhookPaymentEntity };
    readonly order?: { readonly entity?: { readonly id?: string; readonly amount?: number } };
    readonly refund?: { readonly entity?: WebhookRefundEntity };
  };
}

export class PaymentWebhookService {
  constructor(
    private readonly repository: PaymentRepository = new PaymentRepository(),
    private readonly provider: PaymentGatewayProvider = razorpayProvider,
  ) {}

  public async processRazorpayWebhook(input: {
    readonly rawBody: Buffer;
    readonly signatureHeader: string | undefined;
    readonly eventIdHeader: string | undefined;
  }): Promise<{ readonly acknowledged: boolean; readonly duplicate: boolean }> {
    const signature = (input.signatureHeader ?? '').trim();
    if (!signature) {
      void securityDetectionService.recordWebhookSignatureRejected({
        provider: 'razorpay',
        reason: 'Missing Razorpay webhook signature header',
        ipAddress: 'webhook',
      });
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Missing webhook signature header');
    }

    const rawText = input.rawBody.toString('utf8');
    const isValidSig = this.provider.verifyWebhookSignature(rawText, signature);
    if (!isValidSig) {
      void securityDetectionService.recordWebhookSignatureRejected({
        provider: 'razorpay',
        reason: 'Invalid Razorpay cryptographic signature',
        ipAddress: 'webhook',
      });
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid webhook signature');
    }

    let parsed: ParsedRazorpayWebhook;
    try {
      parsed = JSON.parse(rawText) as ParsedRazorpayWebhook;
    } catch {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Malformed webhook JSON payload');
    }

    const eventType = typeof parsed.event === 'string' ? parsed.event.trim() : '';
    if (!eventType) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Missing webhook event type');
    }

    const headerEventId = (input.eventIdHeader ?? '').trim();
    const providerEventId =
      headerEventId ||
      `rzp_sha_${crypto.createHash('sha256').update(rawText).digest('hex').slice(0, 32)}`;

    const paymentEntity = parsed.payload?.payment?.entity;
    const orderEntity = parsed.payload?.order?.entity;
    const refundEntity = parsed.payload?.refund?.entity;

    const providerOrderId = paymentEntity?.order_id || orderEntity?.id || null;
    const paymentDoc = providerOrderId
      ? await this.repository.findByProviderOrderId(providerOrderId)
      : null;

    // Deduplicate event atomically via unique providerEventId index while permitting retry of failed events
    let eventRecord;
    try {
      eventRecord = await this.repository.recordEvent({
        paymentId: paymentDoc ? paymentDoc._id.toString() : null,
        provider: 'razorpay',
        providerEventId,
        eventType,
        processingStatus: 'received',
        safePayloadMetadata: {
          providerOrderId,
          providerPaymentId: paymentEntity?.id ?? refundEntity?.payment_id ?? null,
          amountMinor: paymentEntity?.amount ?? refundEntity?.amount ?? null,
        },
      });
    } catch (err) {
      if ((err as { code?: number })?.code === 11000) {
        const existingEvent = await this.repository.findEventByProviderEventId(providerEventId);
        if (existingEvent && existingEvent.processingStatus === 'failed') {
          eventRecord = existingEvent;
        } else {
          return { acknowledged: true, duplicate: true };
        }
      } else {
        throw err;
      }
    }

    try {
      if (paymentDoc) {
        await this.applyWebhookTransition(paymentDoc, eventType, paymentEntity, refundEntity);
      }
      eventRecord.processingStatus = 'processed';
      eventRecord.processedAt = new Date();
      eventRecord.errorMessage = null;
      await this.repository.saveEvent(eventRecord);
      return { acknowledged: true, duplicate: false };
    } catch (error) {
      eventRecord.processingStatus = 'failed';
      eventRecord.errorMessage =
        error instanceof Error ? error.message.slice(0, 280) : 'Webhook processing failed';
      await this.repository.saveEvent(eventRecord);
      throw error;
    }
  }

  private async applyWebhookTransition(
    payment: IPaymentDocument,
    eventType: string,
    paymentEntity?: WebhookPaymentEntity,
    refundEntity?: WebhookRefundEntity,
  ): Promise<void> {
    if (paymentEntity?.id && !payment.providerPaymentId) {
      payment.providerPaymentId = paymentEntity.id;
    }
    if (paymentEntity?.method) {
      payment.providerMethod = String(paymentEntity.method).slice(0, 40);
    }

    if (eventType === 'payment.authorized') {
      // Never downgrade an already captured or refunded payment on out-of-order authorization webhook
      if (
        payment.status !== 'captured' &&
        canTransitionPaymentStatus(payment.status, 'authorized')
      ) {
        payment.status = 'authorized';
        payment.verificationStatus = 'verified';
        payment.authorizedAt = payment.authorizedAt ?? new Date();
      }
    } else if (eventType === 'payment.captured' || eventType === 'order.paid') {
      if (
        typeof paymentEntity?.amount === 'number' &&
        paymentEntity.amount !== payment.amountMinor
      ) {
        throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Webhook payment amount mismatch');
      }

      if (canTransitionPaymentStatus(payment.status, 'captured')) {
        payment.status = 'captured';
        payment.verificationStatus = 'verified';
        payment.paidAt = payment.paidAt ?? new Date();
        payment.failureCode = null;
        payment.failureReason = null;
        const formattedAmount = `${payment.currency} ${(payment.amountMinor / 100).toFixed(2)}`;
        void notificationDispatcherService.publishUserNotificationSafely({
          eventKey: 'payment.succeeded',
          userId: payment.user.toString(),
          aggregateType: 'payment',
          aggregateId: payment._id.toString(),
          idempotencyKey: `payment.succeeded:${payment._id.toString()}`,
          vars: { paymentReference: payment.paymentReference, formattedAmount },
          actionUrl: '/account/orders',
        });
      }
    } else if (eventType === 'payment.failed') {
      // Out-of-order failed event never downgrades captured payments
      if (payment.status !== 'captured' && canTransitionPaymentStatus(payment.status, 'failed')) {
        payment.status = 'failed';
        payment.failureCode = paymentEntity?.error_code ?? 'WEBHOOK_FAILED';
        payment.failureReason = paymentEntity?.error_description ?? 'Payment failed at provider.';
        payment.failedAt = payment.failedAt ?? new Date();
        const formattedAmount = `${payment.currency} ${(payment.amountMinor / 100).toFixed(2)}`;
        void notificationDispatcherService.publishUserNotificationSafely({
          eventKey: 'payment.failed',
          userId: payment.user.toString(),
          aggregateType: 'payment',
          aggregateId: payment._id.toString(),
          idempotencyKey: `payment.failed:${payment._id.toString()}`,
          vars: { paymentReference: payment.paymentReference, formattedAmount },
          actionUrl: '/checkout/payment',
        });
        void notificationDispatcherService.publishAdminAlertSafely({
          eventKey: 'payment.failed',
          requiredPermission: 'payments:read',
          aggregateType: 'payment',
          aggregateId: payment._id.toString(),
          idempotencyKey: `admin.payment.failed:${payment._id.toString()}`,
          vars: { paymentReference: payment.paymentReference, formattedAmount },
          title: `Payment failed (${payment.paymentReference})`,
          message: payment.failureReason,
          actionUrl: '/admin/orders',
        });
        await couponRedemptionService
          .releasePendingRedemptionsForPayment(
            payment._id.toString(),
            `Webhook failed: ${payment.failureCode}`,
          )
          .catch(() => undefined);
      }
    } else if (
      eventType === 'refund.processed' ||
      eventType === 'refund.created' ||
      eventType === 'refund.failed'
    ) {
      const refId = refundEntity?.id;
      const refAmount = refundEntity?.amount ?? 0;
      if (
        eventType !== 'refund.failed' &&
        refId &&
        refAmount > 0 &&
        !payment.refunds.some((r) => r.refundId === refId)
      ) {
        payment.refunds.push({
          refundId: refId,
          amountMinor: refAmount,
          status: refundEntity?.status ?? 'processed',
          reason: 'Provider webhook refund sync',
          createdAt: new Date(),
        });
        payment.refundedAmountMinor = Math.min(
          payment.amountMinor,
          payment.refundedAmountMinor + refAmount,
        );
        const nextStatus =
          payment.refundedAmountMinor >= payment.amountMinor ? 'refunded' : 'partially_refunded';
        if (canTransitionPaymentStatus(payment.status, nextStatus)) {
          payment.status = nextStatus;
          payment.refundedAt = new Date();
        }
      }

      await refundService
        .syncRefundFromWebhookPayload({
          eventType,
          providerRefundId: refId,
          providerPaymentId: refundEntity?.payment_id ?? payment.providerPaymentId ?? undefined,
          amountMinor: refAmount,
          status: refundEntity?.status,
        })
        .catch(() => undefined);
    }

    await this.repository.savePayment(payment);
  }
}
