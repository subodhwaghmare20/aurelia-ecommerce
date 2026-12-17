import crypto from 'node:crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../app';
import { envConfig } from '../../../config/env.config';
import { emailService } from '../../../modules/auth/services/email.service';
import type { PublicAddressDto } from '../../addresses/types/address.types';
import { CartModel } from '../../cart/models/cart.model';
import { CheckoutSessionModel } from '../../checkout/models/checkout-session.model';
import type { CheckoutSessionDto } from '../../checkout/types/checkout.types';
import { PaymentEventModel } from '../../payments/models/payment-event.model';
import { PaymentModel } from '../../payments/models/payment.model';
import { razorpayProvider } from '../../payments/providers/razorpay.provider';
import type {
  PaymentInitiationResponseDto,
  PublicPaymentDto,
} from '../../payments/types/payment.types';
import { BrandModel } from '../../../modules/brands/models/brand.model';
import { CategoryModel } from '../../../modules/categories/models/category.model';
import { ProductModel } from '../../../modules/products/models/product.model';
import { UserModel } from '../../../modules/users/models/user.model';
import type { AccountSummaryDto, PublicUserDto } from '../../../modules/users/types/user.types';
import { databaseService } from '../../../services/database.service';
import { InventoryMovementModel } from '../models/inventory-movement.model';
import { OrderStatusHistoryModel } from '../models/order-status-history.model';
import { OrderModel } from '../models/order.model';
import { orderService } from '../services/order.service';
import type {
  OrderDto,
  OrderListResponseData,
  OrderTrackingResponseData,
} from '../types/order.types';

interface SuccessEnvelope<T> {
  success: boolean;
  message: string;
  data: T;
}

const TEST_SECRET = 'vitest_secret_key_for_module_12_and_13';

function signPaymentHmac(providerOrderId: string, providerPaymentId: string): string {
  return crypto
    .createHmac('sha256', TEST_SECRET)
    .update(`${providerOrderId}|${providerPaymentId}`)
    .digest('hex');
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

describe('Module 13 Order Placement, History & Tracking Integration Suite', () => {
  let categoryId = '';
  let brandId = '';
  let orderCounter = 0;

  beforeAll(async () => {
    await databaseService.connect();
    await Promise.all([
      OrderModel.syncIndexes(),
      OrderStatusHistoryModel.syncIndexes(),
      InventoryMovementModel.syncIndexes(),
    ]);

    Object.assign(envConfig as unknown as Record<string, unknown>, {
      razorpayKeyId: 'rzp_test_vitestkey12345',
      razorpayKeySecret: TEST_SECRET,
      razorpayWebhookSecret: 'vitest_webhook_secret_for_mod13',
    });

    await Promise.all([
      CategoryModel.deleteMany({ slug: 'mod13-electronics' }),
      BrandModel.deleteMany({ slug: 'mod13-brand' }),
    ]);

    const cat = await CategoryModel.create({
      name: 'Mod13 Electronics',
      slug: 'mod13-electronics',
      description: 'Order integration test category',
      status: 'active',
      image: { url: '/images/categories/electronics.svg', alt: 'Mod13 Electronics' },
    });
    const brand = await BrandModel.create({
      name: 'Mod13Brand',
      slug: 'mod13-brand',
      status: 'active',
    });

    categoryId = cat._id.toString();
    brandId = brand._id.toString();
  });

  beforeEach(async () => {
    emailService.clearDevOutbox();
    vi.restoreAllMocks();

    vi.spyOn(razorpayProvider, 'verifyCheckoutSignature').mockImplementation((input) => {
      const expected = crypto
        .createHmac('sha256', TEST_SECRET)
        .update(`${input.providerOrderId}|${input.providerPaymentId}`)
        .digest('hex');
      return input.signature === expected;
    });

    vi.spyOn(razorpayProvider, 'createOrder').mockImplementation((input) => {
      orderCounter += 1;
      return Promise.resolve({
        providerOrderId: `order_mod13_${Date.now()}_${orderCounter}`,
        amountMinor: input.amountMinor,
        currency: input.currency,
        receipt: input.receipt,
        status: 'created',
      });
    });

    await Promise.all([
      InventoryMovementModel.deleteMany({}),
      OrderStatusHistoryModel.deleteMany({}),
      OrderModel.deleteMany({}),
      PaymentEventModel.deleteMany({}),
      PaymentModel.deleteMany({}),
      CheckoutSessionModel.deleteMany({}),
      CartModel.deleteMany({}),
      ProductModel.deleteMany({ slug: { $regex: '^mod13-' } }),
      UserModel.deleteMany({ email: { $regex: '@mod13test\\.local$' } }),
    ]);
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await Promise.all([
      InventoryMovementModel.deleteMany({}),
      OrderStatusHistoryModel.deleteMany({}),
      OrderModel.deleteMany({}),
      PaymentEventModel.deleteMany({}),
      PaymentModel.deleteMany({}),
      CheckoutSessionModel.deleteMany({}),
      CartModel.deleteMany({}),
      ProductModel.deleteMany({ slug: { $regex: '^mod13-' } }),
      UserModel.deleteMany({ email: { $regex: '@mod13test\\.local$' } }),
      CategoryModel.deleteMany({ slug: 'mod13-electronics' }),
      BrandModel.deleteMany({ slug: 'mod13-brand' }),
    ]);
    await databaseService.disconnect();
  });

  async function setupReadyCustomer(
    email: string,
    mobileNumber: string,
    options: { price?: number; stockCount?: number; variantStock?: number } = {},
  ) {
    const app = createApp();
    const password = 'OrderUser!9876';
    const price = options.price ?? 1200;
    const stockCount = options.stockCount ?? 8;
    const variantStock = options.variantStock ?? 5;

    const regRes = await request(app).post('/api/v1/auth/register').send({
      firstName: 'Kavya',
      lastName: 'Menon',
      email,
      mobileNumber,
      password,
      confirmPassword: password,
      acceptedTerms: true,
    });
    expect(regRes.status).toBe(201);

    const token = emailService.getDevOutbox().find((m) => m.to === email)?.rawToken ?? '';
    await request(app).post('/api/v1/auth/verify-email').send({ token }).expect(200);
    const userDoc = await UserModel.findOne({ email }).exec();
    expect(userDoc).toBeTruthy();

    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: email, password })
      .expect(200);
    const { cookieHeader, csrf } = extractCookies(loginRes.headers['set-cookie']);

    const addrRes = await request(app)
      .post('/api/v1/users/me/addresses')
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrf)
      .send({
        fullName: 'Kavya Menon',
        mobile: mobileNumber,
        addressLine1: '77 Indiranagar 100ft Rd',
        addressLine2: 'Suite 4B',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560038',
        country: 'IN',
        addressType: 'home',
        isDefault: true,
      })
      .expect(201);
    const address = (addrRes.body as SuccessEnvelope<{ address: PublicAddressDto }>).data.address;

    const prod = await ProductModel.create({
      name: `Studio Headset ${Date.now()}`,
      slug: `mod13-headset-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      sku: `M13-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      shortDescription: 'Order test studio product',
      fullDescription: 'Full studio headphone specification test item.',
      brand: new mongoose.Types.ObjectId(brandId),
      category: new mongoose.Types.ObjectId(categoryId),
      productType: 'physical',
      status: 'active',
      publicationStatus: 'published',
      availability: 'in_stock',
      stockCount,
      pricing: {
        sellingPrice: price,
        originalPrice: price + 300,
        discountPercentage: 20,
        taxPercentage: 18,
        taxInclusive: true,
        currency: 'INR',
        costPrice: Math.floor(price * 0.5),
        minimumSellingPrice: Math.floor(price * 0.7),
      },
      mainImage: { url: '/images/products/headphones.svg', alt: 'Headphones' },
      specifications: [
        { key: 'driver', label: 'Driver Size', value: '40mm Titanium', group: 'Audio' },
        { key: 'warranty', label: 'Warranty', value: '2 Years', group: 'Support' },
      ],
      variants: [
        {
          variantSku: 'M13-VAR-BLK',
          attributes: { color: 'Matte Black' },
          priceOverride: null,
          images: [],
          inventoryId: 'INV-M13-BLK',
          stockQuantity: variantStock,
          isActive: true,
        },
      ],
      shippingInfo: {
        freeShippingEligible: true,
        estimatedDispatchDays: 2,
        shippingWeightGrams: 400,
      },
      rating: { average: 4.6, count: 12 },
      popularityScore: 80,
      publishedAt: new Date(),
    });

    await request(app)
      .post('/api/v1/cart/items')
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrf)
      .send({ productId: prod._id.toString(), variantId: 'M13-VAR-BLK', quantity: 2 })
      .expect(201);

    const chkRes = await request(app)
      .post('/api/v1/checkout/sessions')
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrf)
      .send({ addressId: address.id })
      .expect(201);
    const session = (chkRes.body as SuccessEnvelope<{ session: CheckoutSessionDto }>).data.session;

    await request(app)
      .patch(`/api/v1/checkout/sessions/${session.sessionId}/shipping`)
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrf)
      .send({ shippingMethod: 'standard' })
      .expect(200);

    const revRes = await request(app)
      .post(`/api/v1/checkout/sessions/${session.sessionId}/confirm-review`)
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrf)
      .send({})
      .expect(200);

    return {
      app,
      cookieHeader,
      csrf,
      userId: userDoc?._id.toString() ?? '',
      address,
      product: prod,
      session: (revRes.body as SuccessEnvelope<{ session: CheckoutSessionDto }>).data.session,
    };
  }

  async function capturePaymentForCustomer(cust: Awaited<ReturnType<typeof setupReadyCustomer>>) {
    const initRes = await request(cust.app)
      .post('/api/v1/payments/initiate')
      .set('Cookie', cust.cookieHeader)
      .set('X-CSRF-Token', cust.csrf)
      .send({ checkoutSessionId: cust.session.sessionId })
      .expect(200);
    const payment = (initRes.body as SuccessEnvelope<PaymentInitiationResponseDto>).data.payment;

    const rzpPayId = `pay_m13_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const sig = signPaymentHmac(payment.providerOrderId, rzpPayId);

    vi.spyOn(razorpayProvider, 'fetchPayment').mockResolvedValueOnce({
      providerPaymentId: rzpPayId,
      providerOrderId: payment.providerOrderId,
      amountMinor: payment.amountMinor,
      currency: 'INR',
      status: 'captured',
      method: 'upi',
      errorCode: null,
      errorDescription: null,
    });

    const verifyRes = await request(cust.app)
      .post('/api/v1/payments/verify')
      .set('Cookie', cust.cookieHeader)
      .set('X-CSRF-Token', cust.csrf)
      .send({
        paymentId: payment.id,
        providerOrderId: payment.providerOrderId,
        providerPaymentId: rzpPayId,
        signature: sig,
      })
      .expect(200);

    return (verifyRes.body as SuccessEnvelope<{ payment: PublicPaymentDto }>).data.payment;
  }

  it('rejects unpaid orders, creates single verified order with immutable snapshots & stock deduction, enforces idempotency/concurrency, and clears cart', async () => {
    const cust = await setupReadyCustomer('ord-a@mod13test.local', '+919933000001', {
      price: 1500,
      stockCount: 8,
      variantStock: 5,
    });
    const other = await setupReadyCustomer('ord-b@mod13test.local', '+919933000002', {
      price: 900,
      stockCount: 6,
      variantStock: 4,
    });

    // 1. Unauthenticated access rejected (401)
    await request(cust.app)
      .post('/api/v1/orders')
      .send({ checkoutSessionId: cust.session.sessionId })
      .expect(401);

    await request(cust.app).get('/api/v1/users/me/orders').expect(401);

    // 2. Unpaid order placement rejected without payment
    await request(cust.app)
      .post('/api/v1/orders')
      .set('Cookie', cust.cookieHeader)
      .set('X-CSRF-Token', cust.csrf)
      .send({ checkoutSessionId: cust.session.sessionId })
      .expect(409);

    // 3. Pending (unverified) payment cannot create order
    const pendingInit = await request(cust.app)
      .post('/api/v1/payments/initiate')
      .set('Cookie', cust.cookieHeader)
      .set('X-CSRF-Token', cust.csrf)
      .send({ checkoutSessionId: cust.session.sessionId })
      .expect(200);
    const pendingPay = (pendingInit.body as SuccessEnvelope<PaymentInitiationResponseDto>).data
      .payment;

    await request(cust.app)
      .post('/api/v1/orders')
      .set('Cookie', cust.cookieHeader)
      .set('X-CSRF-Token', cust.csrf)
      .send({ checkoutSessionId: cust.session.sessionId, paymentId: pendingPay.id })
      .expect(409);

    // 4. Reject client-tampered status or pricing fields (400)
    await request(cust.app)
      .post('/api/v1/orders')
      .set('Cookie', cust.cookieHeader)
      .set('X-CSRF-Token', cust.csrf)
      .send({
        checkoutSessionId: cust.session.sessionId,
        fulfillmentStatus: 'delivered',
        grandTotalPaise: 100,
      })
      .expect(400);

    // 5. Verify genuine captured payment via Razorpay HMAC flow
    const rzpPayId = 'pay_m13_verified_001';
    vi.spyOn(razorpayProvider, 'fetchPayment').mockResolvedValueOnce({
      providerPaymentId: rzpPayId,
      providerOrderId: pendingPay.providerOrderId,
      amountMinor: pendingPay.amountMinor,
      currency: 'INR',
      status: 'captured',
      method: 'upi',
      errorCode: null,
      errorDescription: null,
    });
    await request(cust.app)
      .post('/api/v1/payments/verify')
      .set('Cookie', cust.cookieHeader)
      .set('X-CSRF-Token', cust.csrf)
      .send({
        paymentId: pendingPay.id,
        providerOrderId: pendingPay.providerOrderId,
        providerPaymentId: rzpPayId,
        signature: signPaymentHmac(pendingPay.providerOrderId, rzpPayId),
      })
      .expect(200);

    // 6. Concurrent place-order bursts create EXACTLY ONE order & deduct stock once
    const idempKey = `idem_${cust.session.sessionId}_clickburst`;
    const [r1, r2, r3] = await Promise.all([
      request(cust.app)
        .post('/api/v1/orders')
        .set('Cookie', cust.cookieHeader)
        .set('X-CSRF-Token', cust.csrf)
        .send({
          checkoutSessionId: cust.session.sessionId,
          paymentId: pendingPay.id,
          idempotencyKey: idempKey,
        }),
      request(cust.app)
        .post('/api/v1/orders')
        .set('Cookie', cust.cookieHeader)
        .set('X-CSRF-Token', cust.csrf)
        .send({
          checkoutSessionId: cust.session.sessionId,
          paymentId: pendingPay.id,
          idempotencyKey: idempKey,
        }),
      request(cust.app)
        .post('/api/v1/orders')
        .set('Cookie', cust.cookieHeader)
        .set('X-CSRF-Token', cust.csrf)
        .send({
          checkoutSessionId: cust.session.sessionId,
          paymentId: pendingPay.id,
          idempotencyKey: idempKey,
        }),
    ]);

    const statuses = [r1.status, r2.status, r3.status];
    expect(statuses).toContain(201);
    const createdBody = [r1, r2, r3].find((r) => r.status === 201)?.body as SuccessEnvelope<{
      order: OrderDto;
      alreadyCreated: boolean;
    }>;
    const order = createdBody.data.order;
    expect(createdBody.data.alreadyCreated).toBe(false);
    expect(order.orderNumber).toMatch(/^ORD-\d{8}-[A-F0-9]{6}$/);
    expect(order.fulfillmentStatus).toBe('confirmed');
    expect(order.payment.status).toBe('captured');
    expect(order.pricing.grandTotalPaise).toBe(300_000);
    expect(order.items[0]?.selectedSpecifications.length).toBe(2);
    expect(order.shippingAddress.addressLine1).toBe('77 Indiranagar 100ft Rd');

    // Replay returns 200 idempotently with identical order
    const replay = await request(cust.app)
      .post('/api/v1/orders')
      .set('Cookie', cust.cookieHeader)
      .set('X-CSRF-Token', cust.csrf)
      .send({ checkoutSessionId: cust.session.sessionId, idempotencyKey: idempKey })
      .expect(200);
    expect(
      (replay.body as SuccessEnvelope<{ order: OrderDto; alreadyCreated: boolean }>).data
        .alreadyCreated,
    ).toBe(true);
    expect((replay.body as SuccessEnvelope<{ order: OrderDto }>).data.order.orderNumber).toBe(
      order.orderNumber,
    );

    // 7. Verify DB invariants: 1 order, variant stock 5->3, stockCount 8->6, cart empty, session completed
    expect(await OrderModel.countDocuments({ checkoutSession: cust.session.sessionId })).toBe(1);
    const refreshedProd = await ProductModel.findById(cust.product._id).lean();
    expect(refreshedProd?.stockCount).toBe(6);
    expect(refreshedProd?.variants[0]?.stockQuantity).toBe(3);

    const movements = await InventoryMovementModel.find({ order: order.id }).lean();
    expect(movements).toHaveLength(1);
    expect(movements[0]?.quantityDelta).toBe(-2);
    expect(movements[0]?.previousStock).toBe(5);
    expect(movements[0]?.newStock).toBe(3);

    const cartAfter = await CartModel.findOne({ user: cust.userId }).lean();
    expect(cartAfter?.items).toHaveLength(0);

    const sessionAfter = await CheckoutSessionModel.findById(cust.session.sessionId).lean();
    expect(sessionAfter?.status).toBe('completed');

    // 8. Historical snapshot immunity: mutating catalog product & deleting address leaves Order intact
    await ProductModel.updateOne(
      { _id: cust.product._id },
      { $set: { name: 'RENAMED FUTURE PRODUCT', 'pricing.sellingPrice': 9999 } },
    ).exec();
    await request(cust.app)
      .delete(`/api/v1/users/me/addresses/${cust.address.id}`)
      .set('Cookie', cust.cookieHeader)
      .set('X-CSRF-Token', cust.csrf)
      .expect(200);

    const detailRes = await request(cust.app)
      .get(`/api/v1/users/me/orders/${order.orderNumber}`)
      .set('Cookie', cust.cookieHeader)
      .expect(200);
    const fetchedOrder = (detailRes.body as SuccessEnvelope<{ order: OrderDto }>).data.order;
    expect(fetchedOrder.items[0]?.productName).toContain('Studio Headset');
    expect(fetchedOrder.items[0]?.finalUnitPricePaise).toBe(150_000);
    expect(fetchedOrder.shippingAddress.addressLine1).toBe('77 Indiranagar 100ft Rd');

    // 9. Cross-user IDOR blocked cleanly (404)
    await request(cust.app)
      .get(`/api/v1/users/me/orders/${order.orderNumber}`)
      .set('Cookie', other.cookieHeader)
      .expect(404);
    await request(cust.app)
      .get(`/api/v1/users/me/orders/${order.orderNumber}/tracking`)
      .set('Cookie', other.cookieHeader)
      .expect(404);
    await request(cust.app)
      .post(`/api/v1/users/me/orders/${order.orderNumber}/cancel`)
      .set('Cookie', other.cookieHeader)
      .set('X-CSRF-Token', other.csrf)
      .send({ reason: 'Unauthorized attempt' })
      .expect(404);

    // 10. Account summary reflects live Module 13 order stats
    const meRes = await request(cust.app)
      .get('/api/v1/users/me')
      .set('Cookie', cust.cookieHeader)
      .expect(200);
    const acctSummary = (
      meRes.body as SuccessEnvelope<{ user: PublicUserDto; accountSummary: AccountSummaryDto }>
    ).data.accountSummary;
    expect(acctSummary.modulesEnabled.orders).toBe(true);
    expect(acctSummary.totalOrders).toBe(1);
    expect(acctSummary.pendingOrders).toBe(1);
  });

  it('prevents overselling when stock becomes exhausted after capture, enforces state transitions, restores stock on cancellation, and supports pagination & tracking', async () => {
    const cust = await setupReadyCustomer('ord-c@mod13test.local', '+919933000003', {
      price: 1000,
      stockCount: 4,
      variantStock: 2,
    });
    const payment = await capturePaymentForCustomer(cust);

    // Simulate another buyer purchasing remaining variant stock before this order places
    await ProductModel.updateOne(
      { _id: cust.product._id, 'variants.variantSku': 'M13-VAR-BLK' },
      { $set: { 'variants.$.stockQuantity': 1, stockCount: 1 } },
    ).exec();

    // Must fail safely without creating a falsely confirmed order and log PaymentEvent
    await request(cust.app)
      .post('/api/v1/orders')
      .set('Cookie', cust.cookieHeader)
      .set('X-CSRF-Token', cust.csrf)
      .send({ checkoutSessionId: cust.session.sessionId, paymentId: payment.id })
      .expect(409);

    expect(await OrderModel.countDocuments({ checkoutSession: cust.session.sessionId })).toBe(0);

    // Replenish stock to allow clean order creation -> test status transitions & cancellation
    await ProductModel.updateOne(
      { _id: cust.product._id, 'variants.variantSku': 'M13-VAR-BLK' },
      { $set: { 'variants.$.stockQuantity': 3, stockCount: 3 } },
    ).exec();

    const createRes = await request(cust.app)
      .post('/api/v1/orders')
      .set('Cookie', cust.cookieHeader)
      .set('X-CSRF-Token', cust.csrf)
      .send({ checkoutSessionId: cust.session.sessionId, paymentId: payment.id })
      .expect(201);
    const createdOrder = (createRes.body as SuccessEnvelope<{ order: OrderDto }>).data.order;

    // Invalid status transition (confirmed -> delivered skipping steps) rejected
    await expect(
      orderService.transitionFulfillmentStatus({
        orderIdentifier: createdOrder.orderNumber,
        nextStatus: 'delivered',
        description: 'Skip invalid',
        actorId: null,
        actorRole: 'system',
        eventSource: 'system',
      }),
    ).rejects.toThrow(/Invalid order status transition/);

    // Valid transition: confirmed -> processing appends tracking event
    await orderService.transitionFulfillmentStatus({
      orderIdentifier: createdOrder.orderNumber,
      nextStatus: 'processing',
      description: 'Warehouse started packing items.',
      actorId: null,
      actorRole: 'order_manager',
      eventSource: 'system',
    });

    const trackRes = await request(cust.app)
      .get(`/api/v1/users/me/orders/${createdOrder.orderNumber}/tracking`)
      .set('Cookie', cust.cookieHeader)
      .expect(200);
    const tracking = (trackRes.body as SuccessEnvelope<OrderTrackingResponseData>).data;
    expect(tracking.fulfillmentStatus).toBe('processing');
    expect(tracking.tracking.isShipmentIntegrated).toBe(false);
    expect(tracking.history.map((h) => h.newStatus)).toEqual([
      'pending_confirmation',
      'confirmed',
      'processing',
    ]);

    // Order list filtering & pagination works server-side
    const listRes = await request(cust.app)
      .get(
        `/api/v1/users/me/orders?page=1&limit=5&status=processing&search=${createdOrder.orderNumber.slice(0, 8)}&sort=newest`,
      )
      .set('Cookie', cust.cookieHeader)
      .expect(200);
    const listData = (listRes.body as SuccessEnvelope<OrderListResponseData>).data;
    expect(listData.items).toHaveLength(1);
    expect(listData.pagination.totalProducts).toBe(1);

    // Cancel eligible order with mocked razorpay refund -> restores stock & rejects repeat cancel
    vi.spyOn(razorpayProvider, 'createRefund').mockResolvedValueOnce({
      refundId: 'rfnd_m13_1001',
      providerPaymentId: payment.providerPaymentId ?? 'pay_rfnd_1',
      amountMinor: payment.amountMinor,
      status: 'processed',
    });

    const cancelRes = await request(cust.app)
      .post(`/api/v1/users/me/orders/${createdOrder.orderNumber}/cancel`)
      .set('Cookie', cust.cookieHeader)
      .set('X-CSRF-Token', cust.csrf)
      .send({ reason: 'Changed delivery plan' })
      .expect(200);
    const cancelled = (cancelRes.body as SuccessEnvelope<{ order: OrderDto }>).data.order;
    expect(cancelled.fulfillmentStatus).toBe('cancelled');
    expect(cancelled.cancellation.inventoryRestored).toBe(true);
    expect(cancelled.cancellation.refundStatus).toBe('refunded');
    expect(cancelled.cancellation.refundReference).toBe('rfnd_m13_1001');

    // Stock restored 1 -> 3 (variant) and total 3
    const restoredProd = await ProductModel.findById(cust.product._id).lean();
    expect(restoredProd?.variants[0]?.stockQuantity).toBe(3);

    // Repeat cancel blocked cleanly (409)
    await request(cust.app)
      .post(`/api/v1/users/me/orders/${createdOrder.orderNumber}/cancel`)
      .set('Cookie', cust.cookieHeader)
      .set('X-CSRF-Token', cust.csrf)
      .send({ reason: 'Duplicate cancel attempt' })
      .expect(409);
  });
});
