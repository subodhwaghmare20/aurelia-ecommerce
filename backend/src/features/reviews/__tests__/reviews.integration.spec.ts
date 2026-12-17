import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../app';
import { BrandModel } from '../../../modules/brands/models/brand.model';
import { CategoryModel } from '../../../modules/categories/models/category.model';
import { emailService } from '../../../modules/auth/services/email.service';
import { ProductModel } from '../../../modules/products/models/product.model';
import { UserModel } from '../../../modules/users/models/user.model';
import { databaseService } from '../../../services/database.service';
import { OrderModel } from '../../orders/models/order.model';
import { ModerationAuditLogModel } from '../models/moderation-audit-log.model';
import { ProductAnswerModel } from '../models/product-answer.model';
import { ProductQuestionModel } from '../models/product-question.model';
import { ProductReviewModel } from '../models/product-review.model';
import { ReviewHelpfulVoteModel } from '../models/review-helpful-vote.model';
import { ReviewReportModel } from '../models/review-report.model';
import type {
  AdminProductReviewDto,
  ProductQuestionDto,
  ProductQuestionListData,
  ProductRatingSummaryDto,
  ProductReviewDto,
  ProductReviewListData,
  ReviewEligibilityDto,
} from '../types/review.types';

interface SuccessEnvelope<T> {
  success: boolean;
  message: string;
  data: T;
}

// Valid minimal 1x1 PNG binary signature
const VALID_PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
]);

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

describe('Module 14 Reviews, Ratings & Product Q&A Integration Suite', () => {
  let categoryId = '';
  let brandId = '';

  beforeAll(async () => {
    await databaseService.connect();
    await Promise.all([
      ProductReviewModel.syncIndexes(),
      ReviewHelpfulVoteModel.syncIndexes(),
      ReviewReportModel.syncIndexes(),
      ProductQuestionModel.syncIndexes(),
      ProductAnswerModel.syncIndexes(),
    ]);

    await Promise.all([
      CategoryModel.deleteMany({ slug: 'mod14-electronics' }),
      BrandModel.deleteMany({ slug: 'mod14-brand' }),
    ]);

    const cat = await CategoryModel.create({
      name: 'Mod14 Electronics',
      slug: 'mod14-electronics',
      description: 'Review integration test category',
      status: 'active',
      image: { url: '/images/categories/electronics.svg', alt: 'Mod14 Electronics' },
    });
    const brand = await BrandModel.create({
      name: 'Mod14Brand',
      slug: 'mod14-brand',
      status: 'active',
    });

    categoryId = cat._id.toString();
    brandId = brand._id.toString();
  });

  beforeEach(async () => {
    emailService.clearDevOutbox();
    await Promise.all([
      ModerationAuditLogModel.deleteMany({}),
      ReviewReportModel.deleteMany({}),
      ReviewHelpfulVoteModel.deleteMany({}),
      ProductAnswerModel.deleteMany({}),
      ProductQuestionModel.deleteMany({}),
      ProductReviewModel.deleteMany({}),
      OrderModel.deleteMany({}),
      ProductModel.deleteMany({ slug: { $regex: '^mod14-' } }),
      UserModel.deleteMany({ email: { $regex: '@mod14test\\.local$' } }),
    ]);
  });

  afterAll(async () => {
    await Promise.all([
      ModerationAuditLogModel.deleteMany({}),
      ReviewReportModel.deleteMany({}),
      ReviewHelpfulVoteModel.deleteMany({}),
      ProductAnswerModel.deleteMany({}),
      ProductQuestionModel.deleteMany({}),
      ProductReviewModel.deleteMany({}),
      OrderModel.deleteMany({}),
      ProductModel.deleteMany({ slug: { $regex: '^mod14-' } }),
      UserModel.deleteMany({ email: { $regex: '@mod14test\\.local$' } }),
      CategoryModel.deleteMany({ slug: 'mod14-electronics' }),
      BrandModel.deleteMany({ slug: 'mod14-brand' }),
    ]);
    await databaseService.disconnect();
  });

  async function createUserAndLogin(
    email: string,
    mobileNumber: string,
    role: 'customer' | 'support' | 'admin' = 'customer',
  ) {
    const app = createApp();
    const password = 'ReviewUser!9876';

    await request(app)
      .post('/api/v1/auth/register')
      .send({
        firstName: 'Aarav',
        lastName: 'Sharma',
        email,
        mobileNumber,
        password,
        confirmPassword: password,
        acceptedTerms: true,
      })
      .expect(201);

    const token = emailService.getDevOutbox().find((m) => m.to === email)?.rawToken ?? '';
    await request(app).post('/api/v1/auth/verify-email').send({ token }).expect(200);

    if (role !== 'customer') {
      await UserModel.updateOne({ email }, { $set: { role, roles: [role] } }).exec();
    }

    const userDoc = await UserModel.findOne({ email }).exec();
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: email, password })
      .expect(200);
    const { cookieHeader, csrf } = extractCookies(loginRes.headers['set-cookie']);

    return {
      app,
      userId: userDoc?._id.toString() ?? '',
      cookieHeader,
      csrf,
    };
  }

  async function createProduct(): Promise<string> {
    const doc = await ProductModel.create({
      name: `Studio DAC ${Date.now()}`,
      slug: `mod14-dac-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      sku: `M14-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      shortDescription: 'Reference DAC for review tests',
      fullDescription: 'High resolution DAC amplifier.',
      brand: new mongoose.Types.ObjectId(brandId),
      category: new mongoose.Types.ObjectId(categoryId),
      productType: 'physical',
      status: 'active',
      publicationStatus: 'published',
      availability: 'in_stock',
      stockCount: 15,
      pricing: {
        sellingPrice: 4999,
        originalPrice: 5999,
        discountPercentage: 17,
        taxPercentage: 18,
        taxInclusive: true,
        currency: 'INR',
        costPrice: 2500,
        minimumSellingPrice: 3000,
      },
      mainImage: { url: '/images/products/headphones.svg', alt: 'DAC' },
      publishedAt: new Date(),
    });
    return doc._id.toString();
  }

  async function createOrderForCustomer(input: {
    userId: string;
    productId: string;
    fulfillmentStatus: 'confirmed' | 'cancelled' | 'delivered';
  }): Promise<{ orderId: string; orderItemId: string }> {
    const orderItemId = new mongoose.Types.ObjectId();
    const doc = await OrderModel.create({
      orderNumber: `ORD-20261206-${Math.random().toString(16).slice(2, 8).toUpperCase()}`,
      user: new mongoose.Types.ObjectId(input.userId),
      checkoutSession: new mongoose.Types.ObjectId(),
      checkoutReference: `CHK-${Date.now()}`,
      payment: new mongoose.Types.ObjectId(),
      paymentReference: `PAY-${Date.now()}`,
      idempotencyKey: `idem_${Date.now()}_${Math.random()}`,
      items: [
        {
          _id: orderItemId,
          product: new mongoose.Types.ObjectId(input.productId),
          productName: 'Studio DAC',
          productSlug: 'mod14-dac',
          sku: 'M14-SKU',
          variantId: null,
          productImage: '/images/products/headphones.svg',
          selectedVariant: {},
          selectedSpecifications: [],
          quantity: 1,
          originalUnitPricePaise: 599_900,
          discountPerUnitPaise: 100_000,
          finalUnitPricePaise: 499_900,
          discountPercentage: 17,
          taxRateBps: 1800,
          taxPercentage: 18,
          taxInclusive: true,
          taxAmountPaise: 76_256,
          lineSubtotalPaise: 499_900,
          lineTotalPaise: 499_900,
        },
      ],
      shippingAddressSnapshot: {
        fullName: 'Aarav Sharma',
        mobile: '+919900001122',
        addressLine1: '10 MG Road',
        addressLine2: 'Suite 2',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560001',
        country: 'IN',
        addressType: 'home',
      },
      billingAddressSnapshot: {
        fullName: 'Aarav Sharma',
        mobile: '+919900001122',
        addressLine1: '10 MG Road',
        addressLine2: 'Suite 2',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560001',
        country: 'IN',
        addressType: 'home',
      },
      shippingMethod: 'standard',
      shippingOptionSnapshot: {
        code: 'standard',
        name: 'Standard',
        estimatedDeliveryWindow: '3-5 days',
        isEstimateOnly: true,
        description: 'Free shipping',
        chargePaise: 0,
      },
      pricing: {
        subtotalPaise: 599_900,
        itemDiscountsPaise: 100_000,
        couponDiscountPaise: 0,
        netMerchandisePaise: 499_900,
        shippingChargesPaise: 0,
        taxAmountPaise: 76_256,
        taxIncludedInPricesPaise: 76_256,
        exclusiveTaxPaise: 0,
        grandTotalPaise: 499_900,
        currency: 'INR',
      },
      paymentSnapshot: {
        method: 'upi',
        provider: 'razorpay',
        providerOrderId: `order_${Date.now()}`,
        providerPaymentId: `pay_${Date.now()}`,
        status: 'captured',
        verificationStatus: 'verified',
        paidAt: new Date(),
      },
      fulfillmentStatus: input.fulfillmentStatus,
      inventorySynced: true,
      confirmedAt: new Date(),
    });
    return { orderId: doc._id.toString(), orderItemId: orderItemId.toString() };
  }

  it('enforces verified delivered purchase eligibility, upload security, moderation visibility, aggregation, edit/delete ownership, voting, and auto-flagging', async () => {
    const productId = await createProduct();
    const buyer = await createUserAndLogin('buyer1@mod14test.local', '+919944000001');
    const nonBuyer = await createUserAndLogin('nonbuyer@mod14test.local', '+919944000002');
    const voter2 = await createUserAndLogin('voter2@mod14test.local', '+919944000003');
    const voter3 = await createUserAndLogin('voter3@mod14test.local', '+919944000004');
    const moderator = await createUserAndLogin('mod@mod14test.local', '+919944000005', 'admin');

    // 1. Unauthenticated rejected (401)
    await request(buyer.app)
      .post(`/api/v1/products/${productId}/reviews`)
      .send({
        rating: 5,
        title: 'Great',
        description: 'This text has more than twenty characters.',
      })
      .expect(401);

    // 2. Non-purchaser rejected (403)
    const eligNone = await request(nonBuyer.app)
      .get(`/api/v1/products/${productId}/reviews/eligibility`)
      .set('Cookie', nonBuyer.cookieHeader)
      .expect(200);
    expect(
      (eligNone.body as SuccessEnvelope<{ eligibility: ReviewEligibilityDto }>).data.eligibility
        .eligible,
    ).toBe(false);

    await request(nonBuyer.app)
      .post(`/api/v1/products/${productId}/reviews`)
      .set('Cookie', nonBuyer.cookieHeader)
      .set('X-CSRF-Token', nonBuyer.csrf)
      .send({
        rating: 5,
        title: 'Fake review',
        description: 'Attempting to submit without ever buying this product.',
      })
      .expect(403);

    // 3. Cancelled order does not qualify
    await createOrderForCustomer({
      userId: buyer.userId,
      productId,
      fulfillmentStatus: 'cancelled',
    });
    await request(buyer.app)
      .post(`/api/v1/products/${productId}/reviews`)
      .set('Cookie', buyer.cookieHeader)
      .set('X-CSRF-Token', buyer.csrf)
      .send({
        rating: 4,
        title: 'Cancelled order',
        description: 'Cancelled order review must be blocked by backend policy.',
      })
      .expect(403);

    // 4. Delivered purchase qualifies -> reject spoofed executable upload first
    await createOrderForCustomer({
      userId: buyer.userId,
      productId,
      fulfillmentStatus: 'delivered',
    });

    await request(buyer.app)
      .post(`/api/v1/products/${productId}/reviews`)
      .set('Cookie', buyer.cookieHeader)
      .set('X-CSRF-Token', buyer.csrf)
      .field('rating', '5')
      .field('title', 'Unsafe file test')
      .field('description', 'Should fail magic byte validation for disguised executable.')
      .attach('images', Buffer.from('MZ_FAKE_EXECUTABLE_BINARY_123456'), {
        filename: 'payload.jpg',
        contentType: 'image/jpeg',
      })
      .expect(400);

    // Reject client-supplied verifiedPurchase/status forgery in JSON
    await request(buyer.app)
      .post(`/api/v1/products/${productId}/reviews`)
      .set('Cookie', buyer.cookieHeader)
      .set('X-CSRF-Token', buyer.csrf)
      .send({
        rating: 5,
        description: 'Trying to force immediate approval client-side should fail.',
        status: 'approved',
      })
      .expect(400);

    // 5. Submit valid review with valid PNG magic-signature image -> pending + XSS stripped
    const submitRes = await request(buyer.app)
      .post(`/api/v1/products/${productId}/reviews`)
      .set('Cookie', buyer.cookieHeader)
      .set('X-CSRF-Token', buyer.csrf)
      .field('rating', '5')
      .field('title', '<b>Crisp Sound</b>')
      .field(
        'description',
        '<script>alert(1)</script>Balanced treble and clean noise floor across studio monitors.',
      )
      .attach('images', VALID_PNG_BYTES, { filename: 'desk-setup.png', contentType: 'image/png' })
      .expect(201);

    const createdReview = (submitRes.body as SuccessEnvelope<{ review: ProductReviewDto }>).data
      .review;
    expect(createdReview.status).toBe('pending');
    expect(createdReview.verifiedPurchase).toBe(true);
    expect(createdReview.title).toBe('Crisp Sound');
    expect(createdReview.description).not.toContain('<script>');
    expect(createdReview.images).toHaveLength(1);
    expect(createdReview.images[0]?.url).toContain('/uploads/reviews/');

    // Duplicate review for same delivered purchase rejected cleanly (409)
    await request(buyer.app)
      .post(`/api/v1/products/${productId}/reviews`)
      .set('Cookie', buyer.cookieHeader)
      .set('X-CSRF-Token', buyer.csrf)
      .send({
        rating: 5,
        title: 'Duplicate attempt',
        description: 'Duplicate review for same purchased order item must be rejected.',
      })
      .expect(409);

    // Pending review hidden from public listing & summary, visible to owner in /me/reviews
    const publicBeforeApprove = await request(buyer.app)
      .get(`/api/v1/products/${productId}/reviews`)
      .expect(200);
    expect(
      (publicBeforeApprove.body as SuccessEnvelope<ProductReviewListData>).data.items,
    ).toHaveLength(0);
    await request(buyer.app)
      .get(`/api/v1/reviews/${createdReview.id}`)
      .set('Cookie', nonBuyer.cookieHeader)
      .expect(404);

    const myReviewsRes = await request(buyer.app)
      .get('/api/v1/users/me/reviews')
      .set('Cookie', buyer.cookieHeader)
      .expect(200);
    expect(
      (myReviewsRes.body as SuccessEnvelope<{ items: ProductReviewDto[] }>).data.items,
    ).toHaveLength(1);

    // 6. Customer cannot moderate reviews (403); Admin approves & ProductModel.rating updates!
    await request(buyer.app)
      .patch(`/api/v1/admin/reviews/${createdReview.id}/moderate`)
      .set('Cookie', buyer.cookieHeader)
      .set('X-CSRF-Token', buyer.csrf)
      .send({ action: 'approve' })
      .expect(403);

    const modApprove = await request(moderator.app)
      .patch(`/api/v1/admin/reviews/${createdReview.id}/moderate`)
      .set('Cookie', moderator.cookieHeader)
      .set('X-CSRF-Token', moderator.csrf)
      .send({ action: 'approve', reason: 'Verified genuine product feedback' })
      .expect(200);
    expect(
      (modApprove.body as SuccessEnvelope<{ review: AdminProductReviewDto }>).data.review.status,
    ).toBe('approved');

    const summaryAfter = await request(buyer.app)
      .get(`/api/v1/products/${productId}/reviews/summary`)
      .expect(200);
    const summaryData = (summaryAfter.body as SuccessEnvelope<ProductRatingSummaryDto>).data;
    expect(summaryData.averageRating).toBe(5);
    expect(summaryData.totalReviews).toBe(1);
    expect(summaryData.distribution['5']).toBe(1);

    const syncedProd = await ProductModel.findById(productId).lean();
    expect(syncedProd?.rating.average).toBe(5);
    expect(syncedProd?.rating.count).toBe(1);

    // 7. Second buyer delivers + gets approved with 3 stars -> rating average updates to 4.0 & filters work
    await createOrderForCustomer({
      userId: voter2.userId,
      productId,
      fulfillmentStatus: 'delivered',
    });
    const rev2Res = await request(voter2.app)
      .post(`/api/v1/products/${productId}/reviews`)
      .set('Cookie', voter2.cookieHeader)
      .set('X-CSRF-Token', voter2.csrf)
      .send({
        rating: 3,
        title: 'Solid midrange',
        description: 'Decent build quality overall though cable length could be longer.',
      })
      .expect(201);
    const rev2 = (rev2Res.body as SuccessEnvelope<{ review: ProductReviewDto }>).data.review;
    await request(moderator.app)
      .patch(`/api/v1/admin/reviews/${rev2.id}/moderate`)
      .set('Cookie', moderator.cookieHeader)
      .set('X-CSRF-Token', moderator.csrf)
      .send({ action: 'approve' })
      .expect(200);

    const filteredWithImg = await request(buyer.app)
      .get(
        `/api/v1/products/${productId}/reviews?rating=5&withImages=true&verifiedOnly=true&sort=highest`,
      )
      .expect(200);
    const filteredData = (filteredWithImg.body as SuccessEnvelope<ProductReviewListData>).data;
    expect(filteredData.items).toHaveLength(1);
    expect(filteredData.summary.averageRating).toBe(4);
    expect(filteredData.summary.totalReviews).toBe(2);

    // 8. Self-vote prevented, other customer votes helpful + removes vote cleanly
    await request(buyer.app)
      .post(`/api/v1/reviews/${createdReview.id}/helpful`)
      .set('Cookie', buyer.cookieHeader)
      .set('X-CSRF-Token', buyer.csrf)
      .send({})
      .expect(409);

    const voteOk = await request(nonBuyer.app)
      .post(`/api/v1/reviews/${createdReview.id}/helpful`)
      .set('Cookie', nonBuyer.cookieHeader)
      .set('X-CSRF-Token', nonBuyer.csrf)
      .send({})
      .expect(200);
    expect(
      (voteOk.body as SuccessEnvelope<{ review: ProductReviewDto }>).data.review.helpfulVotesCount,
    ).toBe(1);

    // Duplicate vote blocked (409)
    await request(nonBuyer.app)
      .post(`/api/v1/reviews/${createdReview.id}/helpful`)
      .set('Cookie', nonBuyer.cookieHeader)
      .set('X-CSRF-Token', nonBuyer.csrf)
      .send({})
      .expect(409);

    const unvoteOk = await request(nonBuyer.app)
      .delete(`/api/v1/reviews/${createdReview.id}/helpful`)
      .set('Cookie', nonBuyer.cookieHeader)
      .set('X-CSRF-Token', nonBuyer.csrf)
      .expect(200);
    expect(
      (unvoteOk.body as SuccessEnvelope<{ review: ProductReviewDto }>).data.review
        .helpfulVotesCount,
    ).toBe(0);

    // 9. Reporting: prevents duplicates and auto-flags at threshold (3 reports)
    await request(nonBuyer.app)
      .post(`/api/v1/reviews/${rev2.id}/report`)
      .set('Cookie', nonBuyer.cookieHeader)
      .set('X-CSRF-Token', nonBuyer.csrf)
      .send({ reason: 'spam' })
      .expect(200);
    await request(nonBuyer.app)
      .post(`/api/v1/reviews/${rev2.id}/report`)
      .set('Cookie', nonBuyer.cookieHeader)
      .set('X-CSRF-Token', nonBuyer.csrf)
      .send({ reason: 'spam' })
      .expect(409);
    await request(buyer.app)
      .post(`/api/v1/reviews/${rev2.id}/report`)
      .set('Cookie', buyer.cookieHeader)
      .set('X-CSRF-Token', buyer.csrf)
      .send({ reason: 'fake_review' })
      .expect(200);
    const flagRes = await request(voter3.app)
      .post(`/api/v1/reviews/${rev2.id}/report`)
      .set('Cookie', voter3.cookieHeader)
      .set('X-CSRF-Token', voter3.csrf)
      .send({ reason: 'irrelevant' })
      .expect(200);
    expect((flagRes.body as SuccessEnvelope<{ autoFlagged: boolean }>).data.autoFlagged).toBe(true);

    // Rating recalculates cleanly back to 5.0 after flagged removal from approved public pool
    const afterFlagProd = await ProductModel.findById(productId).lean();
    expect(afterFlagProd?.rating.average).toBe(5);
    expect(afterFlagProd?.rating.count).toBe(1);

    // 10. Ownership on edit & delete + rating recalculation
    await request(nonBuyer.app)
      .patch(`/api/v1/reviews/${createdReview.id}`)
      .set('Cookie', nonBuyer.cookieHeader)
      .set('X-CSRF-Token', nonBuyer.csrf)
      .send({ rating: 1 })
      .expect(404);

    await request(buyer.app)
      .patch(`/api/v1/reviews/${createdReview.id}`)
      .set('Cookie', buyer.cookieHeader)
      .set('X-CSRF-Token', buyer.csrf)
      .send({ rating: 4, title: 'Updated Title' })
      .expect(200);

    const editedProd = await ProductModel.findById(productId).lean();
    expect(editedProd?.rating.average).toBe(4);

    await request(buyer.app)
      .delete(`/api/v1/reviews/${createdReview.id}`)
      .set('Cookie', buyer.cookieHeader)
      .set('X-CSRF-Token', buyer.csrf)
      .expect(200);

    const deletedProd = await ProductModel.findById(productId).lean();
    expect(deletedProd?.rating.average).toBe(0);
    expect(deletedProd?.rating.count).toBe(0);
  });

  it('supports Product Questions & Answers with moderation visibility and server-derived author types', async () => {
    const productId = await createProduct();
    const asker = await createUserAndLogin('asker@mod14test.local', '+919944000010');
    const purchaser = await createUserAndLogin('qa-buyer@mod14test.local', '+919944000011');
    const support = await createUserAndLogin('support@mod14test.local', '+919944000012', 'support');

    await createOrderForCustomer({
      userId: purchaser.userId,
      productId,
      fulfillmentStatus: 'delivered',
    });

    const qRes = await request(asker.app)
      .post(`/api/v1/products/${productId}/questions`)
      .set('Cookie', asker.cookieHeader)
      .set('X-CSRF-Token', asker.csrf)
      .send({ questionText: 'Does this unit include a braided USB-C cable inside the box?' })
      .expect(201);
    const question = (qRes.body as SuccessEnvelope<{ question: ProductQuestionDto }>).data.question;
    expect(question.status).toBe('pending');

    // Pending question invisible publicly until approved
    const beforeMod = await request(asker.app)
      .get(`/api/v1/products/${productId}/questions`)
      .expect(200);
    expect((beforeMod.body as SuccessEnvelope<ProductQuestionListData>).data.items).toHaveLength(0);

    await request(support.app)
      .patch(`/api/v1/admin/questions/${question.id}/moderate`)
      .set('Cookie', support.cookieHeader)
      .set('X-CSRF-Token', support.csrf)
      .send({ action: 'approve' })
      .expect(200);

    // Support answer is auto-approved with authorType: 'support'; purchaser answer gets 'verified_purchaser'
    const supportAns = await request(support.app)
      .post(`/api/v1/questions/${question.id}/answers`)
      .set('Cookie', support.cookieHeader)
      .set('X-CSRF-Token', support.csrf)
      .send({ answerText: 'Yes, a 1.5m braided USB-C cable is included in the box.' })
      .expect(201);
    expect(
      (supportAns.body as SuccessEnvelope<{ answer: { authorType: string; status: string } }>).data
        .answer.authorType,
    ).toBe('support');
    expect(
      (supportAns.body as SuccessEnvelope<{ answer: { authorType: string; status: string } }>).data
        .answer.status,
    ).toBe('approved');

    const buyerAns = await request(purchaser.app)
      .post(`/api/v1/questions/${question.id}/answers`)
      .set('Cookie', purchaser.cookieHeader)
      .set('X-CSRF-Token', purchaser.csrf)
      .send({ answerText: 'Mine came with both USB-C and a 3.5mm adapter too.' })
      .expect(201);
    const buyerAnsData = (
      buyerAns.body as SuccessEnvelope<{ answer: { id: string; authorType: string } }>
    ).data.answer;
    expect(buyerAnsData.authorType).toBe('verified_purchaser');

    await request(support.app)
      .patch(`/api/v1/admin/questions/${question.id}/moderate`)
      .set('Cookie', support.cookieHeader)
      .set('X-CSRF-Token', support.csrf)
      .send({ action: 'approve', answerId: buyerAnsData.id })
      .expect(200);

    const publicQa = await request(asker.app)
      .get(`/api/v1/products/${productId}/questions`)
      .expect(200);
    const list = (publicQa.body as SuccessEnvelope<ProductQuestionListData>).data;
    expect(list.items).toHaveLength(1);
    expect(list.items[0]?.answers).toHaveLength(2);
  });
});
