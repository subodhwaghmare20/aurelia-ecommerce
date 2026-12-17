import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { databaseConfig } from '../../../config/database.config';
import { envConfig } from '../../../config/env.config';
import { HealthController } from '../../../controllers/health.controller';
import { BrandModel } from '../../../modules/brands/models/brand.model';
import { CartModel } from '../../cart/models/cart.model';
import { CheckoutSessionModel } from '../../checkout/models/checkout-session.model';
import { CouponRedemptionModel } from '../../promotions/models/coupon-redemption.model';
import { CouponModel } from '../../promotions/models/coupon.model';
import { PromotionCampaignModel } from '../../promotions/models/promotion-campaign.model';
import type { HealthService } from '../../../services/health.service';
import { productionMaintenanceService } from '../../../services/production-maintenance.service';
import { UserModel } from '../../../modules/users/models/user.model';

const runTag = crypto.randomBytes(3).toString('hex');

function mockExpressResponse(): {
  statusCode: number;
  payload: unknown;
  res: Response;
} {
  const holder: { statusCode: number; payload: unknown } = { statusCode: 0, payload: null };
  const res = {
    status(code: number) {
      holder.statusCode = code;
      return this;
    },
    json(body: unknown) {
      holder.payload = body;
      return this;
    },
  } as unknown as Response;

  return {
    get statusCode() {
      return holder.statusCode;
    },
    get payload() {
      return holder.payload;
    },
    res,
  };
}

describe('Module 25 Production Readiness, Health Probes & Maintenance Sweeps', () => {
  beforeAll(async () => {
    await mongoose.connect(databaseConfig.uri, databaseConfig.options);
  });

  afterAll(async () => {
    await Promise.all([
      CouponRedemptionModel.deleteMany({}),
      CouponModel.deleteMany({}),
      PromotionCampaignModel.deleteMany({}),
      CheckoutSessionModel.deleteMany({}),
      CartModel.deleteMany({}),
      BrandModel.deleteMany({}),
      UserModel.deleteMany({}),
    ]);
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await Promise.all([
      CouponRedemptionModel.deleteMany({}),
      CouponModel.deleteMany({}),
      PromotionCampaignModel.deleteMany({}),
      CheckoutSessionModel.deleteMany({}),
      CartModel.deleteMany({}),
    ]);
  });

  it('returns HTTP 200 when database is connected and 503 when degraded without leaking secrets', async () => {
    const healthyService = {
      getHealthStatus: () =>
        Promise.resolve({
          application: envConfig.appName,
          apiStatus: 'operational' as const,
          serverStatus: 'running' as const,
          databaseStatus: 'connected' as const,
          environment: envConfig.nodeEnv,
          timestamp: new Date().toISOString(),
        }),
    } as unknown as HealthService;

    const degradedService = {
      getHealthStatus: () =>
        Promise.resolve({
          application: envConfig.appName,
          apiStatus: 'degraded' as const,
          serverStatus: 'running' as const,
          databaseStatus: 'disconnected' as const,
          environment: envConfig.nodeEnv,
          timestamp: new Date().toISOString(),
        }),
    } as unknown as HealthService;

    const okOut = mockExpressResponse();
    await new HealthController(healthyService).getHealth({} as Request, okOut.res);
    expect(okOut.statusCode).toBe(200);
    expect(JSON.stringify(okOut.payload)).not.toContain('mongodb');

    const failOut = mockExpressResponse();
    await new HealthController(degradedService).getHealth({} as Request, failOut.res);
    expect(failOut.statusCode).toBe(503);
  });

  it('expires overdue checkout sessions and releases stale pending coupon holds idempotently', async () => {
    const adminId = new mongoose.Types.ObjectId();
    const customerId = new mongoose.Types.ObjectId();
    const cartId = new mongoose.Types.ObjectId();
    const now = new Date();
    const past = new Date(now.getTime() - 3600_000);
    const future = new Date(now.getTime() + 3600_000);

    const activeOverdueCoupon = await CouponModel.create({
      name: 'Overdue Coupon QA',
      code: `QAOVERDUE${runTag.toUpperCase()}`,
      description: 'Overdue active coupon',
      discountType: 'fixed_amount',
      discountValue: 10000,
      minCartAmountPaise: 0,
      startsAt: new Date(past.getTime() - 7200_000),
      expiresAt: past,
      totalUsageLimit: 10,
      perCustomerUsageLimit: 2,
      currentUsageCount: 1,
      status: 'active',
      createdBy: adminId,
      updatedBy: adminId,
    });

    const overdueCampaign = await PromotionCampaignModel.create({
      name: `Overdue Campaign ${runTag}`,
      slug: `overdue-campaign-${runTag}`,
      description: 'Overdue campaign',
      promotionType: 'cart_discount',
      discountMode: 'percentage',
      discountValue: 10,
      startsAt: new Date(past.getTime() - 7200_000),
      expiresAt: past,
      priority: 1,
      status: 'active',
      createdBy: adminId,
      updatedBy: adminId,
    });

    const validFutureCoupon = await CouponModel.create({
      name: 'Valid Coupon QA',
      code: `QAVALID${runTag.toUpperCase()}`,
      description: 'Active future coupon',
      discountType: 'fixed_amount',
      discountValue: 15000,
      minCartAmountPaise: 0,
      startsAt: past,
      expiresAt: future,
      totalUsageLimit: 5,
      perCustomerUsageLimit: 1,
      currentUsageCount: 1,
      status: 'active',
      createdBy: adminId,
      updatedBy: adminId,
    });

    const expiredCheckout = await CheckoutSessionModel.create({
      user: customerId,
      checkoutReference: `CHK-EXP-${runTag}`,
      cartReference: cartId,
      integrityDigest: 'digest-qa-expired',
      status: 'payment_ready',
      expiresAt: past,
    });

    const liveCheckout = await CheckoutSessionModel.create({
      user: customerId,
      checkoutReference: `CHK-LIVE-${runTag}`,
      cartReference: cartId,
      integrityDigest: 'digest-qa-live',
      status: 'payment_ready',
      expiresAt: future,
    });

    await CouponRedemptionModel.create([
      {
        coupon: validFutureCoupon._id,
        customer: customerId,
        checkoutSession: expiredCheckout._id,
        payment: new mongoose.Types.ObjectId(),
        couponCodeSnapshot: validFutureCoupon.code,
        discountAmountPaise: 15000,
        shippingDiscountPaise: 0,
        status: 'pending',
        idempotencyKey: `maint-exp-${runTag}`,
        reservedAt: past,
      },
      {
        coupon: validFutureCoupon._id,
        customer: customerId,
        checkoutSession: liveCheckout._id,
        payment: new mongoose.Types.ObjectId(),
        couponCodeSnapshot: validFutureCoupon.code,
        discountAmountPaise: 15000,
        shippingDiscountPaise: 0,
        status: 'pending',
        idempotencyKey: `maint-live-${runTag}`,
        reservedAt: now,
      },
    ]);

    const firstSweep = await productionMaintenanceService.runSweepOnce(now);
    expect(firstSweep.expiredCheckoutSessions).toBe(1);
    expect(firstSweep.releasedPendingCouponRedemptions).toBe(1);
    expect(firstSweep.expiredCoupons).toBe(1);
    expect(firstSweep.expiredCampaigns).toBe(1);

    // Second sweep is strictly idempotent
    const secondSweep = await productionMaintenanceService.runSweepOnce(now);
    expect(secondSweep.expiredCheckoutSessions).toBe(0);
    expect(secondSweep.releasedPendingCouponRedemptions).toBe(0);

    const updatedCoupon = await CouponModel.findById(validFutureCoupon._id).lean().exec();
    expect(updatedCoupon?.status).toBe('active');
    expect(updatedCoupon?.currentUsageCount).toBe(0);

    const lapsedCoupon = await CouponModel.findById(activeOverdueCoupon._id).lean().exec();
    expect(lapsedCoupon?.status).toBe('expired');

    const lapsedCampaign = await PromotionCampaignModel.findById(overdueCampaign._id).lean().exec();
    expect(lapsedCampaign?.status).toBe('expired');
  });
});
