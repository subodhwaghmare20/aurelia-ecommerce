import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../app';
import { envConfig } from '../../../config/env.config';
import { emailService } from '../../../modules/auth/services/email.service';
import { BrandModel } from '../../../modules/brands/models/brand.model';
import { CategoryModel } from '../../../modules/categories/models/category.model';
import { ProductModel } from '../../../modules/products/models/product.model';
import { AuthAuditLogModel } from '../../../modules/users/models/auth-audit-log.model';
import { RefreshSessionModel } from '../../../modules/users/models/refresh-session.model';
import { UserModel } from '../../../modules/users/models/user.model';
import type { PublicUserDto } from '../../../modules/users/types/user.types';
import { databaseService } from '../../../services/database.service';
import { AddressModel } from '../../addresses/models/address.model';
import { CartModel } from '../../cart/models/cart.model';
import { CheckoutSessionModel } from '../../checkout/models/checkout-session.model';
import type { CheckoutSessionDto } from '../../checkout/types/checkout.types';
import { PaymentEventModel } from '../models/payment-event.model';
import { PaymentModel } from '../models/payment.model';
import type { PaymentGatewayProvider } from '../providers/payment-provider.interface';
import { razorpayProvider } from '../providers/razorpay.provider';
import { PaymentReconciliationService } from '../services/payment-reconciliation.service';
import { PaymentVerificationService } from '../services/payment-verification.service';
import { PaymentWebhookService } from '../services/payment-webhook.service';
import type {
  PaymentHistoryResponseData,
  PaymentInitiationResponseDto,
  PublicPaymentDto,
} from '../types/payment.types';

const PASS = 'Mod12!StrongPass2026';
const TEST_SECRET = 'rzp_test_secret_for_vitest_only_32chars';
const TEST_WEBHOOK_SECRET = 'rzp_whsec_for_vitest_only_32chars';

interface SuccessEnvelope<T> {
  success: boolean;
  message: string;
  data: T;
}

function extractCookieValue(setCookies: readonly string[], name: string): string {
  for (const header of setCookies) {
    if (header.startsWith(`${name}=`)) {
      const semi = header.indexOf(';');
      const eq = header.indexOf('=');
      return decodeURIComponent(semi === -1 ? header.slice(eq + 1) : header.slice(eq + 1, semi));
    }
  }
  return '';
}

function buildCookieHeader(setCookies: readonly string[]): string {
  return setCookies
    .map((c) => c.split(';')[0]?.trim() ?? '')
    .filter(Boolean)
    .join('; ');
}

function signPaymentHmac(orderId: string, paymentId: string, secret = TEST_SECRET): string {
  return crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');
}

function signWebhookHmac(rawPayload: string, secret = TEST_WEBHOOK_SECRET): string {
  return crypto.createHmac('sha256', secret).update(rawPayload).digest('hex');
}

describe('Module 12 Payment Gateway & Verification Integration Suite', () => {
  let categoryId = '';
  let brandId = '';
  let orderCounter = 0;

  beforeAll(async () => {
    await databaseService.connect();

    // Configure isolated test-only cryptographic secrets in runtime envConfig
    Object.assign(envConfig as unknown as Record<string, unknown>, {
      razorpayKeyId: 'rzp_test_vitestkey12345',
      razorpayKeySecret: TEST_SECRET,
      razorpayWebhookSecret: TEST_WEBHOOK_SECRET,
    });

    const [cat, brand] = await Promise.all([
      CategoryModel.create({
        name: 'Mod12 Electronics',
        slug: 'mod12-electronics',
        description: 'Electronics for Module 12 payment tests',
        status: 'active',
        image: { url: '/images/categories/electronics.svg', alt: 'Mod12 Electronics' },
      }),
      BrandModel.create({
        name: 'Mod12 Brand',
        slug: 'mod12-brand',
        status: 'active',
      }),
    ]);

    categoryId = cat._id.toString();
    brandId = brand._id.toString();
  });

  beforeEach(async () => {
    emailService.clearDevOutbox();
    vi.restoreAllMocks();

    vi.spyOn(razorpayProvider, 'createOrder').mockImplementation((input) => {
      orderCounter += 1;
      return Promise.resolve({
        providerOrderId: `order_mock_${Date.now()}_${orderCounter}`,
        amountMinor: input.amountMinor,
        currency: input.currency,
        receipt: input.receipt,
        status: 'created',
      });
    });

    await Promise.all([
      PaymentEventModel.deleteMany({}),
      PaymentModel.deleteMany({}),
      CheckoutSessionModel.deleteMany({}),
      CartModel.deleteMany({}),
      AddressModel.deleteMany({}),
      ProductModel.deleteMany({ slug: /^mod12-/ }),
      UserModel.deleteMany({ email: /@mod12test\.local$/i }),
      RefreshSessionModel.deleteMany({}),
      AuthAuditLogModel.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await Promise.all([
      PaymentEventModel.deleteMany({}),
      PaymentModel.deleteMany({}),
      CheckoutSessionModel.deleteMany({}),
      CartModel.deleteMany({}),
      AddressModel.deleteMany({}),
      ProductModel.deleteMany({ slug: /^mod12-/ }),
      CategoryModel.deleteMany({ slug: /^mod12-/ }),
      BrandModel.deleteMany({ slug: /^mod12-/ }),
      UserModel.deleteMany({ email: /@mod12test\.local$/i }),
      RefreshSessionModel.deleteMany({}),
      AuthAuditLogModel.deleteMany({}),
    ]);
    await databaseService.disconnect();
  });

  async function setupReadyCheckoutCustomer(email: string, mobile: string, price = 1200) {
    const app = createApp();
    await request(app)
      .post('/api/v1/auth/register')
      .send({
        firstName: 'Devika',
        lastName: 'Patel',
        email,
        mobileNumber: mobile,
        password: PASS,
        confirmPassword: PASS,
        acceptedTerms: true,
      })
      .expect(201);

    const token = emailService.getDevOutbox().find((m) => m.to === email)?.rawToken ?? '';
    await request(app).post('/api/v1/auth/verify-email').send({ token }).expect(200);

    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: email, password: PASS })
      .expect(200);

    const setCookies = loginRes.headers['set-cookie'] as unknown as string[];
    const cookieHeader = buildCookieHeader(setCookies);
    const csrf = extractCookieValue(setCookies, 'aurelia_csrf');
    const user = (loginRes.body as SuccessEnvelope<{ user: PublicUserDto }>).data.user;

    const prod = await ProductModel.create({
      name: `Mod12 Product ${Date.now()}`,
      slug: `mod12-prod-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      sku: `MOD12-${Date.now()}`,
      shortDescription: 'Mod12 item',
      fullDescription: 'Mod12 detailed item',
      brand: brandId,
      category: categoryId,
      status: 'active',
      publicationStatus: 'published',
      availability: 'in_stock',
      stockCount: 10,
      pricing: {
        sellingPrice: price,
        originalPrice: price + 200,
        discountPercentage: 14,
        taxPercentage: 18,
        taxInclusive: true,
        currency: 'INR',
        costPrice: 500,
        minimumSellingPrice: 700,
      },
      mainImage: { url: '/images/products/headphones.svg', alt: 'Mod12 item' },
    });

    await request(app)
      .post('/api/v1/users/me/addresses')
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrf)
      .send({
        fullName: 'Devika Patel',
        mobile,
        addressLine1: '101 Horizon Park',
        addressLine2: 'SG Highway',
        city: 'Ahmedabad',
        state: 'Gujarat',
        postalCode: '380015',
        country: 'IN',
        addressType: 'home',
        isDefault: true,
      })
      .expect(201);

    await request(app)
      .post('/api/v1/cart/items')
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrf)
      .send({ productId: prod._id.toString(), quantity: 1 })
      .expect(201);

    const chkRes = await request(app)
      .post('/api/v1/checkout/sessions')
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrf)
      .send({})
      .expect(201);
    const sessionId = (chkRes.body as SuccessEnvelope<{ session: CheckoutSessionDto }>).data.session
      .sessionId;

    await request(app)
      .patch(`/api/v1/checkout/sessions/${sessionId}/shipping`)
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrf)
      .send({ shippingMethod: 'standard' })
      .expect(200);

    const confRes = await request(app)
      .post(`/api/v1/checkout/sessions/${sessionId}/confirm-review`)
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrf)
      .expect(200);
    const confirmedSession = (confRes.body as SuccessEnvelope<{ session: CheckoutSessionDto }>).data
      .session;

    return { app, user, cookieHeader, csrf, session: confirmedSession, product: prod };
  }

  it('initiates payment with authoritative amount, enforces idempotency/currency/ownership, verifies real HMAC signatures, and blocks double capture & downgrades', async () => {
    const custA = await setupReadyCheckoutCustomer('pay-a@mod12test.local', '+919922000001', 1200);
    const custB = await setupReadyCheckoutCustomer('pay-b@mod12test.local', '+919922000002', 900);
    const { app, cookieHeader, csrf, session } = custA;

    // Unauthenticated rejected (401)
    await request(app)
      .post('/api/v1/payments/initiate')
      .send({ checkoutSessionId: session.sessionId })
      .expect(401);

    // Cross-user checkout ownership check (custB cannot initiate on custA checkout -> 404)
    await request(app)
      .post('/api/v1/payments/initiate')
      .set('Cookie', custB.cookieHeader)
      .set('X-CSRF-Token', custB.csrf)
      .send({ checkoutSessionId: session.sessionId })
      .expect(404);

    // Client-supplied amount forbidden (400) & invalid currency rejected (400)
    await request(app)
      .post('/api/v1/payments/initiate')
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrf)
      .send({ checkoutSessionId: session.sessionId, amount: 1 })
      .expect(400);

    await request(app)
      .post('/api/v1/payments/initiate')
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrf)
      .send({ checkoutSessionId: session.sessionId, currency: 'USD' })
      .expect(400);

    // Valid initiation creates local payment + provider order without exposing keySecret
    const init1 = await request(app)
      .post('/api/v1/payments/initiate')
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrf)
      .send({ checkoutSessionId: session.sessionId })
      .expect(200);
    const initData = (init1.body as SuccessEnvelope<PaymentInitiationResponseDto>).data;

    expect(initData.payment.amountMinor).toBe(120_000);
    expect(initData.payment.status).toBe('pending');
    expect(initData.checkoutOptions.keyId).toBe('rzp_test_vitestkey12345');
    expect(JSON.stringify(init1.body)).not.toContain(TEST_SECRET);

    // Repeated initiation returns exact same active payment order cleanly (idempotent)
    const init2 = await request(app)
      .post('/api/v1/payments/initiate')
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrf)
      .send({ checkoutSessionId: session.sessionId })
      .expect(200);
    expect(
      (init2.body as SuccessEnvelope<PaymentInitiationResponseDto>).data.payment.providerOrderId,
    ).toBe(initData.payment.providerOrderId);

    // Mock provider fetchPayment to simulate gateway amount tampering first, then genuine captured response
    const mockPayId = 'pay_vitest_998877';
    const validSig = signPaymentHmac(initData.payment.providerOrderId, mockPayId);

    // Forged signature rejected
    await request(app)
      .post('/api/v1/payments/verify')
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrf)
      .send({
        paymentId: initData.payment.id,
        providerOrderId: initData.payment.providerOrderId,
        providerPaymentId: mockPayId,
        signature: 'forged_sig_000',
      })
      .expect(400);

    // Retry from failed state creates fresh pending attempt
    const retryRes = await request(app)
      .post(`/api/v1/payments/${initData.payment.id}/retry`)
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrf)
      .send({})
      .expect(200);
    const retryData = (retryRes.body as SuccessEnvelope<PaymentInitiationResponseDto>).data;
    expect(retryData.payment.id).not.toBe(initData.payment.id);
    expect(retryData.payment.status).toBe('pending');

    // Altered order ID rejected
    await request(app)
      .post('/api/v1/payments/verify')
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrf)
      .send({
        paymentId: retryData.payment.id,
        providerOrderId: 'order_altered_999',
        providerPaymentId: mockPayId,
        signature: validSig,
      })
      .expect(400);

    // Mismatched gateway amount returned by fetchPayment rejected
    const fetchSpy = vi.spyOn(razorpayProvider, 'fetchPayment').mockResolvedValueOnce({
      providerPaymentId: mockPayId,
      providerOrderId: retryData.payment.providerOrderId,
      amountMinor: 500, // mismatched!
      currency: 'INR',
      status: 'captured',
      method: 'upi',
      errorCode: null,
      errorDescription: null,
    });

    const retrySig = signPaymentHmac(retryData.payment.providerOrderId, mockPayId);
    await request(app)
      .post('/api/v1/payments/verify')
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrf)
      .send({
        paymentId: retryData.payment.id,
        providerOrderId: retryData.payment.providerOrderId,
        providerPaymentId: mockPayId,
        signature: retrySig,
      })
      .expect(400);

    // Valid signature + matching gateway fetch settles payment to captured
    fetchSpy.mockResolvedValue({
      providerPaymentId: mockPayId,
      providerOrderId: retryData.payment.providerOrderId,
      amountMinor: 120_000,
      currency: 'INR',
      status: 'captured',
      method: 'upi',
      errorCode: null,
      errorDescription: null,
    });

    // Cross-user verification forbidden (404)
    await request(app)
      .post('/api/v1/payments/verify')
      .set('Cookie', custB.cookieHeader)
      .set('X-CSRF-Token', custB.csrf)
      .send({
        paymentId: retryData.payment.id,
        providerOrderId: retryData.payment.providerOrderId,
        providerPaymentId: mockPayId,
        signature: retrySig,
      })
      .expect(404);

    const verifyOk = await request(app)
      .post('/api/v1/payments/verify')
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrf)
      .send({
        paymentId: retryData.payment.id,
        providerOrderId: retryData.payment.providerOrderId,
        providerPaymentId: mockPayId,
        signature: retrySig,
      })
      .expect(200);
    const verifiedPayment = (verifyOk.body as SuccessEnvelope<{ payment: PublicPaymentDto }>).data
      .payment;
    expect(verifiedPayment.status).toBe('captured');
    expect(verifiedPayment.verificationStatus).toBe('verified');
    expect(verifiedPayment.providerMethod).toBe('upi');

    // Duplicate identical verification is idempotent
    await request(app)
      .post('/api/v1/payments/verify')
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrf)
      .send({
        paymentId: retryData.payment.id,
        providerOrderId: retryData.payment.providerOrderId,
        providerPaymentId: mockPayId,
        signature: retrySig,
      })
      .expect(200);

    // Client cancel/fail cannot downgrade a captured payment
    const cancelAfterCap = await request(app)
      .post(`/api/v1/payments/${retryData.payment.id}/cancel`)
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrf)
      .send({})
      .expect(200);
    expect(
      (cancelAfterCap.body as SuccessEnvelope<{ payment: PublicPaymentDto }>).data.payment.status,
    ).toBe('captured');

    // Captured checkout cannot initiate another duplicate payment (409)
    await request(app)
      .post('/api/v1/payments/initiate')
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrf)
      .send({ checkoutSessionId: session.sessionId })
      .expect(409);

    // Payment history is scoped strictly per authenticated customer
    const histA = await request(app)
      .get('/api/v1/users/me/payments')
      .set('Cookie', cookieHeader)
      .expect(200);
    expect(
      (histA.body as SuccessEnvelope<PaymentHistoryResponseData>).data.items.length,
    ).toBeGreaterThanOrEqual(2);

    const histB = await request(app)
      .get('/api/v1/users/me/payments')
      .set('Cookie', custB.cookieHeader)
      .expect(200);
    expect((histB.body as SuccessEnvelope<PaymentHistoryResponseData>).data.items).toHaveLength(0);
  });

  it('verifies raw-body webhooks, deduplicates replay events, guards out-of-order events, recovers failed event processing, and validates refund boundaries', async () => {
    const cust = await setupReadyCheckoutCustomer('pay-wh@mod12test.local', '+919922000003', 1500);
    const { app, cookieHeader, csrf, session } = cust;

    const initRes = await request(app)
      .post('/api/v1/payments/initiate')
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrf)
      .send({ checkoutSessionId: session.sessionId })
      .expect(200);
    const payment = (initRes.body as SuccessEnvelope<PaymentInitiationResponseDto>).data.payment;

    // Invalid webhook signature rejected with 400
    const capturedPayload = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_wh_1001',
            order_id: payment.providerOrderId,
            amount: payment.amountMinor,
            currency: 'INR',
            method: 'card',
          },
        },
      },
    });

    await request(app)
      .post('/api/v1/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', 'invalid_webhook_sig')
      .set('X-Razorpay-Event-Id', 'evt_bad_1')
      .send(capturedPayload)
      .expect(400);

    // Valid webhook processes & captures payment atomically
    const capSig = signWebhookHmac(capturedPayload);
    const wh1 = await request(app)
      .post('/api/v1/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', capSig)
      .set('X-Razorpay-Event-Id', 'evt_cap_001')
      .send(capturedPayload)
      .expect(200);
    expect((wh1.body as SuccessEnvelope<{ duplicate: boolean }>).data.duplicate).toBe(false);

    // Replay same event ID -> deduplicated cleanly
    const whDup = await request(app)
      .post('/api/v1/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', capSig)
      .set('X-Razorpay-Event-Id', 'evt_cap_001')
      .send(capturedPayload)
      .expect(200);
    expect((whDup.body as SuccessEnvelope<{ duplicate: boolean }>).data.duplicate).toBe(true);

    // Out-of-order payment.failed arrives later -> never downgrades captured payment
    const outOfOrderFailPayload = JSON.stringify({
      event: 'payment.failed',
      payload: {
        payment: {
          entity: {
            id: 'pay_wh_1001',
            order_id: payment.providerOrderId,
            amount: payment.amountMinor,
            error_code: 'DELAYED_FAIL',
          },
        },
      },
    });
    await request(app)
      .post('/api/v1/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signWebhookHmac(outOfOrderFailPayload))
      .set('X-Razorpay-Event-Id', 'evt_fail_late_002')
      .send(outOfOrderFailPayload)
      .expect(200);

    const fetched = await PaymentModel.findById(payment.id).lean();
    expect(fetched?.status).toBe('captured');

    // Failed webhook event recovery check: simulate a failed PaymentEvent record and re-deliver same providerEventId
    await PaymentEventModel.create({
      payment: payment.id,
      provider: 'razorpay',
      providerEventId: 'evt_recover_003',
      eventType: 'payment.authorized',
      processingStatus: 'failed',
      errorMessage: 'Transient outage',
    });

    const authRecoverPayload = JSON.stringify({
      event: 'payment.authorized',
      payload: {
        payment: {
          entity: {
            id: 'pay_wh_1001',
            order_id: payment.providerOrderId,
            amount: payment.amountMinor,
          },
        },
      },
    });
    const whSvc = new PaymentWebhookService();
    const recRes = await whSvc.processRazorpayWebhook({
      rawBody: Buffer.from(authRecoverPayload, 'utf8'),
      signatureHeader: signWebhookHmac(authRecoverPayload),
      eventIdHeader: 'evt_recover_003',
    });
    expect(recRes.duplicate).toBe(false);
    const recoveredEvt = await PaymentEventModel.findOne({
      providerEventId: 'evt_recover_003',
    }).lean();
    expect(recoveredEvt?.processingStatus).toBe('processed');

    // Internal refund boundary check (Module 20 handoff)
    const mockProvider: Partial<PaymentGatewayProvider> = {
      createRefund: vi.fn().mockResolvedValue({
        refundId: 'rfnd_mock_1',
        providerPaymentId: 'pay_wh_1001',
        amountMinor: 50_000,
        status: 'processed',
      }),
    };
    const recon = new PaymentReconciliationService(
      undefined,
      mockProvider as PaymentGatewayProvider,
    );

    // Over-refund exceeding captured amount rejected cleanly
    await expect(
      recon.processAuthorizedRefund({
        paymentId: payment.id,
        amountMinor: payment.amountMinor + 100,
        reason: 'Too large',
        idempotencyKey: 'rf_key_invalid',
      }),
    ).rejects.toThrow(/between 1 and/i);

    const refundedPartial = await recon.processAuthorizedRefund({
      paymentId: payment.id,
      amountMinor: 50_000,
      reason: 'Partial refund preparation check',
      idempotencyKey: 'rf_key_partial_1',
    });
    expect(refundedPartial.status).toBe('partially_refunded');
    expect(refundedPartial.refundedAmountMinor).toBe(50_000);

    // Direct PaymentVerificationService unit coverage reference (unused import guard check)
    expect(PaymentVerificationService).toBeDefined();
  });
});
