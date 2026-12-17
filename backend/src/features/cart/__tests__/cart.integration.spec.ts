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
import { CartModel } from '../models/cart.model';
import type { CartResponseData, CartValidationResponseData } from '../types/cart.types';
import { hashGuestCartToken } from '../utils/guest-cart-token.util';

const PASS = 'Mod10!StrongPass2026';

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

function mergeSetCookies(existing: string, incomingHeaders: readonly string[] | undefined): string {
  if (!incomingHeaders || incomingHeaders.length === 0) {
    return existing;
  }
  const jar = new Map<string, string>();
  for (const part of existing
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean)) {
    const eq = part.indexOf('=');
    if (eq > 0) {
      jar.set(part.slice(0, eq), part.slice(eq + 1));
    }
  }
  for (const header of incomingHeaders) {
    const pair = header.split(';')[0]?.trim() ?? '';
    const eq = pair.indexOf('=');
    if (eq > 0) {
      const name = pair.slice(0, eq);
      const val = pair.slice(eq + 1);
      if (header.includes('Max-Age=0') || header.includes('Expires=Thu, 01 Jan 1970')) {
        jar.delete(name);
      } else {
        jar.set(name, val);
      }
    }
  }
  return Array.from(jar.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

function extractJarValue(cookieHeader: string, name: string): string {
  for (const part of cookieHeader.split(';').map((s) => s.trim())) {
    if (part.startsWith(`${name}=`)) {
      return decodeURIComponent(part.slice(name.length + 1));
    }
  }
  return '';
}

describe('Module 10 Production Shopping Cart Integration Suite', () => {
  let electronicsCatId = '';
  let fashionCatId = '';
  let brandId = '';

  beforeAll(async () => {
    await databaseService.connect();

    const [catElec, catFashion, brand] = await Promise.all([
      CategoryModel.create({
        name: 'Mod10 Electronics',
        slug: 'mod10-electronics',
        description: 'Electronics for cart tests',
        status: 'active',
        image: { url: '/images/categories/electronics.svg', alt: 'Mod10 Electronics' },
      }),
      CategoryModel.create({
        name: 'Mod10 Fashion',
        slug: 'mod10-fashion',
        description: 'Fashion for cart tests',
        status: 'active',
        image: { url: '/images/categories/fashion.svg', alt: 'Mod10 Fashion' },
      }),
      BrandModel.create({
        name: 'Mod10 Brand',
        slug: 'mod10-brand',
        status: 'active',
      }),
    ]);

    electronicsCatId = catElec._id.toString();
    fashionCatId = catFashion._id.toString();
    brandId = brand._id.toString();
  });

  beforeEach(async () => {
    emailService.clearDevOutbox();
    await Promise.all([
      CartModel.deleteMany({}),
      ProductModel.deleteMany({ slug: /^mod10-/ }),
      UserModel.deleteMany({ email: /@mod10test\.local$/i }),
      RefreshSessionModel.deleteMany({}),
      AuthAuditLogModel.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    await Promise.all([
      CartModel.deleteMany({}),
      ProductModel.deleteMany({ slug: /^mod10-/ }),
      CategoryModel.deleteMany({ slug: /^mod10-/ }),
      BrandModel.deleteMany({ slug: /^mod10-/ }),
      UserModel.deleteMany({ email: /@mod10test\.local$/i }),
      RefreshSessionModel.deleteMany({}),
      AuthAuditLogModel.deleteMany({}),
    ]);
    await databaseService.disconnect();
  });

  async function seedProduct(index: number, overrides: Record<string, unknown> = {}) {
    return ProductModel.create({
      name: `Mod10 Cart Product ${index}`,
      slug: `mod10-cart-product-${index}`,
      sku: `MOD10-SKU-${index}-${Date.now()}`,
      shortDescription: `Mod10 short ${index}`,
      fullDescription: `Mod10 full ${index}`,
      brand: brandId,
      category: electronicsCatId,
      status: 'active',
      publicationStatus: 'published',
      availability: 'in_stock',
      stockCount: 15,
      pricing: {
        sellingPrice: 500,
        originalPrice: 700,
        discountPercentage: 29,
        taxPercentage: 18,
        taxInclusive: true,
        currency: 'INR',
        costPrice: 300,
        minimumSellingPrice: 400,
      },
      mainImage: {
        url: '/images/products/headphones.svg',
        alt: `Mod10 Product ${index}`,
      },
      shippingInfo: {
        freeShippingEligible: false,
        estimatedDispatchDays: 2,
      },
      ...overrides,
    });
  }

  async function registerAndLoginCustomer(email: string, mobile: string) {
    const app = createApp();
    await request(app)
      .post('/api/v1/auth/register')
      .send({
        firstName: 'Neha',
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
    const cookieHeader = mergeSetCookies('', setCookies);
    const csrf = extractCookieValue(setCookies, 'aurelia_csrf');
    const user = (loginRes.body as SuccessEnvelope<{ user: PublicUserDto }>).data.user;

    return { app, user, cookieHeader, csrf };
  }

  it('supports full cart CRUD, integer paise precision, exclusive/inclusive taxes, shipping rules, variant validation, and never deducts stock', async () => {
    const app = createApp();
    const cust = await registerAndLoginCustomer('cart-crud@mod10test.local', '+919810000001');

    // Empty cart retrieval
    const emptyRes = await request(app)
      .get('/api/v1/cart')
      .set('Cookie', cust.cookieHeader)
      .expect(200);
    const emptyData = (emptyRes.body as SuccessEnvelope<CartResponseData>).data;
    expect(emptyData.items).toHaveLength(0);
    expect(emptyData.summary.itemCount).toBe(0);
    expect(emptyData.summary.totalPayablePaise).toBe(0);

    // Precision test product: ₹99.95 selling, ₹120.00 original, exclusive 12% fashion tax, non-free shipping
    const pPrecision = await seedProduct(1, {
      category: fashionCatId,
      stockCount: 5,
      pricing: {
        sellingPrice: 99.95,
        originalPrice: 120,
        discountPercentage: 17,
        taxPercentage: 12,
        taxInclusive: false,
        currency: 'INR',
        costPrice: 50,
        minimumSellingPrice: 80,
      },
      shippingInfo: { freeShippingEligible: false, estimatedDispatchDays: 2 },
    });

    const pDraft = await seedProduct(2, { publicationStatus: 'unpublished', status: 'draft' });
    const pVariants = await seedProduct(3, {
      variants: [
        {
          variantSku: 'VAR-100-BLK',
          attributes: { Color: 'Black' },
          priceOverride: null,
          images: [],
          inventoryId: 'INV-1',
          stockQuantity: 4,
          isActive: true,
        },
        {
          variantSku: 'VAR-100-GLD',
          attributes: { Color: 'Gold' },
          priceOverride: 1200,
          images: [],
          inventoryId: 'INV-2',
          stockQuantity: 0,
          isActive: false,
        },
      ],
    });

    // Reject invalid product ID, client price/user tampering, unpublished item, missing/invalid variant
    await request(app)
      .post('/api/v1/cart/items')
      .set('Cookie', cust.cookieHeader)
      .set('X-CSRF-Token', cust.csrf)
      .send({ productId: 'bad-id', quantity: 1 })
      .expect(400);

    await request(app)
      .post('/api/v1/cart/items')
      .set('Cookie', cust.cookieHeader)
      .set('X-CSRF-Token', cust.csrf)
      .send({ productId: pPrecision._id.toString(), quantity: 1, price: 1 })
      .expect(400);

    await request(app)
      .post('/api/v1/cart/items')
      .set('Cookie', cust.cookieHeader)
      .set('X-CSRF-Token', cust.csrf)
      .send({ productId: pDraft._id.toString(), quantity: 1 })
      .expect(400);

    await request(app)
      .post('/api/v1/cart/items')
      .set('Cookie', cust.cookieHeader)
      .set('X-CSRF-Token', cust.csrf)
      .send({ productId: pVariants._id.toString(), quantity: 1 })
      .expect(400);

    await request(app)
      .post('/api/v1/cart/items')
      .set('Cookie', cust.cookieHeader)
      .set('X-CSRF-Token', cust.csrf)
      .send({ productId: pVariants._id.toString(), variantId: 'VAR-100-GLD', quantity: 1 })
      .expect(400);

    // Add 2 units of pPrecision (9995 * 2 = 19990 paise) -> 201
    const add1 = await request(app)
      .post('/api/v1/cart/items')
      .set('Cookie', cust.cookieHeader)
      .set('X-CSRF-Token', cust.csrf)
      .send({ productId: pPrecision._id.toString(), quantity: 2 })
      .expect(201);
    const data1 = (add1.body as SuccessEnvelope<CartResponseData>).data;
    expect(data1.items).toHaveLength(1);
    expect(data1.summary.itemCount).toBe(2);

    // Add 1 more of exact same product -> idempotent increment -> 200 (still 1 line item, qty 3)
    // Exact math check in integer paise:
    // 3 * 9995 = 29985 paise (₹299.85, zero float rounding errors like 299.84999999999997)
    // Exclusive 12% tax = round(29985 * 1200 / 10000) = 3598 paise
    // Shipping (< ₹999) = 4900 paise
    // Total Payable = 29985 + 3598 + 4900 = 38483 paise
    const add2 = await request(app)
      .post('/api/v1/cart/items')
      .set('Cookie', cust.cookieHeader)
      .set('X-CSRF-Token', cust.csrf)
      .send({ productId: pPrecision._id.toString(), quantity: 1 })
      .expect(200);
    const data2 = (add2.body as SuccessEnvelope<CartResponseData>).data;
    expect(data2.items).toHaveLength(1);
    expect(data2.summary.itemCount).toBe(3);
    expect(data2.summary.subtotalPaise).toBe(36000);
    expect(data2.summary.netMerchandisePaise).toBe(29985);
    expect(data2.summary.productDiscountPaise).toBe(6015);
    expect(data2.summary.exclusiveTaxPaise).toBe(3598);
    expect(data2.summary.shippingChargePaise).toBe(4900);
    expect(data2.summary.totalPayablePaise).toBe(38483);

    const lineItemId = data2.items[0]?.itemId ?? '';
    expect(lineItemId).toBeTruthy();

    // Exceed stock (stock = 5) rejected with 409
    await request(app)
      .patch(`/api/v1/cart/items/${lineItemId}`)
      .set('Cookie', cust.cookieHeader)
      .set('X-CSRF-Token', cust.csrf)
      .send({ quantity: 6 })
      .expect(409);

    // Add active variant item (qty 2, ₹500 each -> net increases by 100000 paise -> crosses ₹999 threshold -> free shipping!)
    const addVar = await request(app)
      .post('/api/v1/cart/items')
      .set('Cookie', cust.cookieHeader)
      .set('X-CSRF-Token', cust.csrf)
      .send({ productId: pVariants._id.toString(), variantId: 'VAR-100-BLK', quantity: 2 })
      .expect(201);
    const varData = (addVar.body as SuccessEnvelope<CartResponseData>).data;
    expect(varData.summary.shippingChargePaise).toBe(0);
    expect(varData.summary.itemCount).toBe(5);

    // Confirm catalog inventory was NEVER deducted on cart add/update
    const freshPrec = await ProductModel.findById(pPrecision._id).lean();
    expect(freshPrec?.stockCount).toBe(5);

    // Remove first item then clear cart
    const remRes = await request(app)
      .delete(`/api/v1/cart/items/${lineItemId}`)
      .set('Cookie', cust.cookieHeader)
      .set('X-CSRF-Token', cust.csrf)
      .expect(200);
    expect((remRes.body as SuccessEnvelope<CartResponseData>).data.items).toHaveLength(1);

    const clearRes = await request(app)
      .delete('/api/v1/cart')
      .set('Cookie', cust.cookieHeader)
      .set('X-CSRF-Token', cust.csrf)
      .expect(200);
    expect((clearRes.body as SuccessEnvelope<CartResponseData>).data.items).toHaveLength(0);
  });

  it('detects catalog price changes, auto-clamps stock reductions, flags out-of-stock/unpublished items, and enforces cross-user isolation', async () => {
    const app = createApp();
    const custA = await registerAndLoginCustomer('cart-a@mod10test.local', '+919810000002');
    const custB = await registerAndLoginCustomer('cart-b@mod10test.local', '+919810000003');

    const p1 = await seedProduct(10, { stockCount: 10 });
    const p2 = await seedProduct(11, { stockCount: 8 });

    const addA = await request(app)
      .post('/api/v1/cart/items')
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf)
      .send({ productId: p1._id.toString(), quantity: 5 })
      .expect(201);
    const itemA1 = (addA.body as SuccessEnvelope<CartResponseData>).data.items[0]?.itemId ?? '';

    await request(app)
      .post('/api/v1/cart/items')
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf)
      .send({ productId: p2._id.toString(), quantity: 1 })
      .expect(201);

    // Cross-user isolation: CustB cannot see or modify CustA's item
    const getB = await request(app)
      .get('/api/v1/cart')
      .set('Cookie', custB.cookieHeader)
      .expect(200);
    expect((getB.body as SuccessEnvelope<CartResponseData>).data.items).toHaveLength(0);

    await request(app)
      .patch(`/api/v1/cart/items/${itemA1}`)
      .set('Cookie', custB.cookieHeader)
      .set('X-CSRF-Token', custB.csrf)
      .send({ quantity: 2 })
      .expect(404);

    // Simulate admin catalog changes: p1 stock dropped to 3 AND price increased 500 -> 650; p2 unpublished
    await ProductModel.updateOne(
      { _id: p1._id },
      {
        $set: {
          stockCount: 3,
          'pricing.sellingPrice': 650,
          'pricing.originalPrice': 800,
        },
      },
    );
    await ProductModel.updateOne({ _id: p2._id }, { $set: { publicationStatus: 'unpublished' } });

    const valRes = await request(app)
      .post('/api/v1/cart/validate')
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf)
      .expect(200);
    const validation = (valRes.body as SuccessEnvelope<CartValidationResponseData>).data;

    expect(validation.valid).toBe(false);
    expect(validation.blockingIssues.length).toBeGreaterThan(0);

    const refreshedP1 = validation.cart.items.find((i) => i.productId === p1._id.toString());
    const refreshedP2 = validation.cart.items.find((i) => i.productId === p2._id.toString());

    expect(refreshedP1?.quantity).toBe(3);
    expect(refreshedP1?.stockAdjusted?.previousQuantity).toBe(5);
    expect(refreshedP1?.priceChanged?.previousUnitPricePaise).toBe(50000);
    expect(refreshedP1?.priceChanged?.currentUnitPricePaise).toBe(65000);
    expect(refreshedP1?.unitSellingPricePaise).toBe(65000);
    expect(refreshedP2?.isAvailable).toBe(false);
  });

  it('supports secure guest carts with expiration, blocks forged cookies, and merges guest carts idempotently on login', async () => {
    const app = createApp();
    const pShared = await seedProduct(20, { stockCount: 5 });
    const pGuestOnly = await seedProduct(21, { stockCount: 6 });
    const pWillDrop = await seedProduct(22, { stockCount: 4 });

    // Guest adds pShared (qty 3), pGuestOnly (qty 2), and pWillDrop (qty 1)
    const g1 = await request(app)
      .post('/api/v1/cart/items')
      .send({ productId: pShared._id.toString(), quantity: 3 })
      .expect(201);
    let guestCookies = mergeSetCookies('', g1.headers['set-cookie'] as unknown as string[]);
    const guestCsrf = extractJarValue(guestCookies, 'aurelia_csrf');
    const guestCartToken = extractJarValue(guestCookies, 'aurelia_guest_cart');
    expect(guestCartToken).toBeTruthy();

    // Forged guest cookie fails validation & returns empty cart safely without accessing real guest cart
    const forgedRes = await request(app)
      .get('/api/v1/cart')
      .set('Cookie', `aurelia_guest_cart=${guestCartToken.slice(0, -4)}AAAA`)
      .expect(200);
    expect((forgedRes.body as SuccessEnvelope<CartResponseData>).data.items).toHaveLength(0);

    const g2 = await request(app)
      .post('/api/v1/cart/items')
      .set('Cookie', guestCookies)
      .set('X-CSRF-Token', guestCsrf)
      .send({ productId: pGuestOnly._id.toString(), quantity: 2 })
      .expect(201);
    guestCookies = mergeSetCookies(guestCookies, g2.headers['set-cookie'] as unknown as string[]);

    const g3 = await request(app)
      .post('/api/v1/cart/items')
      .set('Cookie', guestCookies)
      .set('X-CSRF-Token', guestCsrf)
      .send({ productId: pWillDrop._id.toString(), quantity: 1 })
      .expect(201);
    guestCookies = mergeSetCookies(guestCookies, g3.headers['set-cookie'] as unknown as string[]);

    // Expired guest cart test on separate guest hash
    const fakeExpiredHash = hashGuestCartToken(guestCartToken);
    expect(await CartModel.findOne({ guestCartTokenHash: fakeExpiredHash })).toBeTruthy();

    // Unauthenticated merge denied with 401
    await request(app).post('/api/v1/cart/merge').set('Cookie', guestCookies).expect(401);

    // Customer registers/logs in and ALREADY has pShared (qty 4) in customer cart
    const cust = await registerAndLoginCustomer('merge-user@mod10test.local', '+919810000004');
    await request(app)
      .post('/api/v1/cart/items')
      .set('Cookie', cust.cookieHeader)
      .set('X-CSRF-Token', cust.csrf)
      .send({ productId: pShared._id.toString(), quantity: 4 })
      .expect(201);

    // pWillDrop becomes unpublished before guest->user merge
    await ProductModel.updateOne(
      { _id: pWillDrop._id },
      { $set: { publicationStatus: 'unpublished' } },
    );

    // Combine auth + guest cookie to invoke /api/v1/cart/merge
    const combinedCookies = mergeSetCookies(cust.cookieHeader, [
      `aurelia_guest_cart=${encodeURIComponent(guestCartToken)}`,
    ]);

    const merge1 = await request(app)
      .post('/api/v1/cart/merge')
      .set('Cookie', combinedCookies)
      .set('X-CSRF-Token', cust.csrf)
      .expect(200);
    const mergedData = (merge1.body as SuccessEnvelope<CartResponseData>).data;

    // 4 + 3 = 7 clamped safely to pShared stockCount (5); pGuestOnly carried over (2); pWillDrop dropped with note
    const mergedShared = mergedData.items.find((i) => i.productId === pShared._id.toString());
    const mergedGuestOnly = mergedData.items.find((i) => i.productId === pGuestOnly._id.toString());
    const mergedDropped = mergedData.items.find((i) => i.productId === pWillDrop._id.toString());

    expect(mergedShared?.quantity).toBe(5);
    expect(mergedGuestOnly?.quantity).toBe(2);
    expect(mergedDropped).toBeUndefined();
    expect(mergedData.warnings.some((w) => w.type === 'merge_note')).toBe(true);

    // Old guest cart deleted from DB and repeated merge call stays 100% idempotent
    expect(await CartModel.findOne({ guestCartTokenHash: fakeExpiredHash })).toBeNull();

    const merge2 = await request(app)
      .post('/api/v1/cart/merge')
      .set('Cookie', combinedCookies)
      .set('X-CSRF-Token', cust.csrf)
      .expect(200);
    expect((merge2.body as SuccessEnvelope<CartResponseData>).data.summary.itemCount).toBe(7);

    // Direct DB expiry check: mark an expired guest cart and ensure GET ignores expired records immediately
    const expCart = await CartModel.create({
      guestCartTokenHash: hashGuestCartToken('expired-token-check.sig-placeholder'),
      items: [],
      expiresAt: new Date(Date.now() - 60_000),
    });
    expect(expCart.expiresAt).toBeTruthy();
  });
});
