import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../app';
import { BrandModel } from '../../../modules/brands/models/brand.model';
import { CategoryModel } from '../../../modules/categories/models/category.model';
import { ProductModel } from '../../../modules/products/models/product.model';
import { AuthAuditLogModel } from '../../../modules/users/models/auth-audit-log.model';
import { RefreshSessionModel } from '../../../modules/users/models/refresh-session.model';
import { UserModel } from '../../../modules/users/models/user.model';
import type { AccountSummaryDto, PublicUserDto } from '../../../modules/users/types/user.types';
import { emailService } from '../../../modules/auth/services/email.service';
import { databaseService } from '../../../services/database.service';
import { RecentlyViewedItemModel } from '../../recently-viewed/models/recently-viewed-item.model';
import { WishlistItemModel } from '../models/wishlist-item.model';

const PASS = 'Mod09!StrongPass2026';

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
    .map((c) => {
      const semi = c.indexOf(';');
      return semi === -1 ? c : c.slice(0, semi);
    })
    .join('; ');
}

describe('Module 09 Wishlist, Recently Viewed & Product Comparison Suite', () => {
  let categoryElectronicsId = '';
  let categoryFashionId = '';
  let brandId = '';
  const createdProductIds: string[] = [];

  beforeAll(async () => {
    await databaseService.connect();

    const [catElec, catFashion, brand] = await Promise.all([
      CategoryModel.create({
        name: 'Mod09 Electronics',
        slug: 'mod09-electronics',
        description: 'Electronics category for Module 09 tests',
        status: 'active',
        image: { url: '/images/categories/electronics.svg', alt: 'Mod09 Electronics' },
      }),
      CategoryModel.create({
        name: 'Mod09 Fashion',
        slug: 'mod09-fashion',
        description: 'Fashion category for Module 09 tests',
        status: 'active',
        image: { url: '/images/categories/fashion.svg', alt: 'Mod09 Fashion' },
      }),
      BrandModel.create({
        name: 'Mod09 Brand',
        slug: 'mod09-brand',
        status: 'active',
      }),
    ]);

    categoryElectronicsId = catElec._id.toString();
    categoryFashionId = catFashion._id.toString();
    brandId = brand._id.toString();
  });

  beforeEach(async () => {
    emailService.clearDevOutbox();
    await Promise.all([
      WishlistItemModel.deleteMany({}),
      RecentlyViewedItemModel.deleteMany({}),
      ProductModel.deleteMany({ slug: /^mod09-/ }),
      UserModel.deleteMany({ email: /@mod09test\.local$/i }),
      RefreshSessionModel.deleteMany({}),
      AuthAuditLogModel.deleteMany({}),
    ]);
    createdProductIds.length = 0;
  });

  afterAll(async () => {
    await Promise.all([
      WishlistItemModel.deleteMany({}),
      RecentlyViewedItemModel.deleteMany({}),
      ProductModel.deleteMany({ slug: /^mod09-/ }),
      CategoryModel.deleteMany({ slug: /^mod09-/ }),
      BrandModel.deleteMany({ slug: /^mod09-/ }),
      UserModel.deleteMany({ email: /@mod09test\.local$/i }),
      RefreshSessionModel.deleteMany({}),
      AuthAuditLogModel.deleteMany({}),
    ]);
    await databaseService.disconnect();
  });

  async function seedProduct(index: number, overrides: Record<string, unknown> = {}) {
    const doc = await ProductModel.create({
      name: `Mod09 Test Product ${index}`,
      slug: `mod09-test-product-${index}`,
      sku: `MOD09-SKU-${index}-${Date.now()}`,
      shortDescription: `Short description for Mod09 product ${index}`,
      fullDescription: `Full detailed description for Mod09 product ${index}`,
      brand: brandId,
      category: categoryElectronicsId,
      status: 'active',
      publicationStatus: 'published',
      availability: 'in_stock',
      stockCount: 15,
      pricing: {
        sellingPrice: 1000 + index * 100,
        originalPrice: 1500 + index * 100,
        discountPercentage: 20,
        taxPercentage: 18,
        taxInclusive: true,
        currency: 'INR',
        costPrice: 700,
        minimumSellingPrice: 900,
      },
      mainImage: {
        url: '/images/products/headphones.svg',
        alt: `Mod09 Product ${index}`,
      },
      specifications: [
        { key: 'battery', label: 'Battery Life', value: `${20 + index} Hours`, group: 'Power' },
      ],
      ...overrides,
    });
    const id = doc._id.toString();
    createdProductIds.push(id);
    return doc;
  }

  async function registerAndLoginCustomer(email: string, mobile: string) {
    const app = createApp();
    const reg = await request(app).post('/api/v1/auth/register').send({
      firstName: 'Aarav',
      lastName: 'Verma',
      email,
      mobileNumber: mobile,
      password: PASS,
      confirmPassword: PASS,
      acceptedTerms: true,
    });
    expect(reg.status).toBe(201);

    const token = emailService.getDevOutbox().find((m) => m.to === email)?.rawToken ?? '';
    expect((await request(app).post('/api/v1/auth/verify-email').send({ token })).status).toBe(200);

    const loginRes = await request(app).post('/api/v1/auth/login').send({
      identifier: email,
      password: PASS,
    });
    expect(loginRes.status).toBe(200);

    const setCookies = loginRes.headers['set-cookie'] as unknown as string[];
    const cookieHeader = buildCookieHeader(setCookies);
    const csrf = extractCookieValue(setCookies, 'aurelia_csrf');
    const body = loginRes.body as SuccessEnvelope<{ user: PublicUserDto }>;

    return { app, user: body.data.user, cookieHeader, csrf };
  }

  it('handles complete wishlist CRUD, idempotency, pagination, CSRF, unavailability, cross-user isolation & account summary count', async () => {
    const app = createApp();

    // Unauthenticated guard
    expect((await request(app).get('/api/v1/users/me/wishlist')).status).toBe(401);
    expect(
      (await request(app).post('/api/v1/users/me/wishlist').send({ productId: 'abc' })).status,
    ).toBe(401);

    const custA = await registerAndLoginCustomer('wish-a@mod09test.local', '+919700000001');
    const custB = await registerAndLoginCustomer('wish-b@mod09test.local', '+919700000002');

    const p1 = await seedProduct(1);
    const p2 = await seedProduct(2);
    const p3 = await seedProduct(3);
    const pDraft = await seedProduct(4, { publicationStatus: 'unpublished', status: 'draft' });

    // Missing CSRF rejected on state change
    const noCsrf = await request(app)
      .post('/api/v1/users/me/wishlist')
      .set('Cookie', custA.cookieHeader)
      .send({ productId: p1._id.toString() });
    expect(noCsrf.status).toBe(403);

    // Invalid or unpublished product rejected
    const badId = await request(app)
      .post('/api/v1/users/me/wishlist')
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf)
      .send({ productId: 'not-an-object-id' });
    expect(badId.status).toBe(400);

    const draftAdd = await request(app)
      .post('/api/v1/users/me/wishlist')
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf)
      .send({ productId: pDraft._id.toString() });
    expect(draftAdd.status).toBe(404);

    // Add p1 -> 201
    const add1 = await request(app)
      .post('/api/v1/users/me/wishlist')
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf)
      .send({ productId: p1._id.toString() });
    expect(add1.status).toBe(201);
    expect((add1.body as SuccessEnvelope<{ totalCount: number }>).data.totalCount).toBe(1);

    // Duplicate add -> idempotent 200 without duplicating row
    const addDup = await request(app)
      .post('/api/v1/users/me/wishlist')
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf)
      .send({ productId: p1._id.toString() });
    expect(addDup.status).toBe(200);
    expect(
      (addDup.body as SuccessEnvelope<{ added: boolean; totalCount: number }>).data.added,
    ).toBe(false);
    expect((addDup.body as SuccessEnvelope<{ totalCount: number }>).data.totalCount).toBe(1);

    // Add p2 and p3
    await request(app)
      .post('/api/v1/users/me/wishlist')
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf)
      .send({ productId: p2._id.toString() });
    await request(app)
      .post('/api/v1/users/me/wishlist')
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf)
      .send({ productId: p3._id.toString() });

    // Paginated GET
    const page1 = await request(app)
      .get('/api/v1/users/me/wishlist?page=1&limit=2')
      .set('Cookie', custA.cookieHeader);
    expect(page1.status).toBe(200);
    const pageData = (
      page1.body as SuccessEnvelope<{
        items: unknown[];
        totalCount: number;
        pagination: { totalPages: number };
      }>
    ).data;
    expect(pageData.items).toHaveLength(2);
    expect(pageData.totalCount).toBe(3);
    expect(pageData.pagination.totalPages).toBe(2);

    // Account overview reflects real wishlist count
    const summaryRes = await request(app).get('/api/v1/users/me').set('Cookie', custA.cookieHeader);
    expect(summaryRes.status).toBe(200);
    const summary = (summaryRes.body as SuccessEnvelope<{ accountSummary: AccountSummaryDto }>).data
      .accountSummary;
    expect(summary.wishlistItems).toBe(3);
    expect(summary.modulesEnabled.wishlist).toBe(true);

    // Cross-user isolation: CustB cannot see or delete CustA's wishlist items
    const custBWish = await request(app)
      .get('/api/v1/users/me/wishlist')
      .set('Cookie', custB.cookieHeader);
    expect((custBWish.body as SuccessEnvelope<{ totalCount: number }>).data.totalCount).toBe(0);

    const custBDel = await request(app)
      .delete(`/api/v1/users/me/wishlist/${p1._id.toString()}`)
      .set('Cookie', custB.cookieHeader)
      .set('X-CSRF-Token', custB.csrf);
    expect(custBDel.status).toBe(200);
    expect((custBDel.body as SuccessEnvelope<{ removed: boolean }>).data.removed).toBe(false);

    // CustA wishlist count remains unchanged (3)
    const custAAfterB = await request(app)
      .get('/api/v1/users/me/wishlist')
      .set('Cookie', custA.cookieHeader);
    expect((custAAfterB.body as SuccessEnvelope<{ totalCount: number }>).data.totalCount).toBe(3);

    // Unpublish p2 and confirm GET reports isAvailable: false cleanly
    await ProductModel.updateOne({ _id: p2._id }, { $set: { publicationStatus: 'unpublished' } });
    const afterUnpub = await request(app)
      .get('/api/v1/users/me/wishlist?page=1&limit=10')
      .set('Cookie', custA.cookieHeader);
    const entries = (
      afterUnpub.body as SuccessEnvelope<{
        items: { productId: string; isAvailable: boolean; unavailableReason: string | null }[];
      }>
    ).data.items;
    const p2Entry = entries.find((e) => e.productId === p2._id.toString());
    expect(p2Entry?.isAvailable).toBe(false);
    expect(p2Entry?.unavailableReason).toBeTruthy();

    // Remove p1 then clear remainder
    const del1 = await request(app)
      .delete(`/api/v1/users/me/wishlist/${p1._id.toString()}`)
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf);
    expect(del1.status).toBe(200);
    expect((del1.body as SuccessEnvelope<{ totalCount: number }>).data.totalCount).toBe(2);

    const clearRes = await request(app)
      .delete('/api/v1/users/me/wishlist')
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf);
    expect(clearRes.status).toBe(200);
    expect((clearRes.body as SuccessEnvelope<{ clearedCount: number }>).data.clearedCount).toBe(2);
  });

  it('tracks recently viewed history, deduplicates & reorders, enforces 30-item cap, merges guest history, and isolates per user', async () => {
    const app = createApp();
    expect((await request(app).get('/api/v1/users/me/recently-viewed')).status).toBe(401);

    const custA = await registerAndLoginCustomer('rv-a@mod09test.local', '+919700000003');
    const custB = await registerAndLoginCustomer('rv-b@mod09test.local', '+919700000004');

    // Seed 32 products so we can test the 30-item ceiling
    const products = [];
    for (let i = 1; i <= 32; i++) {
      products.push(await seedProduct(100 + i));
    }

    const firstProd = products[0]!;
    const secondProd = products[1]!;
    const thirtyFirstProd = products[30]!;
    const thirtySecondProd = products[31]!;

    // Track first 3 products and verify deduplication + descending reorder
    for (const p of [firstProd, secondProd, firstProd]) {
      const trackRes = await request(app)
        .post('/api/v1/users/me/recently-viewed')
        .set('Cookie', custA.cookieHeader)
        .set('X-CSRF-Token', custA.csrf)
        .send({ productId: p._id.toString() });
      expect(trackRes.status).toBe(201);
    }

    const list1 = await request(app)
      .get('/api/v1/users/me/recently-viewed?limit=10')
      .set('Cookie', custA.cookieHeader);
    expect(list1.status).toBe(200);
    const items1 = (list1.body as SuccessEnvelope<{ items: { productId: string }[] }>).data.items;
    expect(items1).toHaveLength(2);
    expect(items1[0]?.productId).toBe(firstProd._id.toString());

    // Merge remaining 30 products via guest merge endpoint + 1 invalid/missing ID
    const ghostId = new mongoose.Types.ObjectId().toString();
    const mergePayload = [
      ...products.slice(2).map((p, idx) => ({
        productId: p._id.toString(),
        viewedAt: new Date(Date.now() + idx * 1000).toISOString(),
      })),
      { productId: ghostId, viewedAt: new Date().toISOString() },
    ];

    const mergeRes = await request(app)
      .post('/api/v1/users/me/recently-viewed/merge')
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf)
      .send({ items: mergePayload });
    expect(mergeRes.status).toBe(200);

    // Must never exceed 30 entries in MongoDB
    const persistedCount = await RecentlyViewedItemModel.countDocuments({ user: custA.user.id });
    expect(persistedCount).toBe(30);

    // excludeProductId filter excludes top item
    const topItemId = thirtySecondProd._id.toString();
    const exclRes = await request(app)
      .get(`/api/v1/users/me/recently-viewed?limit=5&excludeProductId=${topItemId}`)
      .set('Cookie', custA.cookieHeader);
    const exclIds = (
      exclRes.body as SuccessEnvelope<{ items: { productId: string }[] }>
    ).data.items.map((x) => x.productId);
    expect(exclIds).not.toContain(topItemId);
    expect(exclIds).toHaveLength(5);

    // Cross-user isolation
    const custBRv = await request(app)
      .get('/api/v1/users/me/recently-viewed')
      .set('Cookie', custB.cookieHeader);
    expect((custBRv.body as SuccessEnvelope<{ totalCount: number }>).data.totalCount).toBe(0);

    // Delete one + clear all
    await request(app)
      .delete(`/api/v1/users/me/recently-viewed/${thirtyFirstProd._id.toString()}`)
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf)
      .expect(200);

    expect(await RecentlyViewedItemModel.countDocuments({ user: custA.user.id })).toBe(29);

    const clearRes = await request(app)
      .delete('/api/v1/users/me/recently-viewed')
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf);
    expect(clearRes.status).toBe(200);
    expect(await RecentlyViewedItemModel.countDocuments({ user: custA.user.id })).toBe(0);
  });

  it('compares products dynamically, detects spec differences, and enforces duplicates, max 4 limit, category compatibility, and published status', async () => {
    const app = createApp();

    const p1 = await seedProduct(201, {
      specifications: [
        { key: 'driver', label: 'Driver Size', value: '40mm', group: 'Audio' },
        { key: 'anc', label: 'Noise Cancellation', value: 'Active ANC', group: 'Audio' },
      ],
    });
    const p2 = await seedProduct(202, {
      specifications: [{ key: 'driver', label: 'Driver Size', value: '45mm', group: 'Audio' }],
    });
    const p3 = await seedProduct(203);
    const p4 = await seedProduct(204);
    const p5 = await seedProduct(205);
    const pFashion = await seedProduct(206, { category: categoryFashionId });
    const pUnpub = await seedProduct(207, { publicationStatus: 'unpublished', status: 'draft' });

    // Valid 2-product comparison -> builds union spec rows with null missing + hasDifference
    const validRes = await request(app)
      .post('/api/v1/products/compare')
      .send({ productIds: [p1._id.toString(), p2._id.toString()] });
    expect(validRes.status).toBe(200);
    const cmpData = (
      validRes.body as SuccessEnvelope<{
        products: Record<string, unknown>[];
        maxProducts: number;
        category: { id: string; name: string } | null;
        specificationRows: {
          key: string;
          valuesByProductId: Record<string, string | null>;
          hasDifference: boolean;
        }[];
      }>
    ).data;

    expect(cmpData.products).toHaveLength(2);
    expect(cmpData.maxProducts).toBe(4);
    expect(cmpData.category?.id).toBe(categoryElectronicsId);

    // Ensure sensitive internal pricing metadata is stripped
    const firstCmpProd = cmpData.products[0]!;
    const rawPricing = firstCmpProd['pricing'] as Record<string, unknown>;
    expect(rawPricing['costPrice']).toBeUndefined();
    expect(rawPricing['minimumSellingPrice']).toBeUndefined();
    expect(firstCmpProd['internalMetadata']).toBeUndefined();

    const driverRow = cmpData.specificationRows.find((r) => r.key === 'driver');
    const ancRow = cmpData.specificationRows.find((r) => r.key === 'anc');
    expect(driverRow?.hasDifference).toBe(true);
    expect(ancRow?.valuesByProductId[p1._id.toString()]).toBe('Active ANC');
    expect(ancRow?.valuesByProductId[p2._id.toString()]).toBeNull();
    expect(ancRow?.hasDifference).toBe(true);

    // Duplicate IDs rejected
    const dupRes = await request(app)
      .post('/api/v1/products/compare')
      .send({ productIds: [p1._id.toString(), p1._id.toString()] });
    expect(dupRes.status).toBe(400);

    // Max 4 enforcement (5 -> 400)
    const tooManyRes = await request(app)
      .post('/api/v1/products/compare')
      .send({
        productIds: [
          p1._id.toString(),
          p2._id.toString(),
          p3._id.toString(),
          p4._id.toString(),
          p5._id.toString(),
        ],
      });
    expect(tooManyRes.status).toBe(400);

    // Incompatible category rejection
    const crossCatRes = await request(app)
      .post('/api/v1/products/compare')
      .send({ productIds: [p1._id.toString(), pFashion._id.toString()] });
    expect(crossCatRes.status).toBe(400);
    expect((crossCatRes.body as { message: string }).message).toMatch(/different categories/i);

    // Unpublished product exclusion -> 404
    const unpubRes = await request(app)
      .post('/api/v1/products/compare')
      .send({ productIds: [p1._id.toString(), pUnpub._id.toString()] });
    expect(unpubRes.status).toBe(404);
  });
});
