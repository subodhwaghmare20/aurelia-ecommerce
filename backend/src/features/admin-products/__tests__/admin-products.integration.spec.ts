import fs from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../app';
import type { UserRole } from '../../../authorization/constants/roles';
import { emailService } from '../../../modules/auth/services/email.service';
import { BrandModel } from '../../../modules/brands/models/brand.model';
import { CategoryModel } from '../../../modules/categories/models/category.model';
import { ProductModel } from '../../../modules/products/models/product.model';
import type { PublicProductDto } from '../../../modules/products/types/product.types';
import { AuthAuditLogModel } from '../../../modules/users/models/auth-audit-log.model';
import { UserModel } from '../../../modules/users/models/user.model';
import type { PublicUserDto } from '../../../modules/users/types/user.types';
import { databaseService } from '../../../services/database.service';
import { localStorageProvider } from '../../../storage/local-storage.provider';
import { OrderModel } from '../../orders/models/order.model';
import { PaymentModel } from '../../payments/models/payment.model';
import type {
  AdminProductDetailDto,
  AdminProductListResult,
  DeleteProductOutcomeDto,
} from '../types/admin-product.types';

interface SuccessEnvelope<T> {
  success: boolean;
  message: string;
  data: T;
}

const TEST_PASSWORD = 'AdminProd!9876';

// Minimal valid 1x1 PNG header + bytes (>12 bytes) and JPEG header (>12 bytes)
const VALID_PNG_BUFFER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);
const VALID_JPG_BUFFER = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01, 0x00, 0x48,
]);
const FAKE_EXE_BUFFER = Buffer.from('MZfake-executable- disguised-as-jpg', 'utf8');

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

describe('Module 16 Admin Product Management Integration Suite', () => {
  let categoryId = '';
  let brandId = '';
  const createdStorageKeys: string[] = [];

  beforeAll(async () => {
    await databaseService.connect();
    await Promise.all([ProductModel.syncIndexes(), UserModel.syncIndexes()]);

    await Promise.all([
      CategoryModel.deleteMany({ slug: 'mod16-gear' }),
      BrandModel.deleteMany({ slug: 'mod16-labs' }),
    ]);

    const cat = await CategoryModel.create({
      name: 'Mod16 Gear',
      slug: 'mod16-gear',
      description: 'Module 16 test category',
      status: 'active',
      image: { url: '/images/categories/electronics.svg', alt: 'Mod16 Gear' },
    });
    const br = await BrandModel.create({
      name: 'Mod16Labs',
      slug: 'mod16-labs',
      status: 'active',
    });
    categoryId = cat._id.toString();
    brandId = br._id.toString();
  });

  beforeEach(async () => {
    emailService.clearDevOutbox();
    await Promise.all([
      AuthAuditLogModel.deleteMany({}),
      OrderModel.deleteMany({}),
      PaymentModel.deleteMany({}),
      ProductModel.deleteMany({ sku: { $regex: '^M16-' } }),
      UserModel.deleteMany({ email: { $regex: '@mod16test\\.local$' } }),
    ]);
  });

  afterAll(async () => {
    await Promise.all(createdStorageKeys.map((k) => localStorageProvider.deleteObject(k)));
    await Promise.all([
      AuthAuditLogModel.deleteMany({}),
      OrderModel.deleteMany({}),
      PaymentModel.deleteMany({}),
      ProductModel.deleteMany({ sku: { $regex: '^M16-' } }),
      UserModel.deleteMany({ email: { $regex: '@mod16test\\.local$' } }),
      CategoryModel.deleteMany({ slug: 'mod16-gear' }),
      BrandModel.deleteMany({ slug: 'mod16-labs' }),
    ]);
    await databaseService.disconnect();
  });

  async function createActor(email: string, mobile: string, roles: readonly UserRole[]) {
    const app = createApp();
    await request(app)
      .post('/api/v1/auth/register')
      .send({
        firstName: 'Test',
        lastName: 'Actor',
        email,
        mobileNumber: mobile,
        password: TEST_PASSWORD,
        confirmPassword: TEST_PASSWORD,
        acceptedTerms: true,
      })
      .expect(201);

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

  function validProductBody(overrides: Record<string, unknown> = {}) {
    return {
      name: 'Mod16 Studio DAC',
      slug: 'mod16-studio-dac',
      sku: 'M16-DAC-001',
      shortDescription: 'Balanced desktop USB DAC with low-jitter clock.',
      fullDescription: 'Engineered for transparent studio monitoring across wired headphones.',
      productType: 'physical',
      categoryId,
      brandId,
      pricing: {
        originalPrice: 5000,
        sellingPrice: 4000,
        discountType: 'percentage',
        discountValue: 20,
        discountPercentage: 99, // Forged field - backend must recalculate as 20%!
        costPrice: 2200,
        minimumSellingPrice: 3000,
        taxPercentage: 18,
        taxInclusive: true,
        currency: 'INR',
      },
      stockCount: 15,
      specifications: [{ group: 'Audio', label: 'DAC Chip', value: 'ES9038Q2M' }],
      variants: [
        {
          variantName: 'Space Gray',
          variantSku: 'M16-DAC-001-GRY',
          attributes: { color: 'Space Gray' },
          priceOverride: 4200,
          stockQuantity: 10,
          isActive: true,
        },
      ],
      status: 'draft',
      publicationStatus: 'unpublished',
      isBestSeller: true, // Forged flag - backend must force false!
      ...overrides,
    };
  }

  it('enforces RBAC permissions and cost-price privacy across roles and public endpoints', async () => {
    const admin = await createActor('adm1@mod16test.local', '+919500000001', ['admin']);
    const customer = await createActor('cust1@mod16test.local', '+919500000002', ['customer']);
    const invMgr = await createActor('inv1@mod16test.local', '+919500000003', [
      'inventory_manager',
    ]);
    const app = admin.app;

    // Unauthenticated blocked
    expect((await request(app).get('/api/v1/admin/products')).status).toBe(401);

    // Admin creates product with costPrice and image, then publishes
    const createRes = await request(app)
      .post('/api/v1/admin/products')
      .set('Cookie', admin.cookieHeader)
      .set('X-CSRF-Token', admin.csrf)
      .send(
        validProductBody({
          mainImage: { url: '/images/products/headphones.svg', alt: 'DAC Hero' },
          status: 'active',
          publicationStatus: 'published',
        }),
      )
      .expect(201);
    const created = (createRes.body as SuccessEnvelope<{ product: AdminProductDetailDto }>).data
      .product;
    expect(created.pricing.discountPercentage).toBe(20);
    expect(created.pricing.costPrice).toBe(2200);
    expect(created.isBestSeller).toBe(false);

    // Customer blocked on all admin product APIs
    expect(
      (await request(app).get('/api/v1/admin/products').set('Cookie', customer.cookieHeader))
        .status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .post('/api/v1/admin/products')
          .set('Cookie', customer.cookieHeader)
          .set('X-CSRF-Token', customer.csrf)
          .send(validProductBody())
      ).status,
    ).toBe(403);

    // Inventory manager has products:read ONLY -> can inspect list/detail, CANNOT see costPrice, CANNOT write/publish/delete
    const invListRes = await request(app)
      .get('/api/v1/admin/products')
      .set('Cookie', invMgr.cookieHeader)
      .expect(200);
    const invList = (invListRes.body as SuccessEnvelope<AdminProductListResult>).data;
    expect(invList.canViewCostPrice).toBe(false);
    expect(invList.products[0]?.pricing.costPrice).toBeUndefined();

    expect(
      (
        await request(app)
          .patch(`/api/v1/admin/products/${created.id}`)
          .set('Cookie', invMgr.cookieHeader)
          .set('X-CSRF-Token', invMgr.csrf)
          .send(validProductBody())
      ).status,
    ).toBe(403);

    // Public catalog endpoint exposes published product cleanly and NEVER exposes costPrice
    const pubSlugRes = await request(app).get(`/api/v1/products/slug/${created.slug}`).expect(200);
    const pubProd = (pubSlugRes.body as SuccessEnvelope<{ product: PublicProductDto }>).data
      .product;
    expect(pubProd.sku).toBe('M16-DAC-001');
    expect('costPrice' in pubProd.pricing).toBe(false);
    expect('minimumSellingPrice' in pubProd.pricing).toBe(false);
  });

  it('validates duplicates, variants, pricing, lifecycle transitions, storefront visibility, and duplication idempotency', async () => {
    const admin = await createActor('adm2@mod16test.local', '+919500000010', ['admin']);
    const app = admin.app;

    // Invalid pricing (selling > MRP) rejected
    expect(
      (
        await request(app)
          .post('/api/v1/admin/products')
          .set('Cookie', admin.cookieHeader)
          .set('X-CSRF-Token', admin.csrf)
          .send(
            validProductBody({
              pricing: { originalPrice: 1000, sellingPrice: 1500 },
            }),
          )
      ).status,
    ).toBe(400);

    // Duplicate variant SKU within same payload rejected
    expect(
      (
        await request(app)
          .post('/api/v1/admin/products')
          .set('Cookie', admin.cookieHeader)
          .set('X-CSRF-Token', admin.csrf)
          .send(
            validProductBody({
              variants: [
                { variantSku: 'M16-DUP-V', attributes: { color: 'Red' }, stockQuantity: 1 },
                { variantSku: 'M16-DUP-V', attributes: { color: 'Blue' }, stockQuantity: 1 },
              ],
            }),
          )
      ).status,
    ).toBe(400);

    // Create draft product
    const draftRes = await request(app)
      .post('/api/v1/admin/products')
      .set('Cookie', admin.cookieHeader)
      .set('X-CSRF-Token', admin.csrf)
      .send(validProductBody({ sku: 'M16-LIFE-01', slug: 'm16-life-01' }))
      .expect(201);
    const prod = (draftRes.body as SuccessEnvelope<{ product: AdminProductDetailDto }>).data
      .product;

    // Duplicate SKU & slug rejected cleanly with 409
    expect(
      (
        await request(app)
          .post('/api/v1/admin/products')
          .set('Cookie', admin.cookieHeader)
          .set('X-CSRF-Token', admin.csrf)
          .send(validProductBody({ sku: 'M16-LIFE-01', slug: 'different-slug' }))
      ).status,
    ).toBe(409);
    expect(
      (
        await request(app)
          .post('/api/v1/admin/products')
          .set('Cookie', admin.cookieHeader)
          .set('X-CSRF-Token', admin.csrf)
          .send(validProductBody({ sku: 'M16-OTHER', slug: 'm16-life-01' }))
      ).status,
    ).toBe(409);

    // Draft product MUST NOT appear publicly on storefront
    expect((await request(app).get('/api/v1/products/slug/m16-life-01')).status).toBe(404);

    // Cannot publish without uploading at least one non-placeholder image
    expect(
      (
        await request(app)
          .patch(`/api/v1/admin/products/${prod.id}/status`)
          .set('Cookie', admin.cookieHeader)
          .set('X-CSRF-Token', admin.csrf)
          .send({ action: 'publish' })
      ).status,
    ).toBe(400);

    // Upload valid PNG & publish -> visible publicly -> unpublish -> hidden publicly
    const upRes = await request(app)
      .post(`/api/v1/admin/products/${prod.id}/images`)
      .set('Cookie', admin.cookieHeader)
      .set('X-CSRF-Token', admin.csrf)
      .attach('images', VALID_PNG_BUFFER, { filename: 'dac.png', contentType: 'image/png' })
      .expect(200);
    const uploadedProd = (upRes.body as SuccessEnvelope<{ product: AdminProductDetailDto }>).data
      .product;
    if (uploadedProd.mainImage.storageKey) {
      createdStorageKeys.push(uploadedProd.mainImage.storageKey);
    }

    await request(app)
      .patch(`/api/v1/admin/products/${prod.id}/status`)
      .set('Cookie', admin.cookieHeader)
      .set('X-CSRF-Token', admin.csrf)
      .send({ action: 'publish' })
      .expect(200);

    await request(app).get('/api/v1/products/slug/m16-life-01').expect(200);

    await request(app)
      .patch(`/api/v1/admin/products/${prod.id}/status`)
      .set('Cookie', admin.cookieHeader)
      .set('X-CSRF-Token', admin.csrf)
      .send({ action: 'unpublish' })
      .expect(200);

    expect((await request(app).get('/api/v1/products/slug/m16-life-01')).status).toBe(404);

    // Duplication resets stock & ratings, saves as draft, and respects idempotency key
    const idem = `idem-dup-${Date.now()}`;
    const dup1 = await request(app)
      .post(`/api/v1/admin/products/${prod.id}/duplicate`)
      .set('Cookie', admin.cookieHeader)
      .set('X-CSRF-Token', admin.csrf)
      .set('X-Idempotency-Key', idem)
      .send({ copyImages: true })
      .expect(201);
    const dup2 = await request(app)
      .post(`/api/v1/admin/products/${prod.id}/duplicate`)
      .set('Cookie', admin.cookieHeader)
      .set('X-CSRF-Token', admin.csrf)
      .set('X-Idempotency-Key', idem)
      .send({ copyImages: true })
      .expect(201);

    const d1 = (dup1.body as SuccessEnvelope<{ product: AdminProductDetailDto }>).data.product;
    const d2 = (dup2.body as SuccessEnvelope<{ product: AdminProductDetailDto }>).data.product;
    expect(d1.id).toBe(d2.id);
    expect(d1.status).toBe('draft');
    expect(d1.publicationStatus).toBe('unpublished');
    expect(d1.stockCount).toBe(0);
    expect(d1.sku).toContain('COPY');
  });

  it('handles multi-image upload, invalid signature rejection, primary/reorder/delete cleanup, and order-preserving archive vs delete', async () => {
    const admin = await createActor('adm3@mod16test.local', '+919500000020', ['admin']);
    const buyer = await createActor('cust2@mod16test.local', '+919500000021', ['customer']);
    const app = admin.app;

    const resA = await request(app)
      .post('/api/v1/admin/products')
      .set('Cookie', admin.cookieHeader)
      .set('X-CSRF-Token', admin.csrf)
      .send(validProductBody({ sku: 'M16-IMG-01', slug: 'm16-img-01', variants: [] }))
      .expect(201);
    const prodA = (resA.body as SuccessEnvelope<{ product: AdminProductDetailDto }>).data.product;

    // Disguised executable rejected cleanly
    expect(
      (
        await request(app)
          .post(`/api/v1/admin/products/${prodA.id}/images`)
          .set('Cookie', admin.cookieHeader)
          .set('X-CSRF-Token', admin.csrf)
          .attach('images', FAKE_EXE_BUFFER, { filename: 'evil.jpg', contentType: 'image/jpeg' })
      ).status,
    ).toBe(400);

    // Multi-upload 2 real images (PNG + JPG)
    const upRes = await request(app)
      .post(`/api/v1/admin/products/${prodA.id}/images`)
      .set('Cookie', admin.cookieHeader)
      .set('X-CSRF-Token', admin.csrf)
      .attach('images', VALID_PNG_BUFFER, { filename: 'one.png', contentType: 'image/png' })
      .attach('images', VALID_JPG_BUFFER, { filename: 'two.jpg', contentType: 'image/jpeg' })
      .expect(200);
    const withImgs = (upRes.body as SuccessEnvelope<{ product: AdminProductDetailDto }>).data
      .product;
    expect(withImgs.galleryImages.length).toBe(1);
    const firstKey = withImgs.mainImage.storageKey!;
    const secondId = withImgs.galleryImages[0]!.id!;
    const secondKey = withImgs.galleryImages[0]!.storageKey!;
    createdStorageKeys.push(firstKey, secondKey);

    // Promote second image to primary
    const primRes = await request(app)
      .patch(`/api/v1/admin/products/${prodA.id}/images/${encodeURIComponent(secondId)}/primary`)
      .set('Cookie', admin.cookieHeader)
      .set('X-CSRF-Token', admin.csrf)
      .send({})
      .expect(200);
    expect(
      (primRes.body as SuccessEnvelope<{ product: AdminProductDetailDto }>).data.product.mainImage
        .id,
    ).toBe(secondId);

    // Delete non-referenced gallery image cleans file from disk
    await request(app)
      .delete(
        `/api/v1/admin/products/${prodA.id}/images/${encodeURIComponent(withImgs.mainImage.id!)}`,
      )
      .set('Cookie', admin.cookieHeader)
      .set('X-CSRF-Token', admin.csrf)
      .expect(200);

    const diskPathDeleted = path.resolve(localStorageProvider.getBaseUploadDir(), firstKey);
    await expect(fs.access(diskPathDeleted)).rejects.toThrow();

    // Publish with 1 remaining image -> deleting last remaining image is blocked (400)
    await request(app)
      .patch(`/api/v1/admin/products/${prodA.id}/status`)
      .set('Cookie', admin.cookieHeader)
      .set('X-CSRF-Token', admin.csrf)
      .send({ action: 'publish' })
      .expect(200);

    expect(
      (
        await request(app)
          .delete(`/api/v1/admin/products/${prodA.id}/images/${encodeURIComponent(secondId)}`)
          .set('Cookie', admin.cookieHeader)
          .set('X-CSRF-Token', admin.csrf)
      ).status,
    ).toBe(400);

    // Historical order protection: seed an Order referencing prodA -> DELETE archives instead of deleting!
    const payDoc = await PaymentModel.create({
      user: new mongoose.Types.ObjectId(buyer.user.id),
      checkoutSession: new mongoose.Types.ObjectId(),
      checkoutReference: 'CHK-M16',
      paymentReference: 'PAY-M16',
      provider: 'razorpay',
      environment: 'test',
      providerOrderId: 'ord_m16_1',
      amountMinor: 400_000,
      currency: 'INR',
      status: 'captured',
      verificationStatus: 'verified',
      idempotencyKey: 'idem_m16_pay',
    });
    await OrderModel.create({
      orderNumber: 'ORD-M16-0001',
      user: new mongoose.Types.ObjectId(buyer.user.id),
      checkoutSession: payDoc.checkoutSession,
      checkoutReference: 'CHK-M16',
      payment: payDoc._id,
      paymentReference: 'PAY-M16',
      source: 'web_checkout',
      idempotencyKey: 'idem_m16_ord',
      items: [
        {
          _id: new mongoose.Types.ObjectId(),
          product: new mongoose.Types.ObjectId(prodA.id),
          productName: prodA.name,
          productSlug: prodA.slug,
          sku: prodA.sku,
          variantId: null,
          productImage: withImgs.mainImage.url,
          selectedVariant: {},
          selectedSpecifications: [],
          quantity: 1,
          originalUnitPricePaise: 500_000,
          discountPerUnitPaise: 100_000,
          finalUnitPricePaise: 400_000,
          discountPercentage: 20,
          taxRateBps: 1800,
          taxPercentage: 18,
          taxInclusive: true,
          taxAmountPaise: 61_000,
          lineSubtotalPaise: 500_000,
          lineTotalPaise: 400_000,
        },
      ],
      shippingAddressSnapshot: {
        fullName: 'Buyer',
        mobile: '+919500000021',
        alternateMobile: null,
        email: null,
        addressLine1: '10 MG Road',
        addressLine2: 'Suite 4B',
        landmark: null,
        city: 'Bengaluru',
        state: 'KA',
        postalCode: '560001',
        country: 'IN',
        addressType: 'home',
      },
      billingAddressSnapshot: {
        fullName: 'Buyer',
        mobile: '+919500000021',
        alternateMobile: null,
        email: null,
        addressLine1: '10 MG Road',
        addressLine2: 'Suite 4B',
        landmark: null,
        city: 'Bengaluru',
        state: 'KA',
        postalCode: '560001',
        country: 'IN',
        addressType: 'home',
      },
      shippingMethod: 'standard',
      shippingOptionSnapshot: {
        code: 'standard',
        name: 'Standard',
        estimatedDeliveryWindow: '3 days',
        isEstimateOnly: true,
        description: 'Standard',
        chargePaise: 0,
      },
      pricing: {
        subtotalPaise: 500_000,
        itemDiscountsPaise: 100_000,
        couponDiscountPaise: 0,
        netMerchandisePaise: 400_000,
        shippingChargesPaise: 0,
        taxAmountPaise: 61_000,
        taxIncludedInPricesPaise: 61_000,
        exclusiveTaxPaise: 0,
        grandTotalPaise: 400_000,
        currency: 'INR',
      },
      paymentSnapshot: {
        method: 'upi',
        provider: 'razorpay',
        providerOrderId: 'ord_m16_1',
        providerPaymentId: 'pay_m16_1',
        status: 'captured',
        verificationStatus: 'verified',
        paidAt: new Date(),
      },
      fulfillmentStatus: 'delivered',
    });

    const delOrderRefRes = await request(app)
      .delete(`/api/v1/admin/products/${prodA.id}`)
      .set('Cookie', admin.cookieHeader)
      .set('X-CSRF-Token', admin.csrf)
      .expect(200);
    const delOutcome = (delOrderRefRes.body as SuccessEnvelope<DeleteProductOutcomeDto>).data;
    expect(delOutcome.outcome).toBe('archived_for_order_integrity');

    const preservedDoc = await ProductModel.findById(prodA.id).lean().exec();
    expect(preservedDoc?.status).toBe('archived');
    expect(preservedDoc?.publicationStatus).toBe('unpublished');

    // Unreferenced product deletes cleanly and removes uploaded image
    const resB = await request(app)
      .post('/api/v1/admin/products')
      .set('Cookie', admin.cookieHeader)
      .set('X-CSRF-Token', admin.csrf)
      .send(validProductBody({ sku: 'M16-DEL-02', slug: 'm16-del-02', variants: [] }))
      .expect(201);
    const prodB = (resB.body as SuccessEnvelope<{ product: AdminProductDetailDto }>).data.product;
    const delCleanRes = await request(app)
      .delete(`/api/v1/admin/products/${prodB.id}`)
      .set('Cookie', admin.cookieHeader)
      .set('X-CSRF-Token', admin.csrf)
      .expect(200);
    expect((delCleanRes.body as SuccessEnvelope<DeleteProductOutcomeDto>).data.outcome).toBe(
      'deleted',
    );
    expect(await ProductModel.findById(prodB.id).lean().exec()).toBeNull();
  });
});
