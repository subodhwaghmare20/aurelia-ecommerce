import crypto from 'node:crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../app';
import { databaseConfig } from '../../../config/database.config';
import { BrandModel } from '../../../modules/brands/models/brand.model';
import { CategoryModel } from '../../../modules/categories/models/category.model';
import { ProductModel } from '../../../modules/products/models/product.model';
import { AuthAuditLogModel } from '../../../modules/users/models/auth-audit-log.model';
import { RefreshSessionModel } from '../../../modules/users/models/refresh-session.model';
import { UserModel } from '../../../modules/users/models/user.model';
import { InventoryMovementModel } from '../../orders/models/inventory-movement.model';
import { orderInventoryService } from '../../orders/services/order-inventory.service';
import { CouponRedemptionModel } from '../../promotions/models/coupon-redemption.model';
import { CouponModel } from '../../promotions/models/coupon.model';
import { couponRedemptionService } from '../../promotions/services/coupon-redemption.service';

const app = createApp();
const runTag = crypto.randomBytes(3).toString('hex');

function asEnvelope<T>(body: unknown): {
  readonly success: boolean;
  readonly message: string;
  readonly data: T;
} {
  return body as { readonly success: boolean; readonly message: string; readonly data: T };
}

async function cleanupCollections(): Promise<void> {
  await Promise.all([
    InventoryMovementModel.deleteMany({}),
    CouponRedemptionModel.deleteMany({}),
    CouponModel.deleteMany({}),
    ProductModel.deleteMany({}),
    CategoryModel.deleteMany({}),
    BrandModel.deleteMany({}),
    AuthAuditLogModel.deleteMany({}),
    RefreshSessionModel.deleteMany({}),
    UserModel.deleteMany({}),
  ]);
}

describe('Module 24 Critical Integrity, Concurrency, DB Constraints & Auth Regressions', () => {
  beforeAll(async () => {
    await mongoose.connect(databaseConfig.uri, databaseConfig.options);
    await Promise.all([
      UserModel.syncIndexes(),
      ProductModel.syncIndexes(),
      CouponModel.syncIndexes(),
      CouponRedemptionModel.syncIndexes(),
    ]);
    await cleanupCollections();
  });

  afterAll(async () => {
    await new Promise((resolve) => setTimeout(resolve, 120));
    await cleanupCollections();
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await cleanupCollections();
  });

  it('keeps active session authenticated after password change while rejecting pre-change tokens', async () => {
    const email = `pwfix-${runTag}@qa.local`;
    const passOne = 'First!Pass2026#';
    const passTwo = 'Second!Pass2026#';
    const agent = request.agent(app);

    await agent
      .post('/api/v1/auth/register')
      .send({
        firstName: 'Regress',
        lastName: 'Customer',
        email,
        mobileNumber: `+9194${Math.floor(10000000 + Math.random() * 89999999)}`,
        password: passOne,
        confirmPassword: passOne,
        acceptedTerms: true,
      })
      .expect(201);

    const userDoc = await UserModel.findOne({ email }).exec();
    expect(userDoc).toBeTruthy();
    await UserModel.updateOne(
      { _id: userDoc!._id },
      { $set: { emailVerified: true, activatedAt: new Date() } },
    ).exec();

    const loginRes = await agent
      .post('/api/v1/auth/login')
      .send({ identifier: email, password: passOne });
    expect(loginRes.status).toBe(200);
    const csrfToken = asEnvelope<{ csrfToken: string }>(loginRes.body).data.csrfToken;
    const rawSetCookie: unknown = loginRes.headers['set-cookie'];
    const rawCookies = Array.isArray(rawSetCookie)
      ? rawSetCookie.filter((item): item is string => typeof item === 'string')
      : [];
    const oldAccessCookie =
      rawCookies
        .map((c) => c.split(';')[0] ?? '')
        .find((kv) => kv.startsWith('aurelia_access_token=')) ?? '';
    expect(oldAccessCookie.length).toBeGreaterThan(0);

    // Wait 2.1s so updated passwordChangedAt strictly exceeds pre-change iat by >= 2s
    await new Promise((resolve) => setTimeout(resolve, 2100));

    const changeRes = await agent
      .patch('/api/v1/users/me/change-password')
      .set('X-CSRF-Token', csrfToken)
      .send({
        currentPassword: passOne,
        newPassword: passTwo,
        confirmNewPassword: passTwo,
      });
    expect(changeRes.status).toBe(200);

    // Active cookie jar receives refreshed access cookie and continues working cleanly
    const secRes = await agent.get('/api/v1/users/me/security');
    expect(secRes.status).toBe(200);

    // Replaying the genuine pre-change access cookie is rejected with 401
    const replayRes = await request(app)
      .get('/api/v1/users/me/security')
      .set('Cookie', oldAccessCookie);
    expect(replayRes.status).toBe(401);
    expect((replayRes.body as { message?: string }).message).toContain(
      'Credentials recently changed',
    );
  });

  it('prevents overselling under concurrent last-unit checkout stock deduction', async () => {
    const cat = await CategoryModel.create({
      name: 'QA Stock Cat',
      slug: `qa-stock-${runTag}`,
      description: 'Category',
      image: { url: '/images/categories/electronics.svg', alt: 'Cat' },
      status: 'active',
      displayOrder: 1,
    });
    const brand = await BrandModel.create({
      name: 'QA Stock Brand',
      slug: `qa-brand-${runTag}`,
      description: 'Brand',
      status: 'active',
      displayOrder: 1,
    });
    const prod = await ProductModel.create({
      name: 'Limited Edition DAC',
      slug: `limited-dac-${runTag}`,
      sku: `QA-LAST-${runTag}`,
      shortDescription: 'Single remaining unit',
      fullDescription: 'Single remaining unit test product',
      brand: brand._id,
      category: cat._id,
      status: 'active',
      publicationStatus: 'published',
      availability: 'limited_stock',
      stockCount: 1,
      pricing: {
        sellingPrice: 15000,
        originalPrice: 18000,
        costPrice: 10000,
        minimumSellingPrice: 12000,
        discountPercentage: 17,
        taxPercentage: 18,
        taxInclusive: true,
        currency: 'INR',
      },
      mainImage: {
        url: '/images/products/headphones.svg',
        publicId: `qa-dac-${runTag}`,
        alt: 'DAC',
        width: 400,
        height: 400,
      },
    });

    const reqItem = [
      {
        productId: prod._id.toString(),
        productName: prod.name,
        variantId: null,
        sku: prod.sku,
        quantity: 1,
      },
    ];

    const [attemptA, attemptB] = await Promise.allSettled([
      orderInventoryService.deductStockForOrder(reqItem),
      orderInventoryService.deductStockForOrder(reqItem),
    ]);

    const fulfilled = [attemptA, attemptB].filter((r) => r.status === 'fulfilled');
    const rejected = [attemptA, attemptB].filter((r) => r.status === 'rejected');

    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(1);

    const updated = await ProductModel.findById(prod._id).lean().exec();
    expect(updated?.stockCount).toBe(0);
    expect(updated?.availability).toBe('out_of_stock');
  });

  it('enforces coupon totalUsageLimit under concurrent reservation attempts and restores quota on release', async () => {
    const adminId = new mongoose.Types.ObjectId();
    const coupon = await CouponModel.create({
      name: 'Single Use Promo',
      code: `QAONCE${runTag.toUpperCase()}`,
      description: 'Max 1 global redemption',
      discountType: 'fixed_amount',
      discountValue: 5000,
      maxDiscountPaise: 5000,
      minCartAmountPaise: 10000,
      totalUsageLimit: 1,
      perCustomerUsageLimit: 1,
      currentUsageCount: 0,
      startsAt: new Date(Date.now() - 60_000),
      expiresAt: new Date(Date.now() + 86_400_000),
      status: 'active',
      createdBy: adminId,
      updatedBy: adminId,
    });

    const snap = {
      couponId: coupon._id.toString(),
      code: coupon.code,
      name: coupon.name,
      discountType: 'fixed_amount' as const,
      discountValue: 5000,
      maxDiscountPaise: 5000,
      discountAmountPaise: 5000,
      discountAmount: 50,
      shippingDiscountPaise: 0,
      shippingDiscount: 0,
      isStackable: false,
    };

    const sessA = new mongoose.Types.ObjectId().toString();
    const [resA, resB] = await Promise.allSettled([
      couponRedemptionService.reservePendingRedemptionsForPayment({
        customerId: new mongoose.Types.ObjectId().toString(),
        checkoutSessionId: sessA,
        paymentId: new mongoose.Types.ObjectId().toString(),
        appliedCoupons: [snap],
      }),
      couponRedemptionService.reservePendingRedemptionsForPayment({
        customerId: new mongoose.Types.ObjectId().toString(),
        checkoutSessionId: new mongoose.Types.ObjectId().toString(),
        paymentId: new mongoose.Types.ObjectId().toString(),
        appliedCoupons: [snap],
      }),
    ]);

    const okCount = [resA, resB].filter((r) => r.status === 'fulfilled').length;
    expect(okCount).toBe(1);

    const midCoupon = await CouponModel.findById(coupon._id).lean().exec();
    expect(midCoupon?.currentUsageCount).toBe(1);

    // Release whichever session won (if resA won release sessA, otherwise release remaining pending)
    await CouponRedemptionModel.findOne({ coupon: coupon._id, status: 'pending' })
      .lean()
      .exec()
      .then(async (pendingDoc) => {
        if (pendingDoc && pendingDoc.checkoutSession) {
          await couponRedemptionService.releasePendingRedemptionsForSession(
            pendingDoc.checkoutSession.toString(),
            'QA cancelled checkout',
          );
        }
      });

    const releasedCoupon = await CouponModel.findById(coupon._id).lean().exec();
    expect(releasedCoupon?.currentUsageCount).toBe(0);
  });

  it('enforces MongoDB unique indexes and negative stock validation rules', async () => {
    const adminId = new mongoose.Types.ObjectId();
    const cat = await CategoryModel.create({
      name: 'QA Schema Cat',
      slug: `qa-schema-${runTag}`,
      description: 'Category',
      image: { url: '/images/categories/electronics.svg', alt: 'Cat' },
      status: 'active',
      displayOrder: 1,
    });
    const brand = await BrandModel.create({
      name: 'QA Schema Brand',
      slug: `qa-schema-brand-${runTag}`,
      description: 'Brand',
      status: 'active',
      displayOrder: 1,
    });

    await ProductModel.create({
      name: 'Unique SKU Device',
      slug: `unique-sku-${runTag}`,
      sku: `QA-UNIQ-${runTag}`,
      shortDescription: 'Unique test',
      fullDescription: 'Unique test full',
      brand: brand._id,
      category: cat._id,
      status: 'active',
      publicationStatus: 'published',
      availability: 'in_stock',
      stockCount: 5,
      pricing: {
        sellingPrice: 1000,
        originalPrice: 1200,
        costPrice: 600,
        minimumSellingPrice: 800,
        discountPercentage: 17,
        taxPercentage: 18,
        taxInclusive: true,
        currency: 'INR',
      },
      mainImage: {
        url: '/images/products/laptop.svg',
        publicId: `uniq-${runTag}`,
        alt: 'Device',
        width: 400,
        height: 400,
      },
    });

    // Reject duplicate SKU
    await expect(
      ProductModel.create({
        name: 'Duplicate SKU Device',
        slug: `other-slug-${runTag}`,
        sku: `QA-UNIQ-${runTag}`,
        shortDescription: 'Dup',
        fullDescription: 'Dup',
        brand: brand._id,
        category: cat._id,
        status: 'active',
        publicationStatus: 'published',
        availability: 'in_stock',
        stockCount: 2,
        pricing: {
          sellingPrice: 1000,
          originalPrice: 1200,
          costPrice: 600,
          minimumSellingPrice: 800,
          discountPercentage: 17,
          taxPercentage: 18,
          taxInclusive: true,
          currency: 'INR',
        },
        mainImage: {
          url: '/images/products/laptop.svg',
          publicId: `dup-${runTag}`,
          alt: 'Device',
          width: 400,
          height: 400,
        },
      }),
    ).rejects.toThrow();

    // Reject negative stockCount
    await expect(
      ProductModel.create({
        name: 'Negative Stock Device',
        slug: `neg-stock-${runTag}`,
        sku: `QA-NEG-${runTag}`,
        shortDescription: 'Neg',
        fullDescription: 'Neg',
        brand: brand._id,
        category: cat._id,
        status: 'active',
        publicationStatus: 'published',
        availability: 'in_stock',
        stockCount: -3,
        pricing: {
          sellingPrice: 1000,
          originalPrice: 1200,
          costPrice: 600,
          minimumSellingPrice: 800,
          discountPercentage: 17,
          taxPercentage: 18,
          taxInclusive: true,
          currency: 'INR',
        },
        mainImage: {
          url: '/images/products/laptop.svg',
          publicId: `neg-${runTag}`,
          alt: 'Device',
          width: 400,
          height: 400,
        },
      }),
    ).rejects.toThrow();

    // Reject duplicate coupon code
    await CouponModel.create({
      name: 'Dup Coupon A',
      code: `DUPCODE${runTag.toUpperCase()}`,
      description: 'First',
      discountType: 'percentage',
      discountValue: 10,
      maxDiscountPaise: 2000,
      minCartAmountPaise: 5000,
      startsAt: new Date(Date.now() - 1000),
      expiresAt: new Date(Date.now() + 86_400_000),
      status: 'active',
      createdBy: adminId,
      updatedBy: adminId,
    });
    await expect(
      CouponModel.create({
        name: 'Dup Coupon B',
        code: `DUPCODE${runTag.toUpperCase()}`,
        description: 'Second',
        discountType: 'percentage',
        discountValue: 10,
        maxDiscountPaise: 2000,
        minCartAmountPaise: 5000,
        startsAt: new Date(Date.now() - 1000),
        expiresAt: new Date(Date.now() + 86_400_000),
        status: 'active',
        createdBy: adminId,
        updatedBy: adminId,
      }),
    ).rejects.toThrow();
  });
});
