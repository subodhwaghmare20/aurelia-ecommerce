import { envConfig } from '../config/env.config';
import { CheckoutSessionModel } from '../features/checkout/models/checkout-session.model';
import { CouponRedemptionModel } from '../features/promotions/models/coupon-redemption.model';
import { CouponModel } from '../features/promotions/models/coupon.model';
import { PromotionCampaignModel } from '../features/promotions/models/promotion-campaign.model';
import { couponRedemptionService } from '../features/promotions/services/coupon-redemption.service';
import { logger } from '../utils/logger.util';

const LOG_CONTEXT = 'ProductionMaintenance';

export interface MaintenanceSweepSummary {
  readonly expiredCheckoutSessions: number;
  readonly releasedPendingCouponRedemptions: number;
  readonly expiredCoupons: number;
  readonly expiredCampaigns: number;
}

/**
 * Idempotent periodic maintenance worker for production hygiene:
 * - Expires overdue unpaid checkout sessions without deleting audit history
 * - Releases abandoned pending coupon redemptions tied to expired checkout sessions
 * - Transitions lapsed active coupons and promotion campaigns to expired status
 */
export class ProductionMaintenanceService {
  private workerTimer: ReturnType<typeof setInterval> | null = null;
  private isRunning = false;

  public startWorker(): void {
    if (!envConfig.maintenanceWorkerEnabled || this.workerTimer) {
      return;
    }

    this.workerTimer = setInterval(() => {
      void this.runSweepSafely();
    }, envConfig.maintenanceWorkerIntervalMs);
    this.workerTimer.unref?.();

    logger.info(
      LOG_CONTEXT,
      `Started production maintenance worker every ${envConfig.maintenanceWorkerIntervalMs}ms`,
    );
  }

  public stopWorker(): void {
    if (this.workerTimer) {
      clearInterval(this.workerTimer);
      this.workerTimer = null;
      logger.info(LOG_CONTEXT, 'Stopped production maintenance worker.');
    }
  }

  public async runSweepOnce(now: Date = new Date()): Promise<MaintenanceSweepSummary> {
    const expiredSessionsResult = await CheckoutSessionModel.updateMany(
      {
        status: {
          $in: ['address_pending', 'shipping_pending', 'review_ready', 'payment_ready'],
        },
        expiresAt: { $lte: now },
      },
      {
        $set: { status: 'expired' },
      },
    ).exec();

    const expiredCheckoutSessions = await CheckoutSessionModel.find({
      status: 'expired',
    })
      .select('_id')
      .limit(200)
      .lean()
      .exec();

    let releasedPendingCouponRedemptions = 0;
    if (expiredCheckoutSessions.length > 0) {
      const expiredSessionIds = expiredCheckoutSessions.map((doc) => doc._id);
      const pendingSessionRefs = await CouponRedemptionModel.distinct('checkoutSession', {
        checkoutSession: { $in: expiredSessionIds },
        status: 'pending',
      }).exec();

      for (const sessionRef of pendingSessionRefs) {
        if (!sessionRef) continue;
        releasedPendingCouponRedemptions +=
          await couponRedemptionService.releasePendingRedemptionsForSession(
            String(sessionRef),
            'Checkout session expired before payment confirmation',
          );
      }
    }

    const [expiredCouponsResult, expiredCampaignsResult] = await Promise.all([
      CouponModel.updateMany(
        { status: 'active', expiresAt: { $lt: now } },
        { $set: { status: 'expired' } },
      ).exec(),
      PromotionCampaignModel.updateMany(
        { status: 'active', expiresAt: { $lt: now } },
        { $set: { status: 'expired' } },
      ).exec(),
    ]);

    return {
      expiredCheckoutSessions: expiredSessionsResult.modifiedCount ?? 0,
      releasedPendingCouponRedemptions,
      expiredCoupons: expiredCouponsResult.modifiedCount ?? 0,
      expiredCampaigns: expiredCampaignsResult.modifiedCount ?? 0,
    };
  }

  private async runSweepSafely(): Promise<void> {
    if (this.isRunning) {
      return;
    }
    this.isRunning = true;
    try {
      const summary = await this.runSweepOnce();
      const totalChanges =
        summary.expiredCheckoutSessions +
        summary.releasedPendingCouponRedemptions +
        summary.expiredCoupons +
        summary.expiredCampaigns;

      if (totalChanges > 0) {
        logger.info(
          LOG_CONTEXT,
          `Sweep updated checkout=${summary.expiredCheckoutSessions}, releasedCoupons=${summary.releasedPendingCouponRedemptions}, expiredCoupons=${summary.expiredCoupons}, expiredCampaigns=${summary.expiredCampaigns}`,
        );
      }
    } catch (error) {
      logger.error(LOG_CONTEXT, 'Scheduled maintenance sweep failed.', error);
    } finally {
      this.isRunning = false;
    }
  }
}

export const productionMaintenanceService = new ProductionMaintenanceService();
