import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../app';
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
import type { PublicAddressDto } from '../../addresses/types/address.types';
import { CartModel } from '../../cart/models/cart.model';
import { CheckoutSessionModel } from '../models/checkout-session.model';
import type {
  CheckoutSessionDto,
  CheckoutValidationResultDto,
  ShippingMethodOptionDto,
} from '../types/checkout.types';

const PASS = 'Mod11!StrongPass2026';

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

function validAddressPayload(overrides: Record<string, unknown> = {}) {
  return {
    fullName: 'Rohan Kulkarni',
    mobile: '+919845001122',
    alternateMobile: null,
    addressLine1: 'Flat 402, Meridian Tower',
    addressLine2: '100 Feet Road, Indiranagar',
    landmark: 'Near Metro Station',
    city: 'Bengaluru',
    state: 'Karnataka',
    postalCode: '560038',
    country: 'IN',
    addressType: 'home',
    isDefault: false,
    ...overrides,
  };
}

describe('Module 11 Address Management & Checkout System Suite', () => {
  let categoryId = '';
  let brandId = '';

  beforeAll(async () => {
    await databaseService.connect();

    const [cat, brand] = await Promise.all([
      CategoryModel.create({
        name: 'Mod11 Electronics',
        slug: 'mod11-electronics',
        description: 'Electronics for Module 11 checkout tests',
        status: 'active',
        image: { url: '/images/categories/electronics.svg', alt: 'Mod11 Electronics' },
      }),
      BrandModel.create({
        name: 'Mod11 Brand',
        slug: 'mod11-brand',
        status: 'active',
      }),
    ]);

    categoryId = cat._id.toString();
    brandId = brand._id.toString();
  });

  beforeEach(async () => {
    emailService.clearDevOutbox();
    await Promise.all([
      CheckoutSessionModel.deleteMany({}),
      CartModel.deleteMany({}),
      AddressModel.deleteMany({}),
      ProductModel.deleteMany({ slug: /^mod11-/ }),
      UserModel.deleteMany({ email: /@mod11test\.local$/i }),
      RefreshSessionModel.deleteMany({}),
      AuthAuditLogModel.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    await Promise.all([
      CheckoutSessionModel.deleteMany({}),
      CartModel.deleteMany({}),
      AddressModel.deleteMany({}),
      ProductModel.deleteMany({ slug: /^mod11-/ }),
      CategoryModel.deleteMany({ slug: /^mod11-/ }),
      BrandModel.deleteMany({ slug: /^mod11-/ }),
      UserModel.deleteMany({ email: /@mod11test\.local$/i }),
      RefreshSessionModel.deleteMany({}),
      AuthAuditLogModel.deleteMany({}),
    ]);
    await databaseService.disconnect();
  });

  async function seedProduct(index: number, overrides: Record<string, unknown> = {}) {
    return ProductModel.create({
      name: `Mod11 Checkout Product ${index}`,
      slug: `mod11-checkout-product-${index}`,
      sku: `MOD11-SKU-${index}-${Date.now()}`,
      shortDescription: `Mod11 short ${index}`,
      fullDescription: `Mod11 full ${index}`,
      brand: brandId,
      category: categoryId,
      status: 'active',
      publicationStatus: 'published',
      availability: 'in_stock',
      stockCount: 12,
      pricing: {
        sellingPrice: 600,
        originalPrice: 800,
        discountPercentage: 25,
        taxPercentage: 18,
        taxInclusive: true,
        currency: 'INR',
        costPrice: 350,
        minimumSellingPrice: 450,
      },
      mainImage: {
        url: '/images/products/headphones.svg',
        alt: `Mod11 Product ${index}`,
      },
      shippingInfo: {
        freeShippingEligible: false,
        estimatedDispatchDays: 2,
        shippingWeightGrams: 400,
      },
      ...overrides,
    });
  }

  async function registerAndLoginCustomer(email: string, mobile: string) {
    const app = createApp();
    await request(app)
      .post('/api/v1/auth/register')
      .send({
        firstName: 'Rohan',
        lastName: 'Kulkarni',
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
    return { app, user, cookieHeader, csrf };
  }

  it('manages saved addresses CRUD, single default promotion on change/delete, international validation, max limit, and cross-user isolation', async () => {
    const app = createApp();
    await request(app).get('/api/v1/users/me/addresses').expect(401);

    const custA = await registerAndLoginCustomer('addr-a@mod11test.local', '+919911000001');
    const custB = await registerAndLoginCustomer('addr-b@mod11test.local', '+919911000002');

    // Validation & mass-assignment checks
    await request(app)
      .post('/api/v1/users/me/addresses')
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf)
      .send(validAddressPayload({ userId: custB.user.id }))
      .expect(400);

    await request(app)
      .post('/api/v1/users/me/addresses')
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf)
      .send(validAddressPayload({ postalCode: 'ABC123', country: 'IN', mobile: '123' }))
      .expect(400);

    // First address becomes default automatically
    const res1 = await request(app)
      .post('/api/v1/users/me/addresses')
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf)
      .send(validAddressPayload())
      .expect(201);
    const addr1 = (res1.body as SuccessEnvelope<{ address: PublicAddressDto }>).data.address;
    expect(addr1.isDefault).toBe(true);

    // Second address (US ZIP format supported cleanly) set as default -> clears first default
    const res2 = await request(app)
      .post('/api/v1/users/me/addresses')
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf)
      .send(
        validAddressPayload({
          country: 'US',
          postalCode: '94107',
          city: 'San Francisco',
          state: 'California',
          addressType: 'work',
          isDefault: true,
        }),
      )
      .expect(201);
    const addr2 = (res2.body as SuccessEnvelope<{ address: PublicAddressDto }>).data.address;
    expect(addr2.isDefault).toBe(true);

    // Verify only 1 default address exists for custA
    const listRes = await request(app)
      .get('/api/v1/users/me/addresses')
      .set('Cookie', custA.cookieHeader)
      .expect(200);
    const allA = (listRes.body as SuccessEnvelope<{ addresses: PublicAddressDto[] }>).data
      .addresses;
    expect(allA.filter((a) => a.isDefault)).toHaveLength(1);
    expect(allA.find((a) => a.id === addr1.id)?.isDefault).toBe(false);

    // Update address & cross-field country/postal check
    await request(app)
      .patch(`/api/v1/users/me/addresses/${addr1.id}`)
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf)
      .send({ country: 'IN', postalCode: '94107' })
      .expect(400);

    await request(app)
      .patch(`/api/v1/users/me/addresses/${addr1.id}`)
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf)
      .send({ landmark: 'Opposite Park' })
      .expect(200);

    // Cross-user IDOR isolation
    await request(app)
      .get(`/api/v1/users/me/addresses/${addr1.id}`)
      .set('Cookie', custB.cookieHeader)
      .expect(404);
    await request(app)
      .patch(`/api/v1/users/me/addresses/${addr1.id}/default`)
      .set('Cookie', custB.cookieHeader)
      .set('X-CSRF-Token', custB.csrf)
      .expect(404);
    await request(app)
      .delete(`/api/v1/users/me/addresses/${addr1.id}`)
      .set('Cookie', custB.cookieHeader)
      .set('X-CSRF-Token', custB.csrf)
      .expect(404);

    // Deleting current default (addr2) automatically promotes remaining addr1 to default
    const delRes = await request(app)
      .delete(`/api/v1/users/me/addresses/${addr2.id}`)
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf)
      .expect(200);
    expect(
      (delRes.body as SuccessEnvelope<{ promotedDefaultId: string | null }>).data.promotedDefaultId,
    ).toBe(addr1.id);

    // Enforce saved address cap (15 max -> 16th fails with 400)
    for (let i = 2; i <= 15; i++) {
      await request(app)
        .post('/api/v1/users/me/addresses')
        .set('Cookie', custA.cookieHeader)
        .set('X-CSRF-Token', custA.csrf)
        .send(validAddressPayload({ fullName: `Address Entry ${i}` }))
        .expect(201);
    }
    await request(app)
      .post('/api/v1/users/me/addresses')
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf)
      .send(validAddressPayload({ fullName: 'Over Limit Entry' }))
      .expect(400);
  });

  it('executes complete checkout lifecycle: address/shipping/review/payment prep, weight/postal rules, tax/pricing validation, expiration & session isolation without deducting stock', async () => {
    const app = createApp();
    await request(app).post('/api/v1/checkout/sessions').expect(401);

    const custA = await registerAndLoginCustomer('chk-a@mod11test.local', '+919911000003');
    const custB = await registerAndLoginCustomer('chk-b@mod11test.local', '+919911000004');

    // Empty cart cannot initiate checkout
    await request(app)
      .post('/api/v1/checkout/sessions')
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf)
      .send({})
      .expect(400);

    const p1 = await seedProduct(1, {
      stockCount: 8,
      pricing: {
        sellingPrice: 600,
        originalPrice: 800,
        discountPercentage: 25,
        taxPercentage: 18,
        taxInclusive: false,
        currency: 'INR',
        costPrice: 300,
        minimumSellingPrice: 400,
      },
      shippingInfo: {
        freeShippingEligible: false,
        estimatedDispatchDays: 2,
        shippingWeightGrams: 500,
      },
    });

    await request(app)
      .post('/api/v1/cart/items')
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf)
      .send({ productId: p1._id.toString(), quantity: 1 })
      .expect(201);

    // Create 3 addresses: regular IN, Express-restricted remote IN (799001), unserviceable (999999)
    const addrRegularRes = await request(app)
      .post('/api/v1/users/me/addresses')
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf)
      .send(validAddressPayload({ postalCode: '560038', isDefault: true }))
      .expect(201);
    const addrRegular = (addrRegularRes.body as SuccessEnvelope<{ address: PublicAddressDto }>).data
      .address;

    const addrRemoteRes = await request(app)
      .post('/api/v1/users/me/addresses')
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf)
      .send(validAddressPayload({ postalCode: '799001' }))
      .expect(201);
    const addrRemote = (addrRemoteRes.body as SuccessEnvelope<{ address: PublicAddressDto }>).data
      .address;

    const addrUnservRes = await request(app)
      .post('/api/v1/users/me/addresses')
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf)
      .send(validAddressPayload({ postalCode: '999999' }))
      .expect(201);
    const addrUnserv = (addrUnservRes.body as SuccessEnvelope<{ address: PublicAddressDto }>).data
      .address;

    // Create checkout session -> auto-selects default address
    const startRes = await request(app)
      .post('/api/v1/checkout/sessions')
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf)
      .send({})
      .expect(201);
    const session = (startRes.body as SuccessEnvelope<{ session: CheckoutSessionDto }>).data
      .session;
    expect(session.selectedAddressId).toBe(addrRegular.id);
    expect(session.status).toBe('shipping_pending');

    // Cross-user checkout session hijacking rejected (404)
    await request(app)
      .get(`/api/v1/checkout/sessions/${session.sessionId}`)
      .set('Cookie', custB.cookieHeader)
      .expect(404);

    // Client-supplied total manipulation rejected
    await request(app)
      .patch(`/api/v1/checkout/sessions/${session.sessionId}/shipping`)
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf)
      .send({ shippingMethod: 'express', totalPayable: 1 })
      .expect(400);

    // Check remote postal code rejects Express shipping
    await request(app)
      .patch(`/api/v1/checkout/sessions/${session.sessionId}/address`)
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf)
      .send({ addressId: addrRemote.id })
      .expect(200);

    const remoteShipRes = await request(app)
      .get(`/api/v1/checkout/sessions/${session.sessionId}/shipping-methods`)
      .set('Cookie', custA.cookieHeader)
      .expect(200);
    const remoteOpts = (
      remoteShipRes.body as SuccessEnvelope<{ options: ShippingMethodOptionDto[] }>
    ).data.options;
    expect(remoteOpts.find((o) => o.code === 'express')?.available).toBe(false);

    await request(app)
      .patch(`/api/v1/checkout/sessions/${session.sessionId}/shipping`)
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf)
      .send({ shippingMethod: 'express' })
      .expect(400);

    // Unserviceable address makes all shipping methods unavailable
    await request(app)
      .patch(`/api/v1/checkout/sessions/${session.sessionId}/address`)
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf)
      .send({ addressId: addrUnserv.id })
      .expect(200);
    const unservValRes = await request(app)
      .post(`/api/v1/checkout/sessions/${session.sessionId}/validate`)
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf)
      .expect(200);
    expect((unservValRes.body as SuccessEnvelope<CheckoutValidationResultDto>).data.valid).toBe(
      false,
    );

    // Switch back to regular address & select Express shipping (60000 + 18% ex-tax 10800 + express 14900 = 85700 paise)
    await request(app)
      .patch(`/api/v1/checkout/sessions/${session.sessionId}/address`)
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf)
      .send({ addressId: addrRegular.id })
      .expect(200);

    const selectExpressRes = await request(app)
      .patch(`/api/v1/checkout/sessions/${session.sessionId}/shipping`)
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf)
      .send({ shippingMethod: 'express' })
      .expect(200);
    const afterExpress = (selectExpressRes.body as SuccessEnvelope<{ session: CheckoutSessionDto }>)
      .data.session;
    expect(afterExpress.summary.netMerchandisePaise).toBe(60000);
    expect(afterExpress.summary.exclusiveTaxPaise).toBe(10800);
    expect(afterExpress.summary.shippingChargePaise).toBe(14900);
    expect(afterExpress.summary.totalPayablePaise).toBe(85700);
    expect(afterExpress.status).toBe('review_ready');

    // Simulate product price rise & out-of-stock drop -> confirmReview must block with 409!
    await ProductModel.updateOne(
      { _id: p1._id },
      { $set: { stockCount: 0, status: 'out_of_stock', availability: 'out_of_stock' } },
    );
    await request(app)
      .post(`/api/v1/checkout/sessions/${session.sessionId}/confirm-review`)
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf)
      .expect(409);

    // Restore stock & verify price change detection and valid payment_ready confirmation (no inventory deduction!)
    await ProductModel.updateOne(
      { _id: p1._id },
      {
        $set: {
          stockCount: 8,
          status: 'active',
          availability: 'in_stock',
          'pricing.sellingPrice': 700,
        },
      },
    );

    const confirmRes = await request(app)
      .post(`/api/v1/checkout/sessions/${session.sessionId}/confirm-review`)
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf)
      .expect(200);
    const confirmedSession = (confirmRes.body as SuccessEnvelope<{ session: CheckoutSessionDto }>)
      .data.session;

    expect(confirmedSession.status).toBe('payment_ready');
    expect(confirmedSession.paymentPreparationStatus).toBe('ready_for_module_12');
    expect(confirmedSession.items[0]?.priceChanged?.previousUnitPricePaise).toBe(60000);
    expect(confirmedSession.items[0]?.priceChanged?.currentUnitPricePaise).toBe(70000);
    expect(confirmedSession.summary.netMerchandisePaise).toBe(70000);

    // Stock MUST remain untouched (8) because orders/inventory deduction belong to Module 13
    const freshProduct = await ProductModel.findById(p1._id).lean();
    expect(freshProduct?.stockCount).toBe(8);

    // Expired session rejects cleanly with 410 GONE
    await CheckoutSessionModel.updateOne(
      { _id: session.sessionId },
      { $set: { expiresAt: new Date(Date.now() - 60_000) } },
    );
    await request(app)
      .get(`/api/v1/checkout/sessions/${session.sessionId}`)
      .set('Cookie', custA.cookieHeader)
      .expect(410);
  });
});
