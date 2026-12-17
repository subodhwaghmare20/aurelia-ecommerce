import crypto from 'node:crypto';
import type { Request } from 'express';
import mongoose from 'mongoose';
import type { AuthorizedSubject } from '../../../authorization/types/authorization.types';
import { recordSecurityAuditEvent } from '../../../authorization/utils/authorization.utils';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { UserModel } from '../../../modules/users/models/user.model';
import { ApiError } from '../../../utils/api-error.util';
import { buildPaginationMeta } from '../../../utils/pagination.util';
import { paiseToRupees } from '../../cart/config/cart-rules.config';
import {
  CancellationRequestModel,
  type ICancellationRequestDocument,
} from '../../cancellations/models/cancellation-request.model';
import { notificationService } from '../../notifications/services/notification.service';
import { notificationDispatcherService } from '../../notifications/services/notification-dispatcher.service';
import { OrderModel } from '../../orders/models/order.model';
import type { PaymentGatewayProvider } from '../../payments/providers/payment-provider.interface';
import { razorpayProvider } from '../../payments/providers/razorpay.provider';
import { PaymentRepository } from '../../payments/repositories/payment.repository';
import { canTransitionPaymentStatus } from '../../payments/types/payment.types';
import { couponRedemptionService } from '../../promotions/services/coupon-redemption.service';
import {
  ReturnRequestModel,
  type IReturnRequestDocument,
} from '../../returns/models/return-request.model';
import { mapRefundToDto, RefundModel, type IRefundDocument } from '../models/refund.model';
import {
  canTransitionRefundStatus,
  REFUND_ACTIVE_RESERVATION_STATUSES,
  type AdminRefundsListResponseDto,
  type CustomerRefundsListResponseDto,
  type RefundDto,
  type RefundStatus,
} from '../types/refund.types';
import { refundCalculationService } from './refund-calculation.service';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function generateRefundReference(): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randomPart = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `RFD-${datePart}-${randomPart}`;
}

export class RefundService {
  constructor(
    private readonly paymentRepository: PaymentRepository = new PaymentRepository(),
    private readonly defaultProvider: PaymentGatewayProvider = razorpayProvider,
  ) {}

  private async hydrateRefundDto(doc: IRefundDocument): Promise<RefundDto> {
    const customer = await UserModel.findById(doc.customer)
      .select('firstName lastName email')
      .lean();
    return mapRefundToDto(doc, {
      name: customer
        ? `${customer.firstName} ${customer.lastName}`.trim() || customer.email
        : 'Customer',
      email: customer?.email ?? '',
    });
  }

  public async initiateRefund(input: {
    readonly orderId: string;
    readonly returnRequestId?: string | null;
    readonly cancellationRequestId?: string | null;
    readonly overrideAmountPaise?: number | null;
    readonly reason: string;
    readonly idempotencyKey?: string | null;
    readonly actor: AuthorizedSubject;
    readonly req?: Request;
    readonly providerOverride?: PaymentGatewayProvider;
    readonly couponDispositionScenario?:
      'full_pre_ship_cancellation' | 'partial_cancellation' | 'partial_return' | 'full_return';
    readonly restoreCouponAllowedByPolicy?: boolean;
  }): Promise<RefundDto> {
    const provider = input.providerOverride ?? this.defaultProvider;

    if (input.idempotencyKey) {
      const existing = await RefundModel.findOne({ idempotencyKey: input.idempotencyKey }).exec();
      if (existing) {
        return this.hydrateRefundDto(existing);
      }
    }

    let returnRequest: IReturnRequestDocument | null = null;
    if (input.returnRequestId) {
      if (!mongoose.isValidObjectId(input.returnRequestId)) {
        throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid returnRequestId');
      }
      returnRequest = await ReturnRequestModel.findById(input.returnRequestId).exec();
      if (!returnRequest) {
        throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Return request not found');
      }
      if (
        returnRequest.order.toString() !== input.orderId &&
        !mongoose.isValidObjectId(input.orderId)
      ) {
        // resolved below via order check
      }
      if (
        !['approved', 'received', 'inspection_passed', 'refund_processing'].includes(
          returnRequest.status,
        )
      ) {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          `Return "${returnRequest.returnNumber}" is in "${returnRequest.status}" state and not eligible for refund initiation.`,
        );
      }
      const existingReturnRefund = await RefundModel.findOne({
        returnRequest: returnRequest._id,
        status: { $in: [...REFUND_ACTIVE_RESERVATION_STATUSES] },
      }).exec();
      if (existingReturnRefund) {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          `A refund (${existingReturnRefund.refundReference}) is already active or completed for return ${returnRequest.returnNumber}.`,
        );
      }
    }

    let cancellationRequest: ICancellationRequestDocument | null = null;
    if (input.cancellationRequestId) {
      if (!mongoose.isValidObjectId(input.cancellationRequestId)) {
        throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid cancellationRequestId');
      }
      cancellationRequest = await CancellationRequestModel.findById(
        input.cancellationRequestId,
      ).exec();
      if (!cancellationRequest) {
        throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Cancellation request not found');
      }
      const existingCancelRefund = await RefundModel.findOne({
        cancellationRequest: cancellationRequest._id,
        status: { $in: [...REFUND_ACTIVE_RESERVATION_STATUSES] },
      }).exec();
      if (existingCancelRefund) {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          `A refund (${existingCancelRefund.refundReference}) already exists for cancellation ${cancellationRequest.cancellationNumber}.`,
        );
      }
    }

    const orderDocLookup = mongoose.isValidObjectId(input.orderId)
      ? await OrderModel.findById(input.orderId).select('_id').lean()
      : await OrderModel.findOne({ orderNumber: input.orderId.trim().toUpperCase() })
          .select('_id')
          .lean();
    if (!orderDocLookup) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Order not found');
    }

    const calc = await refundCalculationService.calculateForOrder({
      orderId: orderDocLookup._id.toString(),
      returnRequest,
      cancellationRequest,
      overrideAmountPaise: input.overrideAmountPaise,
    });

    if (returnRequest && returnRequest.order.toString() !== calc.order._id.toString()) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        'Return request does not belong to the specified order',
      );
    }

    if (!calc.payment.providerPaymentId) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        'Order payment is missing a gateway providerPaymentId and cannot be refunded online.',
      );
    }

    const canonicalKey =
      input.idempotencyKey ||
      (returnRequest
        ? `refund:return:${returnRequest._id.toString()}`
        : cancellationRequest
          ? `refund:cancel:${cancellationRequest._id.toString()}`
          : `refund:order:${calc.order._id.toString()}:${crypto.randomUUID()}`);

    const refundDoc = await RefundModel.create({
      refundReference: generateRefundReference(),
      order: calc.order._id,
      orderNumber: calc.order.orderNumber,
      payment: calc.payment._id,
      returnRequest: returnRequest ? returnRequest._id : null,
      cancellationRequest: cancellationRequest ? cancellationRequest._id : null,
      customer: calc.order.user,
      amountPaise: calc.breakdown.totalRefundPaise,
      currency: calc.order.pricing.currency || 'INR',
      reason: input.reason,
      refundMethod: 'original_payment_method',
      provider: calc.payment.provider,
      providerPaymentId: calc.payment.providerPaymentId,
      idempotencyKey: canonicalKey,
      status: 'pending',
      breakdown: calc.breakdown,
      initiatedBy: mongoose.isValidObjectId(input.actor.id)
        ? new mongoose.Types.ObjectId(input.actor.id)
        : null,
    });

    return this.dispatchProviderRefundAttempt({
      refundDoc,
      provider,
      actorId: input.actor.id,
      req: input.req,
      couponDispositionScenario: input.couponDispositionScenario,
      restoreCouponAllowedByPolicy: input.restoreCouponAllowedByPolicy ?? false,
    });
  }

  public async retryRefund(
    refundIdentifier: string,
    actor: AuthorizedSubject,
    req?: Request,
    providerOverride?: PaymentGatewayProvider,
  ): Promise<RefundDto> {
    const provider = providerOverride ?? this.defaultProvider;
    const refundDoc = mongoose.isValidObjectId(refundIdentifier)
      ? await RefundModel.findById(refundIdentifier).exec()
      : await RefundModel.findOne({
          refundReference: refundIdentifier.trim().toUpperCase(),
        }).exec();

    if (!refundDoc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Refund record not found');
    }
    if (refundDoc.status !== 'failed') {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        `Only failed refunds can be retried (current status: "${refundDoc.status}").`,
      );
    }

    const payment = await this.paymentRepository.findById(refundDoc.payment.toString());
    if (!payment || payment.amountMinor - payment.refundedAmountMinor < refundDoc.amountPaise) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        'Remaining refundable payment balance is insufficient to retry this refund.',
      );
    }

    refundDoc.retryCount = (refundDoc.retryCount ?? 0) + 1;
    refundDoc.lastRetriedAt = new Date();
    refundDoc.failureReason = null;
    refundDoc.status = 'pending';
    await refundDoc.save();

    if (req) {
      await recordSecurityAuditEvent(req, {
        eventType: 'refund_retried',
        actorUserId: actor.id,
        action: 'admin_retry_refund',
        targetResource: `refund:${refundDoc._id.toString()}`,
        outcome: 'success',
        reason: `Retry #${refundDoc.retryCount} initiated for ${refundDoc.refundReference}`,
      });
    }

    return this.dispatchProviderRefundAttempt({
      refundDoc,
      provider,
      actorId: actor.id,
      req,
      restoreCouponAllowedByPolicy: false,
    });
  }

  private async dispatchProviderRefundAttempt(input: {
    readonly refundDoc: IRefundDocument;
    readonly provider: PaymentGatewayProvider;
    readonly actorId: string | null;
    readonly req?: Request;
    readonly couponDispositionScenario?:
      'full_pre_ship_cancellation' | 'partial_cancellation' | 'partial_return' | 'full_return';
    readonly restoreCouponAllowedByPolicy: boolean;
  }): Promise<RefundDto> {
    const { refundDoc, provider } = input;
    const attemptReceipt =
      refundDoc.retryCount > 0
        ? `${refundDoc.idempotencyKey}:retry_${refundDoc.retryCount}`
        : refundDoc.idempotencyKey;

    try {
      const providerRefund = await provider.createRefund({
        providerPaymentId: refundDoc.providerPaymentId ?? '',
        amountMinor: refundDoc.amountPaise,
        receipt: attemptReceipt.slice(0, 40),
        notes: {
          orderNumber: refundDoc.orderNumber,
          refundReference: refundDoc.refundReference,
          reason: refundDoc.reason.slice(0, 120),
        },
      });

      refundDoc.providerRefundId = providerRefund.refundId;
      refundDoc.safeProviderMetadata = {
        providerRefundId: providerRefund.refundId,
        providerPaymentId: providerRefund.providerPaymentId,
        rawStatus: providerRefund.status,
      };

      const normalizedProviderStatus = String(providerRefund.status || '').toLowerCase();

      if (normalizedProviderStatus === 'processed') {
        await this.markRefundSucceeded(refundDoc, {
          providerRefundId: providerRefund.refundId,
          actorId: input.actorId,
          req: input.req,
          couponScenario: input.couponDispositionScenario,
          restoreCouponAllowedByPolicy: input.restoreCouponAllowedByPolicy,
        });
      } else if (normalizedProviderStatus === 'failed') {
        await this.markRefundFailed(refundDoc, {
          failureReason: 'Payment gateway reported refund failure.',
          actorId: input.actorId,
          req: input.req,
        });
      } else {
        // Pending gateway / bank clearing — wait for webhook refund.processed confirmation
        refundDoc.status = 'processing';
        await refundDoc.save();
        await this.linkReturnOrCancellationPending(refundDoc);
        await notificationService.emitInAppNotification({
          userId: refundDoc.customer.toString(),
          eventType: 'refund_initiated',
          title: `Refund ${refundDoc.refundReference} initiated`,
          message: `Refund of Rs. ${paiseToRupees(refundDoc.amountPaise).toFixed(2)} for order ${refundDoc.orderNumber} is processing with payment provider.`,
          entityType: 'refund',
          entityId: refundDoc._id.toString(),
          actionUrl: '/account/refunds',
        });
        void notificationDispatcherService.publishUserNotificationSafely({
          eventKey: 'refund.initiated',
          userId: refundDoc.customer.toString(),
          aggregateType: 'refund',
          aggregateId: refundDoc._id.toString(),
          idempotencyKey: `refund.initiated:${refundDoc._id.toString()}`,
          vars: {
            refundNumber: refundDoc.refundReference,
            formattedAmount: `INR ${paiseToRupees(refundDoc.amountPaise).toFixed(2)}`,
          },
          actionUrl: '/account/refunds',
          skipInApp: true,
        });
        if (input.req) {
          await recordSecurityAuditEvent(input.req, {
            eventType: 'refund_initiated',
            actorUserId: input.actorId,
            action: 'refund_gateway_processing',
            targetResource: `refund:${refundDoc._id.toString()}`,
            outcome: 'success',
            reason: `${refundDoc.refundReference} accepted by provider as pending`,
          });
        }
      }
    } catch (err) {
      const safeError =
        err instanceof Error ? err.message.slice(0, 280) : 'Gateway refund invocation failed';
      await this.markRefundFailed(refundDoc, {
        failureReason: safeError,
        actorId: input.actorId,
        req: input.req,
      });
    }

    return this.hydrateRefundDto(refundDoc);
  }

  private async linkReturnOrCancellationPending(refundDoc: IRefundDocument): Promise<void> {
    if (refundDoc.returnRequest) {
      const ret = await ReturnRequestModel.findById(refundDoc.returnRequest).exec();
      if (ret) {
        ret.refund = refundDoc._id;
        ret.refundReference = refundDoc.refundReference;
        if (ret.status !== 'refunded' && ret.status !== 'completed') {
          const prev = ret.status;
          ret.status = 'refund_processing';
          ret.statusHistory.push({
            previousStatus: prev,
            newStatus: 'refund_processing',
            changedBy: refundDoc.initiatedBy ?? null,
            changedByRole: 'system',
            reason: `Refund ${refundDoc.refundReference} processing with gateway`,
            note: null,
            occurredAt: new Date(),
          });
        }
        await ret.save();
      }
    }
    if (refundDoc.cancellationRequest) {
      await CancellationRequestModel.updateOne(
        { _id: refundDoc.cancellationRequest },
        {
          $set: {
            refund: refundDoc._id,
            refundReference: refundDoc.refundReference,
            refundAmountPaise: refundDoc.amountPaise,
          },
        },
      ).exec();
    }
  }

  public async markRefundSucceeded(
    refundDoc: IRefundDocument,
    input: {
      readonly providerRefundId?: string;
      readonly actorId: string | null;
      readonly req?: Request;
      readonly couponScenario?:
        'full_pre_ship_cancellation' | 'partial_cancellation' | 'partial_return' | 'full_return';
      readonly restoreCouponAllowedByPolicy?: boolean;
    },
  ): Promise<void> {
    if (refundDoc.status === 'succeeded') {
      return;
    }

    if (input.providerRefundId && !refundDoc.providerRefundId) {
      refundDoc.providerRefundId = input.providerRefundId;
    }
    refundDoc.status = 'succeeded';
    refundDoc.failureReason = null;
    refundDoc.completedAt = refundDoc.completedAt ?? new Date();
    await refundDoc.save();

    // Update Payment record idempotently
    const payment = await this.paymentRepository.findById(refundDoc.payment.toString());
    if (payment) {
      const refId = refundDoc.providerRefundId ?? refundDoc.refundReference;
      if (!payment.refunds.some((r) => r.refundId === refId)) {
        payment.refunds.push({
          refundId: refId,
          amountMinor: refundDoc.amountPaise,
          status: 'processed',
          reason: refundDoc.reason,
          createdAt: new Date(),
        });
        payment.refundedAmountMinor = Math.min(
          payment.amountMinor,
          payment.refundedAmountMinor + refundDoc.amountPaise,
        );
      }
      const nextPayStatus =
        payment.refundedAmountMinor >= payment.amountMinor ? 'refunded' : 'partially_refunded';
      if (canTransitionPaymentStatus(payment.status, nextPayStatus)) {
        payment.status = nextPayStatus;
        payment.refundedAt = payment.refundedAt ?? new Date();
      }
      await this.paymentRepository.savePayment(payment);

      await OrderModel.updateOne(
        { _id: refundDoc.order },
        {
          $set: {
            'paymentSnapshot.status': payment.status,
            ...(refundDoc.cancellationRequest
              ? {
                  'cancellation.refundStatus':
                    payment.status === 'refunded' ? 'refunded' : 'partially_refunded',
                  'cancellation.refundReference': refundDoc.refundReference,
                }
              : {}),
          },
        },
      ).exec();
    }

    // Update ReturnRequest if linked
    if (refundDoc.returnRequest) {
      const ret = await ReturnRequestModel.findById(refundDoc.returnRequest).exec();
      if (ret) {
        ret.refund = refundDoc._id;
        ret.refundReference = refundDoc.refundReference;
        if (ret.status !== 'refunded' && ret.status !== 'completed') {
          const prev = ret.status;
          ret.status = 'refunded';
          ret.statusHistory.push({
            previousStatus: prev,
            newStatus: 'refunded',
            changedBy:
              input.actorId && mongoose.isValidObjectId(input.actorId)
                ? new mongoose.Types.ObjectId(input.actorId)
                : null,
            changedByRole: 'system',
            reason: `Refund ${refundDoc.refundReference} confirmed by payment gateway`,
            note: null,
            occurredAt: new Date(),
          });
          await ret.save();
        }
        await OrderModel.updateOne(
          { _id: refundDoc.order, fulfillmentStatus: 'return_requested' },
          { $set: { fulfillmentStatus: 'returned' } },
        ).exec();
      }
    }

    if (refundDoc.cancellationRequest) {
      await CancellationRequestModel.updateOne(
        { _id: refundDoc.cancellationRequest },
        {
          $set: {
            refund: refundDoc._id,
            refundReference: refundDoc.refundReference,
            refundAmountPaise: refundDoc.amountPaise,
          },
        },
      ).exec();
    }

    const scenario =
      input.couponScenario ??
      (refundDoc.returnRequest
        ? 'partial_return'
        : refundDoc.cancellationRequest
          ? 'partial_cancellation'
          : 'refund_succeeded');

    await couponRedemptionService
      .applyPostOrderDisposition({
        orderId: refundDoc.order.toString(),
        scenario,
        restoreAllowedByPolicy: Boolean(input.restoreCouponAllowedByPolicy),
        actorId: input.actorId,
        reason: `Refund ${refundDoc.refundReference} succeeded (${scenario})`,
      })
      .catch(() => undefined);

    await notificationService.emitInAppNotification({
      userId: refundDoc.customer.toString(),
      eventType: 'refund_succeeded',
      title: `Refund ${refundDoc.refundReference} completed`,
      message: `Your refund of Rs. ${paiseToRupees(refundDoc.amountPaise).toFixed(2)} for order ${refundDoc.orderNumber} succeeded.`,
      entityType: 'refund',
      entityId: refundDoc._id.toString(),
      actionUrl: '/account/refunds',
    });
    void notificationDispatcherService.publishUserNotificationSafely({
      eventKey: 'refund.succeeded',
      userId: refundDoc.customer.toString(),
      aggregateType: 'refund',
      aggregateId: refundDoc._id.toString(),
      idempotencyKey: `refund.succeeded:${refundDoc._id.toString()}`,
      vars: {
        refundNumber: refundDoc.refundReference,
        formattedAmount: `INR ${paiseToRupees(refundDoc.amountPaise).toFixed(2)}`,
      },
      actionUrl: '/account/refunds',
      skipInApp: true,
    });

    if (input.req) {
      await recordSecurityAuditEvent(input.req, {
        eventType: 'refund_succeeded',
        actorUserId: input.actorId,
        action: 'refund_succeeded',
        targetResource: `refund:${refundDoc._id.toString()}`,
        outcome: 'success',
        reason: `${refundDoc.refundReference} succeeded (${refundDoc.amountPaise} paise)`,
      });
    }
  }

  public async markRefundFailed(
    refundDoc: IRefundDocument,
    input: {
      readonly failureReason: string;
      readonly actorId: string | null;
      readonly req?: Request;
    },
  ): Promise<void> {
    if (refundDoc.status === 'succeeded') {
      // Never downgrade a confirmed succeeded refund on out-of-order events
      return;
    }

    refundDoc.status = 'failed';
    refundDoc.failureReason = input.failureReason.slice(0, 500);
    refundDoc.failedAt = new Date();
    await refundDoc.save();

    if (refundDoc.returnRequest) {
      await ReturnRequestModel.updateOne(
        { _id: refundDoc.returnRequest },
        {
          $set: {
            refund: refundDoc._id,
            refundReference: refundDoc.refundReference,
          },
        },
      ).exec();
    }

    if (refundDoc.cancellationRequest) {
      await CancellationRequestModel.updateOne(
        { _id: refundDoc.cancellationRequest },
        {
          $set: {
            refund: refundDoc._id,
            refundReference: refundDoc.refundReference,
            refundAmountPaise: refundDoc.amountPaise,
          },
        },
      ).exec();
      await OrderModel.updateOne(
        { _id: refundDoc.order },
        {
          $set: {
            'cancellation.refundStatus': 'failed',
            'cancellation.refundReference': refundDoc.refundReference,
          },
        },
      ).exec();
    }

    await couponRedemptionService
      .applyPostOrderDisposition({
        orderId: refundDoc.order.toString(),
        scenario: 'refund_failed',
        restoreAllowedByPolicy: false,
        actorId: input.actorId,
        reason: `Refund ${refundDoc.refundReference} failed: ${input.failureReason}`,
      })
      .catch(() => undefined);

    await notificationService.emitInAppNotification({
      userId: refundDoc.customer.toString(),
      eventType: 'refund_failed',
      title: `Refund ${refundDoc.refundReference} requires attention`,
      message: `Refund for order ${refundDoc.orderNumber} encountered an issue and will be retried safely.`,
      entityType: 'refund',
      entityId: refundDoc._id.toString(),
      actionUrl: '/account/refunds',
    });
    void notificationDispatcherService.publishUserNotificationSafely({
      eventKey: 'refund.failed',
      userId: refundDoc.customer.toString(),
      aggregateType: 'refund',
      aggregateId: refundDoc._id.toString(),
      idempotencyKey: `refund.failed:${refundDoc._id.toString()}:${Date.now()}`,
      vars: { refundNumber: refundDoc.refundReference, reason: input.failureReason },
      actionUrl: '/account/refunds',
      skipInApp: true,
    });
    void notificationDispatcherService.publishAdminAlertSafely({
      eventKey: 'refund.failed',
      requiredPermission: 'refunds:read',
      aggregateType: 'refund',
      aggregateId: refundDoc._id.toString(),
      idempotencyKey: `admin.refund.failed:${refundDoc._id.toString()}:${Date.now()}`,
      vars: { refundNumber: refundDoc.refundReference, reason: input.failureReason },
      title: `Refund failed (${refundDoc.refundReference})`,
      message: `Refund ${refundDoc.refundReference} for order ${refundDoc.orderNumber} failed: ${input.failureReason}`,
      actionUrl: '/admin/returns-refunds',
    });

    if (input.req) {
      await recordSecurityAuditEvent(input.req, {
        eventType: 'refund_failed',
        actorUserId: input.actorId,
        action: 'refund_failed',
        targetResource: `refund:${refundDoc._id.toString()}`,
        outcome: 'failure',
        reason: `${refundDoc.refundReference}: ${input.failureReason.slice(0, 200)}`,
      });
    }
  }

  public async syncRefundFromWebhookPayload(input: {
    readonly eventType: string;
    readonly providerRefundId: string | undefined;
    readonly providerPaymentId: string | undefined;
    readonly amountMinor: number | undefined;
    readonly status: string | undefined;
    readonly errorDescription?: string | undefined;
    readonly req?: Request;
  }): Promise<void> {
    if (!input.providerRefundId && !input.providerPaymentId) {
      return;
    }

    let refundDoc = input.providerRefundId
      ? await RefundModel.findOne({ providerRefundId: input.providerRefundId }).exec()
      : null;

    if (!refundDoc && input.providerPaymentId) {
      refundDoc = await RefundModel.findOne({
        providerPaymentId: input.providerPaymentId,
        status: { $in: ['requested', 'pending', 'processing'] },
      })
        .sort({ createdAt: -1 })
        .exec();
    }

    if (!refundDoc) {
      return;
    }

    if (input.eventType === 'refund.processed') {
      await this.markRefundSucceeded(refundDoc, {
        providerRefundId: input.providerRefundId,
        actorId: null,
        req: input.req,
      });
    } else if (input.eventType === 'refund.failed') {
      await this.markRefundFailed(refundDoc, {
        failureReason:
          input.errorDescription ||
          `Gateway reported refund failure (${input.status ?? 'failed'}).`,
        actorId: null,
        req: input.req,
      });
    } else if (input.eventType === 'refund.created') {
      // Handle out-of-order: do not downgrade succeeded or failed
      if (canTransitionRefundStatus(refundDoc.status, 'processing')) {
        if (input.providerRefundId && !refundDoc.providerRefundId) {
          refundDoc.providerRefundId = input.providerRefundId;
        }
        refundDoc.status = 'processing';
        await refundDoc.save();
        await this.linkReturnOrCancellationPending(refundDoc);
      }
    }
  }

  public async processDedicatedRefundWebhook(input: {
    readonly providerName: string;
    readonly rawBody: Buffer;
    readonly signatureHeader: string | undefined;
    readonly eventIdHeader: string | undefined;
    readonly req?: Request;
    readonly providerOverride?: PaymentGatewayProvider;
  }): Promise<{ readonly acknowledged: boolean; readonly duplicate: boolean }> {
    const provider = input.providerOverride ?? this.defaultProvider;
    if (input.providerName.toLowerCase() !== provider.name) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `Unsupported refund webhook provider "${input.providerName}"`,
      );
    }

    const signature = (input.signatureHeader ?? '').trim();
    if (!signature) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Missing webhook signature header');
    }

    const rawText = input.rawBody.toString('utf8');
    if (!provider.verifyWebhookSignature(rawText, signature)) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Invalid webhook signature');
    }

    let parsed: {
      readonly event?: string;
      readonly payload?: {
        readonly refund?: {
          readonly entity?: {
            readonly id?: string;
            readonly payment_id?: string;
            readonly amount?: number;
            readonly status?: string;
            readonly error_description?: string;
          };
        };
      };
    };
    try {
      parsed = JSON.parse(rawText) as typeof parsed;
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
      `rfw_sha_${crypto.createHash('sha256').update(rawText).digest('hex').slice(0, 32)}`;

    const refundEntity = parsed.payload?.refund?.entity;

    let eventRecord;
    try {
      eventRecord = await this.paymentRepository.recordEvent({
        paymentId: null,
        provider: provider.name,
        providerEventId,
        eventType,
        processingStatus: 'received',
        safePayloadMetadata: {
          providerRefundId: refundEntity?.id ?? null,
          providerPaymentId: refundEntity?.payment_id ?? null,
          amountMinor: refundEntity?.amount ?? null,
        },
      });
    } catch (err) {
      if ((err as { code?: number })?.code === 11000) {
        const existingEvent =
          await this.paymentRepository.findEventByProviderEventId(providerEventId);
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
      await this.syncRefundFromWebhookPayload({
        eventType,
        providerRefundId: refundEntity?.id,
        providerPaymentId: refundEntity?.payment_id,
        amountMinor: refundEntity?.amount,
        status: refundEntity?.status,
        errorDescription: refundEntity?.error_description,
        req: input.req,
      });

      eventRecord.processingStatus = 'processed';
      eventRecord.processedAt = new Date();
      eventRecord.errorMessage = null;
      await this.paymentRepository.saveEvent(eventRecord);
      return { acknowledged: true, duplicate: false };
    } catch (err) {
      eventRecord.processingStatus = 'failed';
      eventRecord.errorMessage =
        err instanceof Error ? err.message.slice(0, 280) : 'Refund webhook error';
      await this.paymentRepository.saveEvent(eventRecord);
      throw err;
    }
  }

  public async listCustomerRefunds(
    customerId: string,
    query: { readonly page: number; readonly limit: number; readonly status?: RefundStatus },
  ): Promise<CustomerRefundsListResponseDto> {
    const filter: Record<string, unknown> = {
      customer: new mongoose.Types.ObjectId(customerId),
    };
    if (query.status) filter['status'] = query.status;

    const skip = (query.page - 1) * query.limit;
    const [docs, totalItems] = await Promise.all([
      RefundModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(query.limit).exec(),
      RefundModel.countDocuments(filter).exec(),
    ]);

    return {
      refunds: docs.map((d) => mapRefundToDto(d)),
      pagination: buildPaginationMeta(query.page, query.limit, totalItems),
    };
  }

  public async getCustomerRefundDetail(
    actor: AuthorizedSubject,
    refundIdentifier: string,
  ): Promise<RefundDto> {
    const doc = mongoose.isValidObjectId(refundIdentifier)
      ? await RefundModel.findById(refundIdentifier).exec()
      : await RefundModel.findOne({
          refundReference: refundIdentifier.trim().toUpperCase(),
        }).exec();
    if (!doc || doc.customer.toString() !== actor.id) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Refund not found');
    }
    return mapRefundToDto(doc);
  }

  public async listAdminRefunds(query: {
    readonly page: number;
    readonly limit: number;
    readonly status?: RefundStatus;
    readonly search?: string;
  }): Promise<AdminRefundsListResponseDto> {
    const filter: Record<string, unknown> = {};
    if (query.status) filter['status'] = query.status;
    if (query.search) {
      const rx = new RegExp(escapeRegex(query.search), 'i');
      filter['$or'] = [{ refundReference: rx }, { orderNumber: rx }, { providerRefundId: rx }];
    }

    const skip = (query.page - 1) * query.limit;
    const [
      docs,
      totalItems,
      totalRefunds,
      pendingRefunds,
      succeededRefunds,
      failedRefunds,
      sumAgg,
    ] = await Promise.all([
      RefundModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(query.limit).exec(),
      RefundModel.countDocuments(filter).exec(),
      RefundModel.countDocuments({}).exec(),
      RefundModel.countDocuments({
        status: { $in: ['requested', 'pending', 'processing'] },
      }).exec(),
      RefundModel.countDocuments({ status: 'succeeded' }).exec(),
      RefundModel.countDocuments({ status: 'failed' }).exec(),
      RefundModel.aggregate<{ totalPaise: number }>([
        { $match: { status: 'succeeded' } },
        { $group: { _id: null, totalPaise: { $sum: '$amountPaise' } } },
      ]).exec(),
    ]);

    const totalRefundedAmountPaise = sumAgg[0]?.totalPaise ?? 0;
    const refunds = await Promise.all(docs.map((d) => this.hydrateRefundDto(d)));

    return {
      refunds,
      pagination: buildPaginationMeta(query.page, query.limit, totalItems),
      summary: {
        totalRefunds,
        pendingRefunds,
        succeededRefunds,
        failedRefunds,
        totalRefundedAmountPaise,
        totalRefundedAmount: paiseToRupees(totalRefundedAmountPaise),
      },
    };
  }

  public async getAdminRefundDetail(refundIdentifier: string): Promise<RefundDto> {
    const doc = mongoose.isValidObjectId(refundIdentifier)
      ? await RefundModel.findById(refundIdentifier).exec()
      : await RefundModel.findOne({
          refundReference: refundIdentifier.trim().toUpperCase(),
        }).exec();
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Refund not found');
    }
    return this.hydrateRefundDto(doc);
  }
}

export const refundService = new RefundService();
