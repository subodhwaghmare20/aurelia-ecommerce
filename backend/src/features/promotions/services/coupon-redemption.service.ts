import mongoose, { type ClientSession } from 'mongoose';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { AuthAuditLogModel } from '../../../modules/users/models/auth-audit-log.model';
import { ApiError } from '../../../utils/api-error.util';
import { executeWithOptionalTransaction } from '../../orders/utils/transaction.util';
import {
  CouponRedemptionModel,
  type ICouponRedemptionDocument,
} from '../models/coupon-redemption.model';
import { CouponModel } from '../models/coupon.model';
import { PromotionCampaignModel } from '../models/promotion-campaign.model';
import type {
  AppliedCampaignSnapshotDto,
  AppliedCouponSnapshotDto,
} from '../types/promotion.types';

export class CouponRedemptionService {
  /**
   * Reserves pending coupon redemptions atomically when payment initiation begins.
   * Uses conditional MongoDB updates on totalUsageLimit and idempotency keys per (payment, coupon)
   * so concurrent requests can never exceed totalUsageLimit or create duplicate redemptions.
   */
  public async reservePendingRedemptionsForPayment(input: {
    readonly customerId: string;
    readonly checkoutSessionId: string;
    readonly paymentId: string;
    readonly appliedCoupons: readonly AppliedCouponSnapshotDto[];
  }): Promise<readonly ICouponRedemptionDocument[]> {
    if (input.appliedCoupons.length === 0) {
      return [];
    }

    const customerObjId = new mongoose.Types.ObjectId(input.customerId);
    const sessionObjId = new mongoose.Types.ObjectId(input.checkoutSessionId);
    const paymentObjId = new mongoose.Types.ObjectId(input.paymentId);

    // If payment retries occurred on the same checkout session, release any stale pending redemptions first
    await this.releasePendingRedemptionsForSession(
      input.checkoutSessionId,
      'Released before new payment attempt initiation',
      input.paymentId,
    );

    const reserved: ICouponRedemptionDocument[] = [];
    const newlyIncrementedCouponIds: string[] = [];

    try {
      await executeWithOptionalTransaction(async (txSession) => {
        for (const couponSnap of input.appliedCoupons) {
          const couponObjId = new mongoose.Types.ObjectId(couponSnap.couponId);
          const idempotencyKey = `redeem:${input.checkoutSessionId}:${input.paymentId}:${couponSnap.couponId}`;

          const existing = await CouponRedemptionModel.findOne({ idempotencyKey })
            .session(txSession ?? null)
            .exec();
          if (existing) {
            reserved.push(existing);
            continue;
          }

          // Re-check per-customer usage limit against active/confirmed redemptions
          const couponDoc = await CouponModel.findById(couponObjId)
            .session(txSession ?? null)
            .exec();
          if (!couponDoc) {
            throw new ApiError(
              HTTP_STATUS.CONFLICT,
              `Coupon "${couponSnap.code}" is no longer available.`,
            );
          }

          if (couponDoc.perCustomerUsageLimit !== null) {
            const usedByCustomer = await CouponRedemptionModel.countDocuments({
              coupon: couponObjId,
              customer: customerObjId,
              status: { $in: ['pending', 'confirmed'] },
            })
              .session(txSession ?? null)
              .exec();
            if (usedByCustomer >= couponDoc.perCustomerUsageLimit) {
              throw new ApiError(
                HTTP_STATUS.CONFLICT,
                `Coupon "${couponSnap.code}" per-customer usage limit has been reached.`,
              );
            }
          }

          // Atomic conditional increment guarding totalUsageLimit against concurrent checkouts
          const now = new Date();
          const atomicCoupon = await CouponModel.findOneAndUpdate(
            {
              _id: couponObjId,
              status: 'active',
              startsAt: { $lte: now },
              expiresAt: { $gte: now },
              $or: [
                { totalUsageLimit: null },
                { $expr: { $lt: ['$currentUsageCount', '$totalUsageLimit'] } },
              ],
            },
            { $inc: { currentUsageCount: 1 } },
            { returnDocument: 'after', session: txSession ?? undefined },
          ).exec();

          if (!atomicCoupon) {
            throw new ApiError(
              HTTP_STATUS.CONFLICT,
              `Coupon "${couponSnap.code}" usage limit reached or promotion expired.`,
              [{ field: 'coupon', message: 'COUPON_USAGE_LIMIT_REACHED' }],
            );
          }

          if (!txSession) {
            newlyIncrementedCouponIds.push(couponSnap.couponId);
          }

          const created = await new CouponRedemptionModel({
            coupon: couponObjId,
            customer: customerObjId,
            checkoutSession: sessionObjId,
            payment: paymentObjId,
            couponCodeSnapshot: couponSnap.code,
            discountAmountPaise: couponSnap.discountAmountPaise,
            shippingDiscountPaise: couponSnap.shippingDiscountPaise,
            status: 'pending',
            idempotencyKey,
            reservedAt: now,
          }).save({ session: txSession ?? undefined });

          reserved.push(created);

          await AuthAuditLogModel.create(
            [
              {
                eventType: 'coupon_redemption_pending',
                customerId: customerObjId,
                actorUserId: customerObjId,
                action: `Reserved coupon ${couponSnap.code}`,
                targetResource: `coupon:${couponSnap.couponId}`,
                outcome: 'success',
                reason: `Pending redemption reserved for payment ${input.paymentId}`,
              },
            ],
            { session: txSession ?? undefined },
          ).catch(() => undefined);
        }
      });

      return reserved;
    } catch (err) {
      // Standalone compensation if multi-coupon loop failed halfway without replica set tx
      if (newlyIncrementedCouponIds.length > 0) {
        for (const cId of newlyIncrementedCouponIds) {
          await CouponModel.updateOne(
            { _id: new mongoose.Types.ObjectId(cId), currentUsageCount: { $gt: 0 } },
            { $inc: { currentUsageCount: -1 } },
          )
            .exec()
            .catch(() => undefined);
        }
        await CouponRedemptionModel.updateMany(
          { payment: paymentObjId, status: 'pending' },
          {
            $set: {
              status: 'released',
              releasedAt: new Date(),
              failureReason: 'Compensated partial reservation failure',
            },
          },
        )
          .exec()
          .catch(() => undefined);
      }
      throw err;
    }
  }

  /**
   * Confirms pending redemptions during atomic Order placement, or acquires+confirms cleanly
   * if order placement occurs in a flow where pending redemption wasn't pre-created.
   */
  public async confirmRedemptionsForOrder(
    input: {
      readonly customerId: string;
      readonly checkoutSessionId: string;
      readonly paymentId: string;
      readonly orderId: string;
      readonly orderNumber: string;
      readonly appliedCoupons: readonly AppliedCouponSnapshotDto[];
      readonly appliedCampaigns: readonly AppliedCampaignSnapshotDto[];
    },
    txSession: ClientSession | null,
  ): Promise<void> {
    const now = new Date();
    const customerObjId = new mongoose.Types.ObjectId(input.customerId);
    const sessionObjId = new mongoose.Types.ObjectId(input.checkoutSessionId);
    const paymentObjId = new mongoose.Types.ObjectId(input.paymentId);
    const orderObjId = new mongoose.Types.ObjectId(input.orderId);

    // 1. Update campaign usage counters atomically when order confirms
    for (const campaignSnap of input.appliedCampaigns) {
      const updatedCamp = await PromotionCampaignModel.findOneAndUpdate(
        {
          _id: new mongoose.Types.ObjectId(campaignSnap.campaignId),
          status: 'active',
          $or: [
            { totalUsageLimit: null },
            { $expr: { $lt: ['$currentUsageCount', '$totalUsageLimit'] } },
          ],
        },
        { $inc: { currentUsageCount: 1 } },
        { returnDocument: 'after', session: txSession ?? undefined },
      ).exec();

      if (!updatedCamp) {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          `Promotional offer "${campaignSnap.name}" usage capacity has ended.`,
        );
      }
    }

    // 2. Confirm or atomically reserve+confirm applied coupons
    for (const couponSnap of input.appliedCoupons) {
      const couponObjId = new mongoose.Types.ObjectId(couponSnap.couponId);

      // Try upgrading matching pending redemption for this payment/session first
      const pendingDoc = await CouponRedemptionModel.findOneAndUpdate(
        {
          coupon: couponObjId,
          customer: customerObjId,
          checkoutSession: sessionObjId,
          payment: paymentObjId,
          status: 'pending',
        },
        {
          $set: {
            status: 'confirmed',
            order: orderObjId,
            orderNumber: input.orderNumber,
            discountAmountPaise: couponSnap.discountAmountPaise,
            shippingDiscountPaise: couponSnap.shippingDiscountPaise,
            confirmedAt: now,
          },
        },
        { returnDocument: 'after', session: txSession ?? undefined },
      ).exec();

      if (!pendingDoc) {
        // Check if already confirmed idempotently for this order
        const alreadyConfirmed = await CouponRedemptionModel.findOne({
          order: orderObjId,
          coupon: couponObjId,
          status: 'confirmed',
        })
          .session(txSession ?? null)
          .exec();

        if (!alreadyConfirmed) {
          // Atomic reserve + confirm (e.g. if direct payment bypass or released retry re-acquired)
          const atomicCoupon = await CouponModel.findOneAndUpdate(
            {
              _id: couponObjId,
              status: 'active',
              startsAt: { $lte: now },
              expiresAt: { $gte: now },
              $or: [
                { totalUsageLimit: null },
                { $expr: { $lt: ['$currentUsageCount', '$totalUsageLimit'] } },
              ],
            },
            { $inc: { currentUsageCount: 1 } },
            { returnDocument: 'after', session: txSession ?? undefined },
          ).exec();

          if (!atomicCoupon) {
            throw new ApiError(
              HTTP_STATUS.CONFLICT,
              `Coupon "${couponSnap.code}" usage limit was reached before order confirmation.`,
              [{ field: 'coupon', message: 'COUPON_USAGE_LIMIT_REACHED' }],
            );
          }

          await new CouponRedemptionModel({
            coupon: couponObjId,
            customer: customerObjId,
            order: orderObjId,
            orderNumber: input.orderNumber,
            checkoutSession: sessionObjId,
            payment: paymentObjId,
            couponCodeSnapshot: couponSnap.code,
            discountAmountPaise: couponSnap.discountAmountPaise,
            shippingDiscountPaise: couponSnap.shippingDiscountPaise,
            status: 'confirmed',
            idempotencyKey: `redeem-order:${input.orderId}:${couponSnap.couponId}`,
            reservedAt: now,
            confirmedAt: now,
          }).save({ session: txSession ?? undefined });
        }
      }

      await AuthAuditLogModel.create(
        [
          {
            eventType: 'coupon_redemption_confirmed',
            customerId: customerObjId,
            actorUserId: customerObjId,
            action: `Confirmed coupon ${couponSnap.code} for order ${input.orderNumber}`,
            targetResource: `order:${input.orderId}`,
            outcome: 'success',
            reason: `Discount ${couponSnap.discountAmountPaise} paise confirmed`,
          },
        ],
        { session: txSession ?? undefined },
      ).catch(() => undefined);
    }
  }

  /**
   * Releases pending coupon reservations on payment failure, timeout, or cancellation.
   * Never releases 'confirmed' redemptions once an order exists (per Module 19 policy).
   */
  public async releasePendingRedemptionsForPayment(
    paymentId: string,
    reason: string,
  ): Promise<number> {
    if (!mongoose.isValidObjectId(paymentId)) return 0;
    const paymentObjId = new mongoose.Types.ObjectId(paymentId);

    const pendingList = await CouponRedemptionModel.find({
      payment: paymentObjId,
      status: 'pending',
    }).exec();

    let releasedCount = 0;
    for (const redemption of pendingList) {
      const updated = await CouponRedemptionModel.findOneAndUpdate(
        { _id: redemption._id, status: 'pending' },
        {
          $set: {
            status: 'released',
            releasedAt: new Date(),
            failureReason: reason.slice(0, 240),
          },
        },
        { returnDocument: 'after' },
      ).exec();

      if (updated) {
        releasedCount += 1;
        await CouponModel.updateOne(
          { _id: redemption.coupon, currentUsageCount: { $gt: 0 } },
          { $inc: { currentUsageCount: -1 } },
        ).exec();

        await AuthAuditLogModel.create({
          eventType: 'coupon_redemption_released',
          customerId: redemption.customer,
          actorUserId: redemption.customer,
          action: `Released pending coupon ${redemption.couponCodeSnapshot}`,
          targetResource: `payment:${paymentId}`,
          outcome: 'success',
          reason: reason.slice(0, 240),
        }).catch(() => undefined);
      }
    }

    return releasedCount;
  }

  public async releasePendingRedemptionsForSession(
    checkoutSessionId: string,
    reason: string,
    excludePaymentId?: string,
  ): Promise<number> {
    if (!mongoose.isValidObjectId(checkoutSessionId)) return 0;
    const query: Record<string, unknown> = {
      checkoutSession: new mongoose.Types.ObjectId(checkoutSessionId),
      status: 'pending',
    };
    if (excludePaymentId && mongoose.isValidObjectId(excludePaymentId)) {
      query['payment'] = { $ne: new mongoose.Types.ObjectId(excludePaymentId) };
    }

    const pendingList = await CouponRedemptionModel.find(query).exec();
    let releasedCount = 0;
    for (const redemption of pendingList) {
      const updated = await CouponRedemptionModel.findOneAndUpdate(
        { _id: redemption._id, status: 'pending' },
        {
          $set: {
            status: 'released',
            releasedAt: new Date(),
            failureReason: reason.slice(0, 240),
          },
        },
        { returnDocument: 'after' },
      ).exec();

      if (updated) {
        releasedCount += 1;
        await CouponModel.updateOne(
          { _id: redemption.coupon, currentUsageCount: { $gt: 0 } },
          { $inc: { currentUsageCount: -1 } },
        ).exec();
      }
    }
    return releasedCount;
  }

  /**
   * Documented Module 20 Coupon & Promotion Disposition Policy:
   * - Partial cancellations, partial returns, full post-delivery returns, and failed refunds
   *   keep confirmed coupon usage intact (`confirmed`) to prevent promo abuse/farming.
   * - Only full pre-shipment order cancellations where `restoreAllowedByPolicy === true`
   *   atomically & idempotently release confirmed coupon usage back to `currentUsageCount`.
   */
  public async applyPostOrderDisposition(input: {
    readonly orderId: string;
    readonly scenario:
      | 'full_pre_ship_cancellation'
      | 'partial_cancellation'
      | 'partial_return'
      | 'full_return'
      | 'refund_succeeded'
      | 'refund_failed';
    readonly restoreAllowedByPolicy: boolean;
    readonly actorId?: string | null;
    readonly reason: string;
  }): Promise<{ readonly restoredCount: number; readonly action: 'retained' | 'released' }> {
    if (!mongoose.isValidObjectId(input.orderId)) {
      return { restoredCount: 0, action: 'retained' };
    }

    const orderObjId = new mongoose.Types.ObjectId(input.orderId);
    const shouldRelease =
      input.scenario === 'full_pre_ship_cancellation' && input.restoreAllowedByPolicy;

    if (!shouldRelease) {
      const confirmedCount = await CouponRedemptionModel.countDocuments({
        order: orderObjId,
        status: 'confirmed',
      }).exec();

      if (confirmedCount > 0) {
        await AuthAuditLogModel.create({
          eventType: 'coupon_redemption_confirmed',
          actorUserId:
            input.actorId && mongoose.isValidObjectId(input.actorId)
              ? new mongoose.Types.ObjectId(input.actorId)
              : null,
          action: `Retained confirmed coupon usage (${input.scenario})`,
          targetResource: `order:${input.orderId}`,
          outcome: 'success',
          reason: input.reason.slice(0, 240),
        }).catch(() => undefined);
      }

      return { restoredCount: 0, action: 'retained' };
    }

    const confirmedList = await CouponRedemptionModel.find({
      order: orderObjId,
      status: 'confirmed',
    }).exec();

    let restoredCount = 0;
    for (const redemption of confirmedList) {
      const updated = await CouponRedemptionModel.findOneAndUpdate(
        { _id: redemption._id, status: 'confirmed' },
        {
          $set: {
            status: 'released',
            releasedAt: new Date(),
            failureReason: input.reason.slice(0, 240),
          },
        },
        { returnDocument: 'after' },
      ).exec();

      if (updated) {
        restoredCount += 1;
        await CouponModel.updateOne(
          { _id: redemption.coupon, currentUsageCount: { $gt: 0 } },
          { $inc: { currentUsageCount: -1 } },
        ).exec();

        await AuthAuditLogModel.create({
          eventType: 'coupon_redemption_released',
          customerId: redemption.customer,
          actorUserId:
            input.actorId && mongoose.isValidObjectId(input.actorId)
              ? new mongoose.Types.ObjectId(input.actorId)
              : redemption.customer,
          action: `Released coupon ${redemption.couponCodeSnapshot} after full cancellation`,
          targetResource: `order:${input.orderId}`,
          outcome: 'success',
          reason: input.reason.slice(0, 240),
        }).catch(() => undefined);
      }
    }

    return {
      restoredCount,
      action: restoredCount > 0 ? 'released' : 'retained',
    };
  }
}

export const couponRedemptionService = new CouponRedemptionService();
