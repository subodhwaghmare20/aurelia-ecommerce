import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { UserRepository } from '../../../modules/users/repositories/user.repository';
import { ApiError } from '../../../utils/api-error.util';
import { buildPaginationMeta } from '../../../utils/pagination.util';
import { CheckoutService } from '../../checkout/services/checkout.service';
import { couponRedemptionService } from '../../promotions/services/coupon-redemption.service';
import { mapPaymentToPublicDto, type IPaymentDocument } from '../models/payment.model';
import type { PaymentGatewayProvider } from '../providers/payment-provider.interface';
import { razorpayProvider } from '../providers/razorpay.provider';
import { PaymentRepository } from '../repositories/payment.repository';
import {
  canTransitionPaymentStatus,
  type PaymentHistoryResponseData,
  type PaymentInitiationResponseDto,
  type PublicPaymentDto,
} from '../types/payment.types';

export class PaymentService {
  constructor(
    private readonly repository: PaymentRepository = new PaymentRepository(),
    private readonly provider: PaymentGatewayProvider = razorpayProvider,
    private readonly checkoutService: CheckoutService = new CheckoutService(),
    private readonly userRepository: UserRepository = new UserRepository(),
  ) {}

  public async initiatePayment(
    userId: string,
    checkoutSessionId: string,
    currency: string,
  ): Promise<PaymentInitiationResponseDto> {
    const validation = await this.checkoutService.validateSession(userId, checkoutSessionId);
    const session = validation.session;

    if (!validation.valid || session.summary.itemCount <= 0) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        validation.blockingIssues[0] ?? 'Checkout validation failed; cannot initiate payment.',
      );
    }

    if (session.status !== 'payment_ready') {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        'Confirm order review before initiating payment',
        [{ field: 'checkoutSessionId', message: 'REVIEW_CONFIRMATION_REQUIRED' }],
      );
    }

    if (session.summary.currency !== currency) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        'Currency does not match checkout session currency',
      );
    }

    const authoritativeAmountMinor = session.summary.totalPayablePaise;
    if (!Number.isInteger(authoritativeAmountMinor) || authoritativeAmountMinor <= 0) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid authoritative payable amount');
    }

    // Prevent double capture for the same checkout session
    const alreadyCaptured = await this.repository.findCapturedForSession(checkoutSessionId);
    if (alreadyCaptured) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        'Payment has already been captured for this checkout session',
        [{ field: 'checkoutSessionId', message: 'PAYMENT_ALREADY_CAPTURED' }],
      );
    }

    const userDoc = await this.userRepository.findById(userId);
    const prefill = {
      name: userDoc
        ? `${userDoc.firstName} ${userDoc.lastName}`.trim()
        : (session.selectedAddress?.fullName ?? ''),
      email: userDoc?.email ?? '',
      contact: session.selectedAddress?.mobile ?? userDoc?.mobileNumber ?? '',
    };

    // Idempotently reuse an active pending order matching this exact checkout & amount
    const existingPending = await this.repository.findActivePendingForSession(
      userId,
      checkoutSessionId,
      authoritativeAmountMinor,
      currency,
    );
    if (existingPending) {
      if ((session.summary.appliedCoupons?.length ?? 0) > 0) {
        await couponRedemptionService.reservePendingRedemptionsForPayment({
          customerId: userId,
          checkoutSessionId,
          paymentId: existingPending._id.toString(),
          appliedCoupons: session.summary.appliedCoupons ?? [],
        });
      }
      return this.buildInitiationResponse(existingPending, prefill);
    }

    const idempotencyKey = crypto
      .createHash('sha256')
      .update(
        `${userId}:${checkoutSessionId}:${authoritativeAmountMinor}:${Date.now()}:${crypto.randomUUID()}`,
      )
      .digest('hex');
    const paymentReference = `PAY-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const providerOrder = await this.provider.createOrder({
      amountMinor: authoritativeAmountMinor,
      currency,
      receipt: paymentReference,
      notes: {
        checkoutSessionId,
        checkoutReference: session.checkoutReference,
        userId,
      },
    });

    const created = await this.repository.createPayment({
      user: new mongoose.Types.ObjectId(userId),
      checkoutSession: new mongoose.Types.ObjectId(checkoutSessionId),
      checkoutReference: session.checkoutReference,
      paymentReference,
      provider: this.provider.name,
      environment: this.provider.environment,
      providerOrderId: providerOrder.providerOrderId,
      providerPaymentId: null,
      providerMethod: null,
      amountMinor: authoritativeAmountMinor,
      refundedAmountMinor: 0,
      currency,
      status: 'pending',
      verificationStatus: 'unverified',
      idempotencyKey,
      failureCode: null,
      failureReason: null,
    });

    if ((session.summary.appliedCoupons?.length ?? 0) > 0) {
      try {
        await couponRedemptionService.reservePendingRedemptionsForPayment({
          customerId: userId,
          checkoutSessionId,
          paymentId: created._id.toString(),
          appliedCoupons: session.summary.appliedCoupons ?? [],
        });
      } catch (err) {
        created.status = 'failed';
        created.failureCode = 'COUPON_RESERVATION_FAILED';
        created.failureReason =
          err instanceof Error ? err.message.slice(0, 240) : 'Coupon reservation failed.';
        created.failedAt = new Date();
        await this.repository.savePayment(created);
        throw err;
      }
    }

    await this.repository.recordEvent({
      paymentId: created._id.toString(),
      provider: created.provider,
      eventType: 'payment_initiated',
      processingStatus: 'processed',
      safePayloadMetadata: {
        providerOrderId: created.providerOrderId,
        amountMinor: created.amountMinor,
        currency: created.currency,
      },
    });

    return this.buildInitiationResponse(created, prefill);
  }

  public async getOwnedPayment(userId: string, paymentId: string): Promise<PublicPaymentDto> {
    const doc = await this.repository.findOwnedById(userId, paymentId);
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Payment record not found');
    }
    return mapPaymentToPublicDto(doc);
  }

  public async listCustomerPayments(
    userId: string,
    page: number,
    limit: number,
  ): Promise<PaymentHistoryResponseData> {
    const { items, totalItems } = await this.repository.listPaginatedByUser(userId, page, limit);
    return {
      items: items.map(mapPaymentToPublicDto),
      pagination: buildPaginationMeta(page, limit, totalItems),
    };
  }

  public async markClientOutcome(
    userId: string,
    paymentId: string,
    outcome: 'cancelled' | 'failed',
    reason: string | null,
    code: string | null,
  ): Promise<PublicPaymentDto> {
    const payment = await this.repository.findOwnedById(userId, paymentId);
    if (!payment) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Payment record not found');
    }

    // Never allow client outcome report to downgrade an authorized/captured payment
    if (!canTransitionPaymentStatus(payment.status, outcome)) {
      return mapPaymentToPublicDto(payment);
    }

    payment.status = outcome;
    payment.failureCode = code ?? (outcome === 'cancelled' ? 'USER_CANCELLED' : 'GATEWAY_FAILED');
    payment.failureReason =
      reason ??
      (outcome === 'cancelled'
        ? 'Payment window closed before completion.'
        : 'Payment could not be completed.');
    if (outcome === 'cancelled') {
      payment.cancelledAt = new Date();
    } else {
      payment.failedAt = new Date();
    }

    await this.repository.savePayment(payment);
    await couponRedemptionService
      .releasePendingRedemptionsForPayment(
        payment._id.toString(),
        `Payment ${outcome}: ${payment.failureCode ?? outcome}`,
      )
      .catch(() => undefined);
    await this.repository.recordEvent({
      paymentId: payment._id.toString(),
      provider: payment.provider,
      eventType: `client_${outcome}`,
      processingStatus: 'processed',
      safePayloadMetadata: { code: payment.failureCode },
    });

    return mapPaymentToPublicDto(payment);
  }

  public async retryPayment(
    userId: string,
    paymentId: string,
  ): Promise<PaymentInitiationResponseDto> {
    const previous = await this.repository.findOwnedById(userId, paymentId);
    if (!previous) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Payment record not found');
    }

    if (previous.status === 'captured' || previous.status === 'refunded') {
      throw new ApiError(HTTP_STATUS.CONFLICT, 'Completed payment cannot be retried', [
        { field: 'status', message: 'PAYMENT_ALREADY_CAPTURED' },
      ]);
    }

    // Mark stale pending attempt as expired so initiatePayment creates a clean new gateway order
    if (previous.status === 'pending' || previous.status === 'created') {
      if (canTransitionPaymentStatus(previous.status, 'expired')) {
        previous.status = 'expired';
        await this.repository.savePayment(previous);
        await couponRedemptionService
          .releasePendingRedemptionsForPayment(
            previous._id.toString(),
            'Payment attempt expired prior to retry',
          )
          .catch(() => undefined);
      }
    }

    await this.repository.recordEvent({
      paymentId: previous._id.toString(),
      provider: previous.provider,
      eventType: 'retry_requested',
      processingStatus: 'processed',
    });

    return this.initiatePayment(userId, previous.checkoutSession.toString(), previous.currency);
  }

  private buildInitiationResponse(
    doc: IPaymentDocument,
    prefill: { readonly name: string; readonly email: string; readonly contact: string },
  ): PaymentInitiationResponseDto {
    const publicDto = mapPaymentToPublicDto(doc);
    return {
      payment: publicDto,
      checkoutOptions: {
        keyId: this.provider.getPublicKeyId(),
        providerOrderId: doc.providerOrderId,
        amountMinor: doc.amountMinor,
        currency: doc.currency,
        businessName: 'Aurelia Commerce',
        description: `Checkout ${doc.checkoutReference}`,
        environment: doc.environment,
        prefill,
      },
    };
  }
}
