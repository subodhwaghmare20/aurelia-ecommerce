import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../app';
import { emailService } from '../../../modules/auth/services/email.service';
import { BrandModel } from '../../../modules/brands/models/brand.model';
import { CategoryModel } from '../../../modules/categories/models/category.model';
import { ProductModel } from '../../../modules/products/models/product.model';
import { AuthAuditLogModel } from '../../../modules/users/models/auth-audit-log.model';
import { UserModel } from '../../../modules/users/models/user.model';
import type { PublicUserDto } from '../../../modules/users/types/user.types';
import { databaseService } from '../../../services/database.service';
import type { UserRole } from '../../../authorization/constants/roles';
import { OrderModel } from '../../orders/models/order.model';
import { PaymentModel } from '../../payments/models/payment.model';
import { ProductQuestionModel } from '../../reviews/models/product-question.model';
import { ProductReviewModel } from '../../reviews/models/product-review.model';
import { WishlistItemModel } from '../../wishlist/models/wishlist-item.model';
import type {
  CustomerAnalyticsResponseDto,
  DashboardSummaryResponseDto,
  InventoryAnalyticsResponseDto,
  OrderAnalyticsResponseDto,
  PaymentAnalyticsResponseDto,
  ProductAnalyticsResponseDto,
  ReportResponseDto,
  RevenueAnalyticsResponseDto,
  ReviewAnalyticsResponseDto,
} from '../types/analytics.types';
import { analyticsCache } from '../utils/analytics-cache.util';
import { sanitizeCsvCell } from '../utils/csv-export.util';
import { resolveDateRange } from '../utils/date-range.util';

interface SuccessEnvelope<T> {
  success: boolean;
  message: string;
  data: T;
}

const TEST_PASSWORD = 'AdminUser!9876';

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
    const eqIdx = part.indexOf('=');
    if (eqIdx > 0) {
      const name = part.slice(0, eqIdx).trim();
      const value = part.slice(eqIdx + 1).trim();
      pairs.push(`${name}=${value}`);
      if (name === 'aurelia_csrf') {
        csrf = decodeURIComponent(value);
      }
    }
  }

  return { cookieHeader: pairs.join('; '), csrf };
}

describe('Module 15 Admin Dashboard, Analytics & Reports Integration Suite', () => {
  let categoryId = '';
  let brandId = '';
  let seq = 0;

  beforeAll(async () => {
    await databaseService.connect();
    await Promise.all([
      OrderModel.syncIndexes(),
      PaymentModel.syncIndexes(),
      UserModel.syncIndexes(),
      ProductModel.syncIndexes(),
    ]);

    await Promise.all([
      CategoryModel.deleteMany({ slug: 'mod15-audio' }),
      BrandModel.deleteMany({ slug: 'mod15-sonic' }),
    ]);

    const category = await CategoryModel.create({
      name: 'Mod15 Audio',
      slug: 'mod15-audio',
      description: 'Analytics test audio gear',
      status: 'active',
      image: { url: '/images/categories/electronics.svg', alt: 'Mod15 Audio' },
    });
    const brand = await BrandModel.create({
      name: 'Mod15Sonic',
      slug: 'mod15-sonic',
      status: 'active',
    });

    categoryId = category._id.toString();
    brandId = brand._id.toString();
  });

  beforeEach(async () => {
    analyticsCache.clear();
    emailService.clearDevOutbox();
    await Promise.all([
      AuthAuditLogModel.deleteMany({}),
      WishlistItemModel.deleteMany({}),
      ProductReviewModel.deleteMany({}),
      ProductQuestionModel.deleteMany({}),
      OrderModel.deleteMany({}),
      PaymentModel.deleteMany({}),
      ProductModel.deleteMany({ slug: { $regex: '^mod15-' } }),
      UserModel.deleteMany({ email: { $regex: '@mod15test\\.local$' } }),
    ]);
  });

  afterAll(async () => {
    analyticsCache.clear();
    await Promise.all([
      AuthAuditLogModel.deleteMany({}),
      WishlistItemModel.deleteMany({}),
      ProductReviewModel.deleteMany({}),
      ProductQuestionModel.deleteMany({}),
      OrderModel.deleteMany({}),
      PaymentModel.deleteMany({}),
      ProductModel.deleteMany({ slug: { $regex: '^mod15-' } }),
      UserModel.deleteMany({ email: { $regex: '@mod15test\\.local$' } }),
      CategoryModel.deleteMany({ slug: 'mod15-audio' }),
      BrandModel.deleteMany({ slug: 'mod15-sonic' }),
    ]);
    await databaseService.disconnect();
  });

  async function createVerifiedUser(
    email: string,
    mobile: string,
    roles: readonly UserRole[],
    firstName = 'Asha',
    lastName = 'Rao',
  ) {
    const app = createApp();
    const regRes = await request(app).post('/api/v1/auth/register').send({
      firstName,
      lastName,
      email,
      mobileNumber: mobile,
      password: TEST_PASSWORD,
      confirmPassword: TEST_PASSWORD,
      acceptedTerms: true,
    });
    expect(regRes.status).toBe(201);

    const token = emailService.getDevOutbox().find((m) => m.to === email)?.rawToken ?? '';
    await request(app).post('/api/v1/auth/verify-email').send({ token }).expect(200);
    if (!(roles.length === 1 && roles[0] === 'customer')) {
      await UserModel.updateOne({ email }, { $set: { roles: [...roles], role: roles[0] } }).exec();
    }

    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: email, password: TEST_PASSWORD })
      .expect(200);
    const { cookieHeader, csrf } = extractCookies(loginRes.headers['set-cookie']);
    const user = (loginRes.body as SuccessEnvelope<{ user: PublicUserDto }>).data.user;
    return { app, user, cookieHeader, csrf };
  }

  async function seedProduct(overrides: {
    name: string;
    sku: string;
    sellingPrice: number;
    costPrice?: number;
    stockCount: number;
    ratingAvg?: number;
    ratingCount?: number;
  }) {
    seq += 1;
    return ProductModel.create({
      name: overrides.name,
      slug: `mod15-prod-${seq}-${Date.now()}`,
      sku: overrides.sku,
      shortDescription: 'Module 15 seeded product',
      fullDescription: 'Detailed analytics product fixture.',
      brand: new mongoose.Types.ObjectId(brandId),
      category: new mongoose.Types.ObjectId(categoryId),
      productType: 'physical',
      status: overrides.stockCount === 0 ? 'out_of_stock' : 'active',
      publicationStatus: 'published',
      availability:
        overrides.stockCount === 0
          ? 'out_of_stock'
          : overrides.stockCount <= 5
            ? 'limited_stock'
            : 'in_stock',
      stockCount: overrides.stockCount,
      pricing: {
        sellingPrice: overrides.sellingPrice,
        originalPrice: overrides.sellingPrice + 200,
        discountPercentage: 10,
        taxPercentage: 18,
        taxInclusive: true,
        currency: 'INR',
        costPrice: overrides.costPrice ?? Math.floor(overrides.sellingPrice * 0.5),
        minimumSellingPrice: Math.floor(overrides.sellingPrice * 0.7),
      },
      mainImage: { url: '/images/products/headphones.svg', alt: overrides.name },
      rating: {
        average: overrides.ratingAvg ?? 0,
        count: overrides.ratingCount ?? 0,
      },
    });
  }

  async function seedPaymentAndOrder(input: {
    userId: string;
    product: InstanceType<typeof ProductModel>;
    quantity: number;
    unitPriceRupees: number;
    environment?: 'test' | 'live';
    paymentStatus: 'captured' | 'partially_refunded' | 'refunded' | 'failed' | 'cancelled';
    verificationStatus?: 'verified' | 'unverified' | 'failed';
    refundedMinor?: number;
    paymentMethod?: string | null;
    fulfillmentStatus: 'pending_confirmation' | 'confirmed' | 'delivered' | 'cancelled';
    createdAt?: Date;
    deliveredAt?: Date | null;
    shippingPaise?: number;
    itemDiscountsPaise?: number;
    couponDiscountPaise?: number;
    failureCode?: string | null;
    failureReason?: string | null;
  }) {
    seq += 1;
    const now = input.createdAt ?? new Date();
    const subtotalPaise = input.quantity * input.unitPriceRupees * 100;
    const itemDiscountsPaise = input.itemDiscountsPaise ?? 0;
    const couponDiscountPaise = input.couponDiscountPaise ?? 0;
    const netMerchandisePaise = Math.max(
      0,
      subtotalPaise - itemDiscountsPaise - couponDiscountPaise,
    );
    const shippingChargesPaise = input.shippingPaise ?? 0;
    const taxAmountPaise = Math.round(netMerchandisePaise * 0.18);
    const grandTotalPaise = netMerchandisePaise + shippingChargesPaise;

    const payment = await PaymentModel.create({
      user: new mongoose.Types.ObjectId(input.userId),
      checkoutSession: new mongoose.Types.ObjectId(),
      checkoutReference: `CHK-M15-${seq}`,
      paymentReference: `PAY-M15-${seq}`,
      provider: 'razorpay',
      environment: input.environment ?? 'test',
      providerOrderId: `order_m15_${seq}`,
      providerPaymentId: input.paymentStatus === 'failed' ? null : `pay_m15_${seq}`,
      providerMethod: input.paymentMethod ?? 'upi',
      amountMinor: grandTotalPaise,
      refundedAmountMinor: input.refundedMinor ?? 0,
      currency: 'INR',
      status: input.paymentStatus,
      verificationStatus: input.verificationStatus ?? 'verified',
      idempotencyKey: `idem_m15_${seq}_${Date.now()}`,
      failureCode: input.failureCode ?? null,
      failureReason: input.failureReason ?? null,
      paidAt:
        input.paymentStatus === 'captured' ||
        input.paymentStatus === 'partially_refunded' ||
        input.paymentStatus === 'refunded'
          ? now
          : null,
      failedAt: input.paymentStatus === 'failed' ? now : null,
      refundedAt: (input.refundedMinor ?? 0) > 0 ? now : null,
      createdAt: now,
      updatedAt: now,
    });

    const order = await OrderModel.create({
      orderNumber: `ORD-M15-${String(seq).padStart(4, '0')}`,
      user: new mongoose.Types.ObjectId(input.userId),
      checkoutSession: payment.checkoutSession,
      checkoutReference: payment.checkoutReference,
      payment: payment._id,
      paymentReference: payment.paymentReference,
      providerPaymentId: payment.providerPaymentId,
      source: 'web_checkout',
      idempotencyKey: `ord_idem_m15_${seq}_${Date.now()}`,
      items: [
        {
          _id: new mongoose.Types.ObjectId(),
          product: input.product._id,
          productName: input.product.name,
          productSlug: input.product.slug,
          sku: input.product.sku,
          variantId: null,
          productImage: '/images/products/headphones.svg',
          selectedVariant: {},
          selectedSpecifications: [],
          quantity: input.quantity,
          originalUnitPricePaise: input.unitPriceRupees * 100,
          discountPerUnitPaise: 0,
          finalUnitPricePaise: input.unitPriceRupees * 100,
          discountPercentage: 0,
          taxRateBps: 1800,
          taxPercentage: 18,
          taxInclusive: true,
          taxAmountPaise,
          lineSubtotalPaise: subtotalPaise,
          lineTotalPaise: netMerchandisePaise,
        },
      ],
      shippingAddressSnapshot: {
        fullName: 'Asha Rao',
        mobile: '+919800000001',
        alternateMobile: null,
        email: null,
        addressLine1: '10 MG Road',
        addressLine2: 'Suite 4B',
        landmark: null,
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560001',
        country: 'IN',
        addressType: 'home',
      },
      billingAddressSnapshot: {
        fullName: 'Asha Rao',
        mobile: '+919800000001',
        alternateMobile: null,
        email: null,
        addressLine1: '10 MG Road',
        addressLine2: 'Suite 4B',
        landmark: null,
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560001',
        country: 'IN',
        addressType: 'home',
      },
      shippingMethod: 'standard',
      shippingOptionSnapshot: {
        code: 'standard',
        name: 'Standard Shipping',
        estimatedDeliveryWindow: '3-5 business days',
        isEstimateOnly: true,
        description: 'Standard delivery',
        chargePaise: shippingChargesPaise,
      },
      pricing: {
        subtotalPaise,
        itemDiscountsPaise,
        couponDiscountPaise,
        netMerchandisePaise,
        shippingChargesPaise,
        taxAmountPaise,
        taxIncludedInPricesPaise: taxAmountPaise,
        exclusiveTaxPaise: 0,
        grandTotalPaise,
        currency: 'INR',
      },
      paymentSnapshot: {
        method: input.paymentMethod ?? 'upi',
        provider: 'razorpay',
        providerOrderId: payment.providerOrderId,
        providerPaymentId: payment.providerPaymentId,
        status: input.paymentStatus,
        verificationStatus: input.verificationStatus ?? 'verified',
        paidAt: payment.paidAt,
      },
      fulfillmentStatus: input.fulfillmentStatus,
      deliveredAt: input.deliveredAt ?? null,
      createdAt: now,
      updatedAt: now,
    });

    return { payment, order };
  }

  it('enforces RBAC permissions on every dashboard, analytics, report, and CSV export endpoint', async () => {
    const app = createApp();

    // Unauthenticated rejected
    expect((await request(app).get('/api/v1/admin/dashboard/summary')).status).toBe(401);
    expect((await request(app).get('/api/v1/admin/analytics/revenue')).status).toBe(401);
    expect((await request(app).get('/api/v1/admin/reports/sales/export')).status).toBe(401);

    const customer = await createVerifiedUser('cust1@mod15test.local', '+919600000001', [
      'customer',
    ]);
    const support = await createVerifiedUser('sup1@mod15test.local', '+919600000002', ['support']);
    const orderMgr = await createVerifiedUser('ord1@mod15test.local', '+919600000003', [
      'order_manager',
    ]);
    const admin = await createVerifiedUser('adm1@mod15test.local', '+919600000004', ['admin']);
    const superAdmin = await createVerifiedUser('sa1@mod15test.local', '+919600000005', [
      'super_admin',
    ]);

    // Customer & non-analytics roles forbidden
    for (const actor of [customer, support, orderMgr]) {
      expect(
        (
          await request(app)
            .get('/api/v1/admin/dashboard/summary')
            .set('Cookie', actor.cookieHeader)
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .get('/api/v1/admin/analytics/revenue')
            .set('Cookie', actor.cookieHeader)
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .get('/api/v1/admin/reports/sales/export')
            .set('Cookie', actor.cookieHeader)
        ).status,
      ).toBe(403);
    }

    // Admin and Super Admin succeed
    for (const actor of [admin, superAdmin]) {
      const dash = await request(app)
        .get('/api/v1/admin/dashboard/summary')
        .set('Cookie', actor.cookieHeader);
      expect(dash.status).toBe(200);

      const rep = await request(app)
        .get('/api/v1/admin/reports/orders')
        .set('Cookie', actor.cookieHeader);
      expect(rep.status).toBe(200);
    }
  });

  it('computes accurate revenue, refund adjustments, AOV, environment filtering, inventory valuation, reviews, and cache state', async () => {
    const admin = await createVerifiedUser('adm2@mod15test.local', '+919600000010', ['admin']);
    // Customer whose name starts with '=' to also verify formula injection neutralization later
    const formulaCustomer = await createVerifiedUser(
      'cust2@mod15test.local',
      '+919600000011',
      ['customer'],
      '=cmd|calc',
      'Buyer',
    );
    const singleCustomer = await createVerifiedUser(
      'cust3@mod15test.local',
      '+919600000012',
      ['customer'],
      'Rohan',
      'Das',
    );
    const app = admin.app;

    const headphones = await seedProduct({
      name: 'Studio Headphones',
      sku: 'M15-HD-01',
      sellingPrice: 2000,
      costPrice: 1000,
      stockCount: 4,
      ratingAvg: 4.5,
      ratingCount: 2,
    });
    const dac = await seedProduct({
      name: 'USB-C DAC',
      sku: 'M15-DAC-02',
      sellingPrice: 1000,
      costPrice: 400,
      stockCount: 0,
      ratingAvg: 2.0,
      ratingCount: 1,
    });

    const now = new Date();
    // 1. Captured test order 1 (₹2,000, no shipping) -> delivered
    await seedPaymentAndOrder({
      userId: formulaCustomer.user.id,
      product: headphones,
      quantity: 1,
      unitPriceRupees: 2000,
      environment: 'test',
      paymentStatus: 'captured',
      fulfillmentStatus: 'delivered',
      paymentMethod: 'upi',
      createdAt: new Date(now.getTime() - 2 * 3_600_000),
      deliveredAt: now,
    });

    // 2. Partially refunded test order 2 (₹1,000 gross + ₹100 shipping = ₹1,100; refunded ₹300 -> net ₹800)
    await seedPaymentAndOrder({
      userId: formulaCustomer.user.id,
      product: dac,
      quantity: 1,
      unitPriceRupees: 1000,
      shippingPaise: 10_000,
      itemDiscountsPaise: 10_000,
      couponDiscountPaise: 5_000,
      refundedMinor: 30_000,
      environment: 'test',
      paymentStatus: 'partially_refunded',
      fulfillmentStatus: 'confirmed',
      paymentMethod: 'card',
      createdAt: new Date(now.getTime() - 3_600_000),
    });

    // 3. Failed payment (₹5,000) -> MUST NOT enter gross or net revenue!
    await seedPaymentAndOrder({
      userId: singleCustomer.user.id,
      product: headphones,
      quantity: 2,
      unitPriceRupees: 2500,
      environment: 'test',
      paymentStatus: 'failed',
      verificationStatus: 'failed',
      fulfillmentStatus: 'cancelled',
      paymentMethod: 'netbanking',
      failureCode: 'BAD_REQUEST_ERROR',
      failureReason: 'Bank timeout',
    });

    // 4. Live verified captured order (₹1,500) -> tests includeTest=false isolation
    await seedPaymentAndOrder({
      userId: singleCustomer.user.id,
      product: headphones,
      quantity: 1,
      unitPriceRupees: 1500,
      environment: 'live',
      paymentStatus: 'captured',
      fulfillmentStatus: 'delivered',
      paymentMethod: 'upi',
      createdAt: new Date(now.getTime() - 1_800_000),
      deliveredAt: now,
    });

    // Seed reviews & Q&A
    await ProductReviewModel.create({
      product: headphones._id,
      customer: new mongoose.Types.ObjectId(formulaCustomer.user.id),
      orderItemId: 'item-1',
      rating: 5,
      title: 'Crisp sound',
      description: 'Very clear soundstage and solid comfort across long sessions.',
      verifiedPurchase: true,
      status: 'approved',
    });
    await ProductReviewModel.create({
      product: dac._id,
      customer: new mongoose.Types.ObjectId(singleCustomer.user.id),
      orderItemId: 'item-2',
      rating: 2,
      title: 'Too quiet',
      description: 'Output volume feels low on high impedance studio headphones.',
      verifiedPurchase: false,
      status: 'pending',
    });
    await ProductQuestionModel.create({
      product: headphones._id,
      customer: new mongoose.Types.ObjectId(singleCustomer.user.id),
      questionText: 'Does this support lossless USB-C audio?',
      status: 'pending',
    });
    await WishlistItemModel.create({
      user: new mongoose.Types.ObjectId(singleCustomer.user.id),
      product: headphones._id,
    });

    // Dashboard Summary (all environments)
    // Order 1 = 2000, Order 2 = 1000-150+100 = 950 (1000 - 100 itemDisc - 50 coupon + 100 ship = 950), Order 4 (live) = 1500
    // Total gross = 4450, refunds = 300 -> Net = 4150
    const dashRes = await request(app)
      .get('/api/v1/admin/dashboard/summary?preset=7d&includeTest=true')
      .set('Cookie', admin.cookieHeader)
      .expect(200);
    const dash = (dashRes.body as SuccessEnvelope<DashboardSummaryResponseDto>).data;

    expect(dash.cacheHit).toBe(false);
    expect(dash.kpis.grossRevenue.current).toBe(4450);
    expect(dash.kpis.refundedAmount.current).toBe(300);
    expect(dash.kpis.totalRevenue.current).toBe(4150);
    expect(dash.kpis.totalOrders.current).toBe(4);
    expect(dash.kpis.completedOrders.current).toBe(3);
    expect(dash.kpis.cancelledOrders.current).toBe(1);
    expect(dash.kpis.repeatPurchaseCustomers.current).toBe(1); // formulaCustomer has 2 valid orders
    expect(dash.kpis.failedPaymentsCount).toBe(1);
    expect(dash.kpis.pendingReviewsCount).toBe(1);
    expect(dash.kpis.pendingQuestionsCount).toBe(1);

    // Second request hits short-TTL cache
    const cachedDashRes = await request(app)
      .get('/api/v1/admin/dashboard/summary?preset=7d&includeTest=true')
      .set('Cookie', admin.cookieHeader)
      .expect(200);
    expect((cachedDashRes.body as SuccessEnvelope<DashboardSummaryResponseDto>).data.cacheHit).toBe(
      true,
    );

    // Live-only mode excludes test payments strictly!
    const liveRevRes = await request(app)
      .get('/api/v1/admin/analytics/revenue?preset=7d&includeTest=false')
      .set('Cookie', admin.cookieHeader)
      .expect(200);
    const liveRev = (liveRevRes.body as SuccessEnvelope<RevenueAnalyticsResponseDto>).data;
    expect(liveRev.accountingRules.excludeTestPayments).toBe(true);
    expect(liveRev.summary.grossRevenue.current).toBe(1500);
    expect(liveRev.summary.netRevenue.current).toBe(1500);

    // Order, Product, Customer, Inventory, Payment, Review analytics
    const [ordRes, prodRes, custRes, invRes, payRes, revwRes] = await Promise.all([
      request(app)
        .get('/api/v1/admin/analytics/orders?preset=7d&includeTest=true')
        .set('Cookie', admin.cookieHeader),
      request(app)
        .get('/api/v1/admin/analytics/products?preset=7d&includeTest=true')
        .set('Cookie', admin.cookieHeader),
      request(app)
        .get('/api/v1/admin/analytics/customers?preset=7d&includeTest=true')
        .set('Cookie', admin.cookieHeader),
      request(app)
        .get(`/api/v1/admin/analytics/inventory?lowStockThreshold=5&categoryId=${categoryId}`)
        .set('Cookie', admin.cookieHeader),
      request(app)
        .get('/api/v1/admin/analytics/payments?preset=7d&includeTest=true')
        .set('Cookie', admin.cookieHeader),
      request(app)
        .get('/api/v1/admin/analytics/reviews?preset=7d')
        .set('Cookie', admin.cookieHeader),
    ]);

    expect(ordRes.status).toBe(200);
    const ordData = (ordRes.body as SuccessEnvelope<OrderAnalyticsResponseDto>).data;
    expect(ordData.summary.cancellationRatePercentage).toBe(25);
    expect(ordData.summary.avgFulfillmentHours).not.toBeNull();

    expect(prodRes.status).toBe(200);
    const prodData = (prodRes.body as SuccessEnvelope<ProductAnalyticsResponseDto>).data;
    expect(prodData.viewTracking.available).toBe(false);
    expect(prodData.topByRevenue[0]?.sku).toBe('M15-HD-01');

    expect(custRes.status).toBe(200);
    const custData = (custRes.body as SuccessEnvelope<CustomerAnalyticsResponseDto>).data;
    expect(custData.summary.returningCustomers).toBe(1);
    expect(custData.summary.singleOrderCustomers).toBe(1);
    expect(custData.engagementSignals.totalWishlistItems).toBe(1);
    expect(JSON.stringify(custData)).not.toContain('passwordHash');

    expect(invRes.status).toBe(200);
    const invData = (invRes.body as SuccessEnvelope<InventoryAnalyticsResponseDto>).data;
    expect(invData.summary.lowStockCount).toBe(1); // stockCount=4 <= 5
    expect(invData.summary.outOfStockCount).toBe(1); // stockCount=0
    expect(invData.valuation.totalSellingValue).toBe(8000); // 4 * 2000 + 0 * 1000
    expect(invData.valuation.totalCostValue).toBe(4000); // 4 * 1000

    expect(payRes.status).toBe(200);
    const payData = (payRes.body as SuccessEnvelope<PaymentAnalyticsResponseDto>).data;
    expect(payData.summary.totalAttempts).toBe(4);
    expect(payData.summary.failedCount).toBe(1);
    expect(payData.failureReasons[0]?.code).toBe('BAD_REQUEST_ERROR');

    expect(revwRes.status).toBe(200);
    const revwData = (revwRes.body as SuccessEnvelope<ReviewAnalyticsResponseDto>).data;
    expect(revwData.summary.totalReviews).toBe(2);
    expect(revwData.summary.pendingModerationCount).toBe(1);
    expect(revwData.summary.pendingQuestionsCount).toBe(1);
  });

  it('paginates reports, validates filters, prevents CSV formula injection, enforces export caps, and records audit logs', async () => {
    const admin = await createVerifiedUser('adm3@mod15test.local', '+919600000020', ['admin']);
    const formulaCustomer = await createVerifiedUser(
      'cust4@mod15test.local',
      '+919600000021',
      ['customer'],
      '=HYPERLINK("http://evil")',
      'Formula',
    );
    const app = admin.app;

    const prod = await seedProduct({
      name: '+EVIL_SKU_PRODUCT',
      sku: 'M15-CSV-01',
      sellingPrice: 500,
      stockCount: 20,
    });

    for (let i = 0; i < 3; i += 1) {
      await seedPaymentAndOrder({
        userId: formulaCustomer.user.id,
        product: prod,
        quantity: 1,
        unitPriceRupees: 500,
        environment: 'test',
        paymentStatus: 'captured',
        fulfillmentStatus: 'delivered',
      });
    }

    // Invalid query inputs rejected cleanly with 400
    expect(
      (
        await request(app)
          .get('/api/v1/admin/analytics/revenue?startDate=2026-12-10&endDate=2026-12-01')
          .set('Cookie', admin.cookieHeader)
      ).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .get('/api/v1/admin/analytics/revenue?startDate=2024-01-01&endDate=2026-12-01')
          .set('Cookie', admin.cookieHeader)
      ).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .get('/api/v1/admin/reports/orders?sortBy=__proto__')
          .set('Cookie', admin.cookieHeader)
      ).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .get('/api/v1/admin/reports/unknown_type/export')
          .set('Cookie', admin.cookieHeader)
      ).status,
    ).toBe(400);

    // Paginated orders report
    const repRes = await request(app)
      .get('/api/v1/admin/reports/orders?preset=7d&includeTest=true&page=1&limit=2')
      .set('Cookie', admin.cookieHeader)
      .expect(200);
    const repData = (repRes.body as SuccessEnvelope<ReportResponseDto>).data;
    expect(repData.rows.length).toBe(2);
    expect(repData.pagination.totalProducts).toBe(3);
    expect(repData.pagination.hasNextPage).toBe(true);

    // CSV export with maxRows cap + formula injection check + audit log
    const csvRes = await request(app)
      .get('/api/v1/admin/reports/orders/export?preset=7d&includeTest=true&maxRows=2')
      .set('Cookie', admin.cookieHeader)
      .expect(200);

    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.headers['x-export-row-count']).toBe('2');
    expect(csvRes.headers['x-export-total-matched']).toBe('3');
    expect(csvRes.headers['x-export-truncated']).toBe('true');
    // Formula starting with '=' is prefixed with single quote before quoting
    expect(csvRes.text).toContain("'=HYPERLINK(");
    expect(csvRes.text).not.toContain('passwordHash');

    // Audit log captured export event
    const auditLogs = await AuthAuditLogModel.find({ eventType: 'report_exported' }).lean().exec();
    expect(auditLogs.length).toBe(1);
    expect(String(auditLogs[0]?.actorUserId)).toBe(admin.user.id);
    expect(auditLogs[0]?.action).toBe('export_csv_orders');

    // Direct formula sanitization unit assertions
    expect(sanitizeCsvCell('=1+1')).toBe("'=1+1");
    expect(sanitizeCsvCell('+cmd')).toBe("'+cmd");
    expect(sanitizeCsvCell('-2+3')).toBe("'-2+3");
    expect(sanitizeCsvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(sanitizeCsvCell('Normal "Text", ok')).toBe('"Normal ""Text"", ok"');
  });

  it('computes timezone-aware calendar boundaries cleanly for Asia/Kolkata', () => {
    // 2026-06-15 19:00 UTC is 2026-06-16 00:30 IST (+05:30)!
    const instant = new Date('2026-06-15T19:00:00.000Z');
    const istToday = resolveDateRange({ preset: 'today', timezone: 'Asia/Kolkata', now: instant });
    // Start of 2026-06-16 in Asia/Kolkata is 2026-06-15T18:30:00.000Z
    expect(istToday.startDate.toISOString()).toBe('2026-06-15T18:30:00.000Z');
  });
});
