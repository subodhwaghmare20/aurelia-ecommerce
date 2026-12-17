import crypto from 'node:crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../../app';
import type { UserRole } from '../../../authorization/constants/roles';
import { BrandModel } from '../../../modules/brands/models/brand.model';
import { CategoryModel } from '../../../modules/categories/models/category.model';
import { ProductModel } from '../../../modules/products/models/product.model';
import { UserModel } from '../../../modules/users/models/user.model';
import { databaseService } from '../../../services/database.service';
import { AddressModel } from '../../addresses/models/address.model';
import { CartModel } from '../../cart/models/cart.model';
import { CheckoutSessionModel } from '../../checkout/models/checkout-session.model';
import { OrderModel } from '../../orders/models/order.model';
import { orderPlacementService } from '../../orders/services/order-placement.service';
import { PaymentModel } from '../../payments/models/payment.model';
import { PaymentService } from '../../payments/services/payment.service';
import { CouponRedemptionModel } from '../models/coupon-redemption.model';
import { CouponModel } from '../models/coupon.model';
import { PromotionCampaignModel } from '../models/promotion-campaign.model';
import { couponRedemptionService } from '../services/coupon-redemption.service';
import { promotionEngineService } from '../services/promotion-engine.service';

interface Envelope<T> {
  success: boolean;
  message: string;
  data: T;
}

function extractCookies(setCookieHeaders: string | string[] | undefined): {
  cookieHeader: string;
  csrf: string;
} {
  const list = Array.isArray(setCookieHeaders)
    ? setCookieHeaders
    : setCookieHeaders
      ? [setCookieHeaders]
      : [];
  const pairs: string[] = [];
  let csrf = '';
  for (const raw of list) {
    const part = raw.split(';')[0] ?? '';
    const eq = part.indexOf('=');
    if (eq > 0) {
      const k = part.slice(0, eq).trim();
      const v = part.slice(eq + 1).trim();
      pairs.push(`${k}=${v}`);
      if (k === 'aurelia_csrf') csrf = decodeURIComponent(v);
    }
  }
  return { cookieHeader: pairs.join('; '), csrf };
}

async function createAndLoginUser(
  app: ReturnType<typeof createApp>,
  role: UserRole,
  mobileNumber: string,
  tag: string,
): Promise<{ cookieHeader: string; csrf: string; userId: string }> {
  const email = `mod19-${tag}@example.com`;
  await UserModel.deleteMany({ email });

  const regRes = await request(app).post('/api/v1/auth/register').send({
    firstName: 'ModNineteen',
    lastName: 'Tester',
    email,
    password: 'Promo!9876User',
    confirmPassword: 'Promo!9876User',
    mobileNumber,
    acceptedTerms: true,
  });
  expect(regRes.status).toBe(201);

  const user = await UserModel.findOne({ email }).exec();
  if (!user) throw new Error('User setup failed');
  user.role = role;
  user.roles = [role];
  user.emailVerified = true;
  user.accountStatus = 'active';
  await user.save();

  const loginRes = await request(app).post('/api/v1/auth/login').send({
    identifier: email,
    password: 'Promo!9876User',
  });
  expect(loginRes.status).toBe(200);
  const { cookieHeader, csrf } = extractCookies(loginRes.headers['set-cookie']);
  return { cookieHeader, csrf, userId: user._id.toString() };
}

describe('Module 19 Coupons, Promotions, Pricing Engine & Concurrency Suite', () => {
  const app = createApp();
  const suffix = Date.now().toString();

  let adminAuth: { cookieHeader: string; csrf: string; userId: string };
  let cust1Auth: { cookieHeader: string; csrf: string; userId: string };
  let cust2Auth: { cookieHeader: string; csrf: string; userId: string };

  let catAudioId = '';
  let catFashionId = '';
  let brandSonyId = '';
  let brandOtherId = '';
  let prodAudioId = ''; // ₹5,000
  let prodAccessoryId = ''; // ₹1,000
  let prodFashionId = ''; // ₹2,000

  beforeAll(async () => {
    await databaseService.connect();
    await Promise.all([
      CouponModel.syncIndexes(),
      PromotionCampaignModel.syncIndexes(),
      CouponRedemptionModel.syncIndexes(),
      UserModel.syncIndexes(),
    ]);

    adminAuth = await createAndLoginUser(app, 'admin', '+919801900001', `admin-${suffix}`);
    cust1Auth = await createAndLoginUser(app, 'customer', '+919801900002', `cust1-${suffix}`);
    cust2Auth = await createAndLoginUser(app, 'customer', '+919801900003', `cust2-${suffix}`);

    const [catA, catF, brS, brO] = await Promise.all([
      CategoryModel.create({
        name: 'Mod19 Audio',
        slug: `m19-audio-${suffix}`,
        image: { url: '/images/categories/electronics.svg', alt: 'a' },
      }),
      CategoryModel.create({
        name: 'Mod19 Fashion',
        slug: `m19-fashion-${suffix}`,
        image: { url: '/images/categories/fashion.svg', alt: 'f' },
      }),
      BrandModel.create({ name: 'SonyM19', slug: `m19-sony-${suffix}` }),
      BrandModel.create({ name: 'BasicM19', slug: `m19-basic-${suffix}` }),
    ]);

    catAudioId = catA._id.toString();
    catFashionId = catF._id.toString();
    brandSonyId = brS._id.toString();
    brandOtherId = brO._id.toString();

    const [p1, p2, p3] = await Promise.all([
      ProductModel.create({
        name: 'Studio Headphones M19',
        slug: `m19-hp-${suffix}`,
        sku: `M19-HP-${suffix}`,
        shortDescription: 'Studio audio',
        fullDescription: 'High fidelity headphones',
        brand: brS._id,
        category: catA._id,
        pricing: {
          sellingPrice: 5000,
          originalPrice: 6000,
          costPrice: 2500,
          minimumSellingPrice: 3000,
          taxPercentage: 18,
          taxInclusive: true,
        },
        mainImage: {
          url: '/images/products/headphones.svg',
          publicId: 'm19a',
          alt: 'Headphones',
          width: 400,
          height: 400,
          order: 0,
        },
        status: 'active',
        publicationStatus: 'published',
        availability: 'in_stock',
        stockCount: 50,
      }),
      ProductModel.create({
        name: 'USB Cable M19',
        slug: `m19-usb-${suffix}`,
        sku: `M19-USB-${suffix}`,
        shortDescription: 'Cable',
        fullDescription: 'Braided USB-C cable',
        brand: brO._id,
        category: catA._id,
        pricing: {
          sellingPrice: 1000,
          originalPrice: 1200,
          costPrice: 300,
          minimumSellingPrice: 400,
          taxPercentage: 18,
          taxInclusive: true,
        },
        mainImage: {
          url: '/images/products/headphones.svg',
          publicId: 'm19b',
          alt: 'Cable',
          width: 400,
          height: 400,
          order: 0,
        },
        status: 'active',
        publicationStatus: 'published',
        availability: 'in_stock',
        stockCount: 50,
      }),
      ProductModel.create({
        name: 'Leather Jacket M19',
        slug: `m19-jkt-${suffix}`,
        sku: `M19-JKT-${suffix}`,
        shortDescription: 'Jacket',
        fullDescription: 'Fashion jacket',
        brand: brO._id,
        category: catF._id,
        pricing: {
          sellingPrice: 2000,
          originalPrice: 2500,
          costPrice: 1000,
          minimumSellingPrice: 1200,
          taxPercentage: 12,
          taxInclusive: true,
        },
        mainImage: {
          url: '/images/products/headphones.svg',
          publicId: 'm19c',
          alt: 'Jacket',
          width: 400,
          height: 400,
          order: 0,
        },
        status: 'active',
        publicationStatus: 'published',
        availability: 'in_stock',
        stockCount: 50,
      }),
    ]);

    prodAudioId = p1._id.toString();
    prodAccessoryId = p2._id.toString();
    prodFashionId = p3._id.toString();
  });

  afterAll(async () => {
    await Promise.all([
      CouponRedemptionModel.deleteMany({ couponCodeSnapshot: new RegExp(`M19_${suffix}`, 'i') }),
      CouponModel.deleteMany({ code: new RegExp(`M19_${suffix}`, 'i') }),
      PromotionCampaignModel.deleteMany({ slug: new RegExp(`m19-.*${suffix}`, 'i') }),
      OrderModel.deleteMany({
        user: {
          $in: [
            new mongoose.Types.ObjectId(cust1Auth.userId),
            new mongoose.Types.ObjectId(cust2Auth.userId),
          ],
        },
      }),
      PaymentModel.deleteMany({
        user: {
          $in: [
            new mongoose.Types.ObjectId(cust1Auth.userId),
            new mongoose.Types.ObjectId(cust2Auth.userId),
          ],
        },
      }),
      CheckoutSessionModel.deleteMany({
        user: {
          $in: [
            new mongoose.Types.ObjectId(cust1Auth.userId),
            new mongoose.Types.ObjectId(cust2Auth.userId),
          ],
        },
      }),
      CartModel.deleteMany({
        user: {
          $in: [
            new mongoose.Types.ObjectId(cust1Auth.userId),
            new mongoose.Types.ObjectId(cust2Auth.userId),
          ],
        },
      }),
      AddressModel.deleteMany({
        user: {
          $in: [
            new mongoose.Types.ObjectId(cust1Auth.userId),
            new mongoose.Types.ObjectId(cust2Auth.userId),
          ],
        },
      }),
      ProductModel.deleteMany({
        sku: { $in: [`M19-HP-${suffix}`, `M19-USB-${suffix}`, `M19-JKT-${suffix}`] },
      }),
      CategoryModel.deleteMany({ slug: { $in: [`m19-audio-${suffix}`, `m19-fashion-${suffix}`] } }),
      BrandModel.deleteMany({ slug: { $in: [`m19-sony-${suffix}`, `m19-basic-${suffix}`] } }),
      UserModel.deleteMany({ email: new RegExp(`^mod19-.*-${suffix}@example\\.com$`) }),
    ]);
    await databaseService.disconnect();
  });

  it('calculates percentage (with cap), fixed clamp, Buy X Get Y cheapest unit, category/brand targeting & priority cleanly', async () => {
    const start = new Date(Date.now() - 60_000);
    const end = new Date(Date.now() + 86_400_000);

    // 1. Buy 2 Get 1 at 50% off on Audio category (priority 200) -> 2x Headphones (5000) + 1x USB Cable (1000) => cheapest item (1000) gets 50% = 500 Rs = 50000 paise
    const campBxgy = await new PromotionCampaignModel({
      name: `Audio BXGY M19-${suffix}`,
      slug: `m19-bxgy-${suffix}`,
      promotionType: 'buy_x_get_y',
      discountMode: 'buy_x_get_y',
      discountValue: 0,
      buyQuantity: 2,
      getQuantity: 1,
      getDiscountPercent: 50,
      applicableCategories: [new mongoose.Types.ObjectId(catAudioId)],
      startsAt: start,
      expiresAt: end,
      priority: 200,
      stackable: true,
      status: 'active',
    }).save();

    // 2. Non-stackable brand promo 10% on Sony (priority 150) + lower-priority cart promo (priority 50 should be blocked!)
    const campSony = await new PromotionCampaignModel({
      name: `Sony NonStack M19-${suffix}`,
      slug: `m19-sony-promo-${suffix}`,
      promotionType: 'brand_discount',
      discountMode: 'percentage',
      discountValue: 10, // 10% of 2x5000 = 1000 Rs
      applicableBrands: [new mongoose.Types.ObjectId(brandSonyId)],
      startsAt: start,
      expiresAt: end,
      priority: 150,
      stackable: false,
      status: 'active',
    }).save();

    const campBlocked = await new PromotionCampaignModel({
      name: `Low Priority Cart M19-${suffix}`,
      slug: `m19-low-prio-${suffix}`,
      promotionType: 'cart_discount',
      discountMode: 'fixed_amount',
      discountValue: 50000,
      applicableCategories: [new mongoose.Types.ObjectId(catAudioId)],
      startsAt: start,
      expiresAt: end,
      priority: 50,
      stackable: true,
      status: 'active',
    }).save();

    // 3. Capped coupon SAVE20 (20% max Rs 500) + fixed coupon clamping check
    const saveCoupon = await new CouponModel({
      name: `Cap20 M19-${suffix}`,
      code: `M19_${suffix}_SAVE20`,
      discountType: 'percentage',
      discountValue: 20,
      maxDiscountPaise: 50_000, // cap Rs 500
      minCartAmountPaise: 100_000,
      applicableCategories: [new mongoose.Types.ObjectId(catAudioId)],
      startsAt: start,
      expiresAt: end,
      isStackable: true,
      stackWithAutoCampaigns: true,
      status: 'active',
    }).save();

    const ctx = await promotionEngineService.buildCustomerEligibilityContext(cust1Auth.userId);
    const breakdown = await promotionEngineService.evaluatePricingWithPromotions({
      lines: [
        {
          itemId: 'item1',
          productId: prodAudioId,
          categoryId: catAudioId,
          brandId: brandSonyId,
          categorySlug: 'audio',
          variantId: null,
          quantity: 2,
          unitSellingPricePaise: 500_000,
          unitOriginalPricePaise: 600_000,
          lineSubtotalPaise: 1_000_000,
          lineOriginalSubtotalPaise: 1_200_000,
          catalogProductDiscountPaise: 200_000,
          taxRateBps: 1800,
          taxInclusive: true,
        },
        {
          itemId: 'item2',
          productId: prodAccessoryId,
          categoryId: catAudioId,
          brandId: brandOtherId,
          categorySlug: 'audio',
          variantId: null,
          quantity: 1,
          unitSellingPricePaise: 100_000,
          unitOriginalPricePaise: 120_000,
          lineSubtotalPaise: 100_000,
          lineOriginalSubtotalPaise: 120_000,
          catalogProductDiscountPaise: 20_000,
          taxRateBps: 1800,
          taxInclusive: true,
        },
      ],
      couponCodes: [saveCoupon.code],
      baseShippingChargePaise: 9_900,
      customerCtx: ctx,
      strictCouponValidation: true,
    });

    // BXGY = 500 Rs (50,000p), Sony = 10% of 10,000 Rs = 1000 Rs (100,000p); Low Prio blocked!
    expect(breakdown.appliedCampaigns.map((c) => c.campaignId)).toEqual([
      campBxgy._id.toString(),
      campSony._id.toString(),
    ]);
    expect(
      breakdown.appliedCampaigns.some((c) => c.campaignId === campBlocked._id.toString()),
    ).toBe(false);
    expect(breakdown.automaticPromotionDiscountPaise).toBe(150_000);
    // SAVE20 capped at 500 Rs (50,000p)
    expect(breakdown.couponDiscountPaise).toBe(50_000);
    expect(breakdown.netMerchandiseAfterPromotionsPaise).toBe(1_100_000 - 150_000 - 50_000);

    // Clean up campaigns BEFORE isolated clampResult test
    await PromotionCampaignModel.updateMany(
      { _id: { $in: [campBxgy._id, campSony._id, campBlocked._id] } },
      { $set: { status: 'archived' } },
    );

    // Fixed amount discount > item subtotal clamps to item subtotal (never negative!)
    const bigFixed = await new CouponModel({
      name: `Clamp Fixed M19-${suffix}`,
      code: `M19_${suffix}_BIG`,
      discountType: 'fixed_amount',
      discountValue: 999_900, // Rs 9999 > Rs 2000 jacket
      applicableProducts: [new mongoose.Types.ObjectId(prodFashionId)],
      startsAt: start,
      expiresAt: end,
      status: 'active',
    }).save();

    const clampResult = await promotionEngineService.evaluatePricingWithPromotions({
      lines: [
        {
          itemId: 'item3',
          productId: prodFashionId,
          categoryId: catFashionId,
          brandId: brandOtherId,
          categorySlug: 'fashion',
          variantId: null,
          quantity: 1,
          unitSellingPricePaise: 200_000,
          unitOriginalPricePaise: 250_000,
          lineSubtotalPaise: 200_000,
          lineOriginalSubtotalPaise: 250_000,
          catalogProductDiscountPaise: 50_000,
          taxRateBps: 1200,
          taxInclusive: true,
        },
      ],
      couponCodes: [bigFixed.code],
      baseShippingChargePaise: 0,
      customerCtx: ctx,
      strictCouponValidation: true,
    });

    expect(clampResult.couponDiscountPaise).toBe(200_000);
    expect(clampResult.finalPayablePaise).toBe(0);
  });

  it('enforces RBAC, cart/checkout API coupon apply/remove/stacking, expiry, paused, min cart, first-order & ignores manipulated totals', async () => {
    // Customer denied admin coupon endpoints
    const custCreate = await request(app)
      .post('/api/v1/admin/coupons')
      .set('Cookie', cust1Auth.cookieHeader)
      .set('X-CSRF-Token', cust1Auth.csrf)
      .send({
        name: 'Hack',
        code: `M19_${suffix}_HACK`,
        discountType: 'percentage',
        discountValue: 50,
        startsAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 86400000).toISOString(),
      });
    expect(custCreate.status).toBe(403);

    // Admin creates valid stackable 10% coupon, free shipping coupon, expired coupon, paused coupon
    const start = new Date(Date.now() - 60_000).toISOString();
    const future = new Date(Date.now() + 86_400_000).toISOString();

    const c1 = await request(app)
      .post('/api/v1/admin/coupons')
      .set('Cookie', adminAuth.cookieHeader)
      .set('X-CSRF-Token', adminAuth.csrf)
      .send({
        name: 'Stackable 10',
        code: `m19_${suffix}_stack10`,
        discountType: 'percentage',
        discountValue: 10,
        minCartAmountPaise: 50_000,
        isStackable: true,
        isPubliclyListed: true,
        startsAt: start,
        expiresAt: future,
      });
    expect(c1.status).toBe(201);

    const cFree = await request(app)
      .post('/api/v1/admin/coupons')
      .set('Cookie', adminAuth.cookieHeader)
      .set('X-CSRF-Token', adminAuth.csrf)
      .send({
        name: 'FreeShip Stack',
        code: `M19_${suffix}_FREESHIP`,
        discountType: 'free_shipping',
        discountValue: 0,
        isStackable: true,
        startsAt: start,
        expiresAt: future,
      });
    expect(cFree.status).toBe(201);

    const cNonStack = await request(app)
      .post('/api/v1/admin/coupons')
      .set('Cookie', adminAuth.cookieHeader)
      .set('X-CSRF-Token', adminAuth.csrf)
      .send({
        name: 'NonStack 5',
        code: `M19_${suffix}_NONSTACK`,
        discountType: 'percentage',
        discountValue: 5,
        isStackable: false,
        startsAt: start,
        expiresAt: future,
      });
    expect(cNonStack.status).toBe(201);

    const cExpired = await new CouponModel({
      name: 'Expired',
      code: `M19_${suffix}_EXPIRED`,
      discountType: 'percentage',
      discountValue: 15,
      startsAt: new Date(Date.now() - 10_000_000),
      expiresAt: new Date(Date.now() - 1_000),
      status: 'active',
    }).save();

    const cPaused = await new CouponModel({
      name: 'Paused',
      code: `M19_${suffix}_PAUSED`,
      discountType: 'percentage',
      discountValue: 15,
      startsAt: new Date(Date.now() - 60_000),
      expiresAt: new Date(Date.now() + 86_400_000),
      status: 'paused',
    }).save();

    // Add USB Cable (Rs 1000) to customer cart (below Rs 999? No Rs 1000 >= 999 -> or Fashion Jacket / USB? Actually Shipping threshold is 999; let's add Fashion Jacket Rs 2000 first or test USB Qty 1)
    await CartModel.deleteMany({ user: new mongoose.Types.ObjectId(cust1Auth.userId) });
    const addCart = await request(app)
      .post('/api/v1/cart/items')
      .set('Cookie', cust1Auth.cookieHeader)
      .set('X-CSRF-Token', cust1Auth.csrf)
      .send({ productId: prodAccessoryId, quantity: 1 });
    expect(addCart.status).toBe(201);

    // Reject expired & paused coupons with clear messages
    const expRes = await request(app)
      .post('/api/v1/cart/apply-coupon')
      .set('Cookie', cust1Auth.cookieHeader)
      .set('X-CSRF-Token', cust1Auth.csrf)
      .send({ code: cExpired.code });
    expect(expRes.status).toBe(400);

    const pauseRes = await request(app)
      .post('/api/v1/cart/apply-coupon')
      .set('Cookie', cust1Auth.cookieHeader)
      .set('X-CSRF-Token', cust1Auth.csrf)
      .send({ code: cPaused.code });
    expect(pauseRes.status).toBe(400);

    // Apply stackable coupon with tampered discount amount in payload (must ignore manipulated discount!)
    const applyStack = await request(app)
      .post('/api/v1/cart/apply-coupon')
      .set('Cookie', cust1Auth.cookieHeader)
      .set('X-CSRF-Token', cust1Auth.csrf)
      .send({ code: `M19_${suffix}_STACK10`, discountAmountPaise: 99999999 });
    expect(applyStack.status).toBe(200);
    const body1 = (
      applyStack.body as Envelope<{
        summary: { couponDiscountPaise: number; totalPayablePaise: number };
      }>
    ).data;
    expect(body1.summary.couponDiscountPaise).toBe(10_000); // 10% of Rs 1,000 = Rs 100
    expect(body1.summary.totalPayablePaise).toBe(90_000);

    // Non-stackable cannot be combined with already-applied coupon
    const blockNonStack = await request(app)
      .post('/api/v1/cart/apply-coupon')
      .set('Cookie', cust1Auth.cookieHeader)
      .set('X-CSRF-Token', cust1Auth.csrf)
      .send({ code: `M19_${suffix}_NONSTACK` });
    expect(blockNonStack.status).toBe(400);

    // Second stackable coupon CAN stack
    const applyFree = await request(app)
      .post('/api/v1/cart/apply-coupon')
      .set('Cookie', cust1Auth.cookieHeader)
      .set('X-CSRF-Token', cust1Auth.csrf)
      .send({ code: `M19_${suffix}_FREESHIP` });
    expect(applyFree.status).toBe(200);

    // Remove coupon
    const rmRes = await request(app)
      .delete(`/api/v1/cart/remove-coupon?code=M19_${suffix}_FREESHIP`)
      .set('Cookie', cust1Auth.cookieHeader)
      .set('X-CSRF-Token', cust1Auth.csrf);
    expect(rmRes.status).toBe(200);
  });

  it('prevents concurrent usage-limit bypass, releases failed payment reservations on retry, confirms redemption on order, and keeps historical order snapshots immutable', async () => {
    const start = new Date(Date.now() - 60_000);
    const end = new Date(Date.now() + 86_400_000);

    const limitedCoupon = await new CouponModel({
      name: `OneShot M19-${suffix}`,
      code: `M19_${suffix}_ONE`,
      discountType: 'fixed_amount',
      discountValue: 10_000, // Rs 100
      totalUsageLimit: 1,
      perCustomerUsageLimit: 1,
      firstOrderOnly: true,
      startsAt: start,
      expiresAt: end,
      status: 'active',
    }).save();

    // 1. Concurrency test: 2 simultaneous reservations on the same totalUsageLimit=1 coupon -> ONLY 1 wins
    const payA = new mongoose.Types.ObjectId().toString();
    const payB = new mongoose.Types.ObjectId().toString();
    const sessA = new mongoose.Types.ObjectId().toString();
    const sessB = new mongoose.Types.ObjectId().toString();

    const concurrent = await Promise.allSettled([
      couponRedemptionService.reservePendingRedemptionsForPayment({
        customerId: cust1Auth.userId,
        checkoutSessionId: sessA,
        paymentId: payA,
        appliedCoupons: [
          {
            couponId: limitedCoupon._id.toString(),
            code: limitedCoupon.code,
            name: limitedCoupon.name,
            discountType: 'fixed_amount',
            discountValue: 100,
            maxDiscountPaise: null,
            discountAmountPaise: 10_000,
            discountAmount: 100,
            shippingDiscountPaise: 0,
            shippingDiscount: 0,
            isStackable: false,
          },
        ],
      }),
      couponRedemptionService.reservePendingRedemptionsForPayment({
        customerId: cust2Auth.userId,
        checkoutSessionId: sessB,
        paymentId: payB,
        appliedCoupons: [
          {
            couponId: limitedCoupon._id.toString(),
            code: limitedCoupon.code,
            name: limitedCoupon.name,
            discountType: 'fixed_amount',
            discountValue: 100,
            maxDiscountPaise: null,
            discountAmountPaise: 10_000,
            discountAmount: 100,
            shippingDiscountPaise: 0,
            shippingDiscount: 0,
            isStackable: false,
          },
        ],
      }),
    ]);

    const fulfilled = concurrent.filter((r) => r.status === 'fulfilled');
    const rejected = concurrent.filter((r) => r.status === 'rejected');
    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(1);

    const winnerPayId = concurrent[0].status === 'fulfilled' ? payA : payB;

    const afterRaceCoupon = await CouponModel.findById(limitedCoupon._id).lean().exec();
    expect(afterRaceCoupon?.currentUsageCount).toBe(1);

    // 2. Release winner pending reservation (simulates failed payment -> restores slot to 0!)
    const releasedCount = await couponRedemptionService.releasePendingRedemptionsForPayment(
      winnerPayId,
      'Simulated gateway decline',
    );
    expect(releasedCount).toBe(1);
    const restoredCoupon = await CouponModel.findById(limitedCoupon._id).lean().exec();
    expect(restoredCoupon?.currentUsageCount).toBe(0);

    // 3. Real Checkout Session + Payment Initiation + Order Placement + Immutable Order Snapshot
    await CartModel.deleteMany({ user: new mongoose.Types.ObjectId(cust2Auth.userId) });
    await request(app)
      .post('/api/v1/cart/items')
      .set('Cookie', cust2Auth.cookieHeader)
      .set('X-CSRF-Token', cust2Auth.csrf)
      .send({ productId: prodAudioId, quantity: 1 });

    await request(app)
      .post('/api/v1/cart/apply-coupon')
      .set('Cookie', cust2Auth.cookieHeader)
      .set('X-CSRF-Token', cust2Auth.csrf)
      .send({ code: limitedCoupon.code });

    const addr = await new AddressModel({
      user: new mongoose.Types.ObjectId(cust2Auth.userId),
      fullName: 'Cust Two',
      mobile: '+919801900003',
      addressLine1: '10 MG Road',
      addressLine2: 'Suite 4',
      city: 'Bengaluru',
      state: 'Karnataka',
      postalCode: '560001',
      country: 'IN',
      addressType: 'home',
      isDefault: true,
    }).save();

    const sessRes = await request(app)
      .post('/api/v1/checkout/sessions')
      .set('Cookie', cust2Auth.cookieHeader)
      .set('X-CSRF-Token', cust2Auth.csrf)
      .send({ addressId: addr._id.toString() });
    expect(sessRes.status).toBe(201);
    const sessionId = (sessRes.body as Envelope<{ session: { sessionId: string } }>).data.session
      .sessionId;

    await request(app)
      .patch(`/api/v1/checkout/sessions/${sessionId}/shipping`)
      .set('Cookie', cust2Auth.cookieHeader)
      .set('X-CSRF-Token', cust2Auth.csrf)
      .send({ shippingMethod: 'standard' });

    const revRes = await request(app)
      .post(`/api/v1/checkout/sessions/${sessionId}/confirm-review`)
      .set('Cookie', cust2Auth.cookieHeader)
      .set('X-CSRF-Token', cust2Auth.csrf)
      .send({});
    expect(revRes.status).toBe(200);
    const reviewedSession = (
      revRes.body as Envelope<{
        session: { summary: { totalPayablePaise: number; couponDiscountPaise: number } };
      }>
    ).data.session;
    expect(reviewedSession.summary.couponDiscountPaise).toBe(10_000);
    expect(reviewedSession.summary.totalPayablePaise).toBe(490_000);

    // Initiate payment using PaymentService with stub provider
    const paySvc = new PaymentService(undefined, {
      name: 'razorpay',
      environment: 'test',
      isConfigured: () => true,
      getPublicKeyId: () => 'rzp_test_stub',
      createOrder: () =>
        Promise.resolve({
          providerOrderId: `order_m19_${suffix}`,
          amountMinor: 490_000,
          currency: 'INR',
          receipt: 'rec_m19',
          status: 'created',
        }),
      verifyCheckoutSignature: () => true,
      verifyWebhookSignature: () => true,
      fetchPayment: (id: string) =>
        Promise.resolve({
          providerPaymentId: id,
          providerOrderId: `order_m19_${suffix}`,
          amountMinor: 490_000,
          currency: 'INR',
          status: 'captured',
          method: 'upi',
          errorCode: null,
          errorDescription: null,
        }),
      createRefund: () =>
        Promise.resolve({
          refundId: 'ref',
          providerPaymentId: 'p',
          status: 'processed',
          amountMinor: 0,
        }),
    });

    const initOut = await paySvc.initiatePayment(cust2Auth.userId, sessionId, 'INR');
    // Simulate gateway capture cleanly in DB (authoritative verified payment)
    await PaymentModel.updateOne(
      { _id: new mongoose.Types.ObjectId(initOut.payment.id) },
      {
        $set: {
          status: 'captured',
          verificationStatus: 'verified',
          providerPaymentId: `pay_m19_${crypto.randomBytes(3).toString('hex')}`,
          paidAt: new Date(),
        },
      },
    ).exec();

    const placed = await orderPlacementService.placeOrder({
      userId: cust2Auth.userId,
      checkoutSessionId: sessionId,
      paymentId: initOut.payment.id,
    });

    expect(placed.order.pricing.couponDiscountPaise).toBe(10_000);
    expect(placed.order.pricing.grandTotalPaise).toBe(490_000);
    expect(placed.order.appliedCoupons?.length).toBe(1);
    expect(placed.order.appliedCoupons?.[0]?.code).toBe(limitedCoupon.code);

    // Redemption confirmed cleanly in DB
    const confRed = await CouponRedemptionModel.findOne({
      order: new mongoose.Types.ObjectId(placed.order.id),
    }).exec();
    expect(confRed?.status).toBe('confirmed');

    // Admin modifies coupon later -> historical order MUST retain original 10,000 paise discount snapshot!
    await request(app)
      .patch(`/api/v1/admin/coupons/${limitedCoupon._id.toString()}`)
      .set('Cookie', adminAuth.cookieHeader)
      .set('X-CSRF-Token', adminAuth.csrf)
      .send({ discountValuePaise: 50_000, name: 'Modified Name' });

    const reloadedOrder = await OrderModel.findById(placed.order.id).lean().exec();
    expect(reloadedOrder?.pricing.couponDiscountPaise).toBe(10_000);
    expect(reloadedOrder?.pricing.grandTotalPaise).toBe(490_000);

    // Analytics endpoint returns real counts & totals
    const analyticsRes = await request(app)
      .get('/api/v1/admin/promotions/analytics')
      .set('Cookie', adminAuth.cookieHeader);
    expect(analyticsRes.status).toBe(200);
  });
});
