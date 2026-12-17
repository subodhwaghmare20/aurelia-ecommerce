import crypto from 'node:crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../app';
import { databaseConfig } from '../../../config/database.config';
import { envConfig } from '../../../config/env.config';
import { AuthAuditLogModel } from '../../../modules/users/models/auth-audit-log.model';
import { UserModel } from '../../../modules/users/models/user.model';
import { CategoryModel } from '../../../modules/categories/models/category.model';
import { BrandModel } from '../../../modules/brands/models/brand.model';
import { ProductModel } from '../../../modules/products/models/product.model';
import { InAppNotificationModel } from '../../notifications/models/in-app-notification.model';
import { CheckoutSessionModel } from '../../checkout/models/checkout-session.model';
import { InventoryMovementModel } from '../../orders/models/inventory-movement.model';
import { OrderModel } from '../../orders/models/order.model';
import { PaymentEventModel } from '../../payments/models/payment-event.model';
import { PaymentModel } from '../../payments/models/payment.model';
import type { PaymentGatewayProvider } from '../../payments/providers/payment-provider.interface';
import { CouponRedemptionModel } from '../../promotions/models/coupon-redemption.model';
import { CouponModel } from '../../promotions/models/coupon.model';
import { CancellationRequestModel } from '../../cancellations/models/cancellation-request.model';
import { cancellationService } from '../../cancellations/services/cancellation.service';
import type { CancellationRequestDto } from '../../cancellations/types/cancellation.types';
import { RefundModel } from '../../refunds/models/refund.model';
import { refundService } from '../../refunds/services/refund.service';
import type { RefundDto } from '../../refunds/types/refund.types';
import { ReturnPolicyModel } from '../../returns/models/return-policy.model';
import { ReturnRequestModel } from '../../returns/models/return-request.model';
import type {
  OrderReturnEligibilityDto,
  ReturnRequestAdminDto,
  ReturnRequestCustomerDto,
} from '../../returns/types/return.types';
import { SupportTicketModel } from '../models/support-ticket.model';
import type { SupportTicketAdminDto, SupportTicketCustomerDto } from '../types/support.types';

const app = createApp();
const runTag = crypto.randomBytes(3).toString('hex');

const VALID_PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);
const FAKE_EXE_BYTES = Buffer.from([
  0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00, 0x04, 0x00, 0x00, 0x00,
]);

interface ApiEnvelope<T> {
  readonly success: boolean;
  readonly message: string;
  readonly data: T;
}

function asEnvelope<T>(body: unknown): ApiEnvelope<T> {
  return body as ApiEnvelope<T>;
}

interface TestUserSession {
  readonly agent: ReturnType<typeof request.agent>;
  readonly csrfToken: string;
  readonly userId: string;
  readonly email: string;
}

async function registerAndLogin(
  emailPrefix: string,
  role: 'customer' | 'support' | 'admin' = 'customer',
): Promise<TestUserSession> {
  const email = `${emailPrefix}-${runTag}-${crypto.randomBytes(2).toString('hex')}@mod20test.local`;
  const password = 'Mod20Strong!Password9';
  const agent = request.agent(app);

  const regRes = await agent.post('/api/v1/auth/register').send({
    firstName: 'Mod20',
    lastName: role,
    email,
    mobileNumber: `+9198${Math.floor(10000000 + Math.random() * 89999999)}`,
    password,
    confirmPassword: password,
    acceptedTerms: true,
  });
  expect(regRes.status).toBe(201);

  const userDoc = await UserModel.findOne({ email }).exec();
  expect(userDoc).toBeTruthy();
  const userId = userDoc!._id.toString();

  await UserModel.updateOne(
    { _id: userDoc!._id },
    {
      $set: {
        emailVerified: true,
        role,
        roles: [role],
        accountStatus: 'active',
      },
    },
  ).exec();

  const loginRes = await agent.post('/api/v1/auth/login').send({ identifier: email, password });
  expect(loginRes.status).toBe(200);
  const loginBody = asEnvelope<{ readonly csrfToken: string }>(loginRes.body);
  const csrfToken = loginBody.data.csrfToken;

  return { agent, csrfToken, userId, email };
}

function makeMockProvider(behavior: {
  readonly refundStatus: 'processed' | 'pending' | 'failed';
  readonly shouldThrow?: boolean;
}): PaymentGatewayProvider {
  return {
    name: 'razorpay',
    environment: 'test',
    isConfigured: () => true,
    getPublicKeyId: () => 'rzp_test_mock',
    createOrder: () =>
      Promise.resolve({
        providerOrderId: 'order_mock',
        amountMinor: 1000,
        currency: 'INR',
        receipt: 'rcpt',
        status: 'created',
      }),
    verifyCheckoutSignature: () => true,
    verifyWebhookSignature: (rawBody, sig) => {
      if (!envConfig.razorpayWebhookSecret) return sig === 'valid_test_sig';
      const expected = crypto
        .createHmac('sha256', envConfig.razorpayWebhookSecret)
        .update(rawBody)
        .digest('hex');
      return sig === expected;
    },
    fetchPayment: (id) =>
      Promise.resolve({
        providerPaymentId: id,
        providerOrderId: 'order_mock',
        amountMinor: 1000,
        currency: 'INR',
        status: 'captured',
        method: 'upi',
        errorCode: null,
        errorDescription: null,
      }),
    createRefund: (input) => {
      if (behavior.shouldThrow) {
        return Promise.reject(new Error('Mocked gateway timeout'));
      }
      return Promise.resolve({
        refundId: `rfnd_${crypto.randomBytes(6).toString('hex')}`,
        providerPaymentId: input.providerPaymentId,
        amountMinor: input.amountMinor,
        status: behavior.refundStatus,
      });
    },
  };
}

describe('Module 20 Support, Returns, Cancellations & Refunds Integration Suite', () => {
  let customerA: TestUserSession;
  let customerB: TestUserSession;
  let supportAgent: TestUserSession;
  let adminUser: TestUserSession;
  let categoryId: mongoose.Types.ObjectId;
  let brandId: mongoose.Types.ObjectId;
  let productId: mongoose.Types.ObjectId;
  let nonReturnableProductId: mongoose.Types.ObjectId;

  const createdUserIds: mongoose.Types.ObjectId[] = [];

  beforeAll(async () => {
    if (mongoose.connection.readyState === mongoose.ConnectionStates.disconnected) {
      await mongoose.connect(databaseConfig.uri, databaseConfig.options);
    }
    await Promise.all([
      SupportTicketModel.syncIndexes(),
      ReturnPolicyModel.syncIndexes(),
      ReturnRequestModel.syncIndexes(),
      CancellationRequestModel.syncIndexes(),
      RefundModel.syncIndexes(),
      UserModel.syncIndexes(),
    ]);

    customerA = await registerAndLogin('cust-a', 'customer');
    customerB = await registerAndLogin('cust-b', 'customer');
    supportAgent = await registerAndLogin('support', 'support');
    adminUser = await registerAndLogin('admin', 'admin');
    createdUserIds.push(
      new mongoose.Types.ObjectId(customerA.userId),
      new mongoose.Types.ObjectId(customerB.userId),
      new mongoose.Types.ObjectId(supportAgent.userId),
      new mongoose.Types.ObjectId(adminUser.userId),
    );

    const cat = await CategoryModel.create({
      name: `M20 Category ${runTag}`,
      slug: `m20-cat-${runTag}`,
      image: { url: '/images/categories/electronics.svg', alt: 'Category' },
    });
    categoryId = cat._id;

    const brand = await BrandModel.create({
      name: `M20 Brand ${runTag}`,
      slug: `m20-brand-${runTag}`,
    });
    brandId = brand._id;

    const prod = await ProductModel.create({
      name: `M20 Returnable Headphone ${runTag}`,
      slug: `m20-headphone-${runTag}`,
      sku: `M20-HP-${runTag}`.toUpperCase(),
      category: categoryId,
      brand: brandId,
      shortDescription: 'Studio wireless headphone',
      fullDescription: 'Detailed headphone description for Module 20 testing.',
      pricing: {
        originalPrice: 2000,
        sellingPrice: 1500,
        costPrice: 900,
        minimumSellingPrice: 1000,
        taxPercentage: 0,
        taxInclusive: true,
      },
      mainImage: {
        url: '/images/products/headphones.svg',
        publicId: `m20-hp-${runTag}`,
        alt: 'Headphone',
        width: 400,
        height: 400,
        order: 0,
      },
      stockCount: 20,
      status: 'active',
      publicationStatus: 'published',
      availability: 'in_stock',
    });
    productId = prod._id;

    const nrProd = await ProductModel.create({
      name: `M20 Final Sale Earbuds ${runTag}`,
      slug: `m20-nonreturnable-${runTag}`,
      sku: `M20-NR-${runTag}`.toUpperCase(),
      category: categoryId,
      brand: brandId,
      shortDescription: 'Hygiene sealed final-sale earbuds',
      fullDescription: 'Non-returnable hygiene SKU.',
      pricing: {
        originalPrice: 1000,
        sellingPrice: 1000,
        costPrice: 500,
        minimumSellingPrice: 700,
        taxPercentage: 0,
        taxInclusive: true,
      },
      mainImage: {
        url: '/images/products/earbuds.svg',
        publicId: `m20-nr-${runTag}`,
        alt: 'Earbuds',
        width: 400,
        height: 400,
        order: 0,
      },
      stockCount: 15,
      status: 'active',
      publicationStatus: 'published',
      availability: 'in_stock',
    });
    nonReturnableProductId = nrProd._id;
  });

  afterAll(async () => {
    await Promise.all([
      SupportTicketModel.deleteMany({ customer: { $in: createdUserIds } }),
      ReturnRequestModel.deleteMany({ customer: { $in: createdUserIds } }),
      CancellationRequestModel.deleteMany({ customer: { $in: createdUserIds } }),
      RefundModel.deleteMany({ customer: { $in: createdUserIds } }),
      OrderModel.deleteMany({ user: { $in: createdUserIds } }),
      PaymentModel.deleteMany({ user: { $in: createdUserIds } }),
      CheckoutSessionModel.deleteMany({ user: { $in: createdUserIds } }),
      InventoryMovementModel.deleteMany({ product: { $in: [productId, nonReturnableProductId] } }),
      CouponRedemptionModel.deleteMany({ customer: { $in: createdUserIds } }),
      CouponModel.deleteMany({ code: { $regex: runTag.toUpperCase() } }),
      ReturnPolicyModel.deleteMany({ name: { $regex: runTag } }),
      InAppNotificationModel.deleteMany({ user: { $in: createdUserIds } }),
      AuthAuditLogModel.deleteMany({ actorUserId: { $in: createdUserIds } }),
      PaymentEventModel.deleteMany({ 'safePayloadMetadata.runTag': runTag }),
      ProductModel.deleteMany({ _id: { $in: [productId, nonReturnableProductId] } }),
      BrandModel.deleteMany({ _id: brandId }),
      CategoryModel.deleteMany({ _id: categoryId }),
      UserModel.deleteMany({ _id: { $in: createdUserIds } }),
    ]);
  });

  async function seedPaidOrder(options: {
    readonly customerId: string;
    readonly quantity: number;
    readonly itemNetPaidPaise: number;
    readonly shippingPaise?: number;
    readonly couponDiscountPaise?: number;
    readonly fulfillmentStatus: 'confirmed' | 'delivered' | 'shipped';
    readonly deliveredDaysAgo?: number;
    readonly targetProductId?: mongoose.Types.ObjectId;
    readonly targetSku?: string;
    readonly withCouponCode?: string;
  }) {
    const orderNumber = `ORD-M20-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const checkoutReference = `CHK-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const checkoutSessionId = new mongoose.Types.ObjectId();
    const shipPaise = options.shippingPaise ?? 0;
    const grandTotalPaise = options.itemNetPaidPaise + shipPaise;
    const providerPaymentId = `pay_m20_${crypto.randomBytes(5).toString('hex')}`;
    const prodId = options.targetProductId ?? productId;
    const sku = options.targetSku ?? `M20-HP-${runTag}`.toUpperCase();

    const payment = await PaymentModel.create({
      paymentReference: `PAY-M20-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      user: new mongoose.Types.ObjectId(options.customerId),
      checkoutSession: checkoutSessionId,
      checkoutReference,
      provider: 'razorpay',
      environment: 'test',
      providerOrderId: `order_rzp_${crypto.randomBytes(4).toString('hex')}`,
      providerPaymentId,
      idempotencyKey: `idem_pay_${crypto.randomBytes(6).toString('hex')}`,
      amountMinor: grandTotalPaise,
      currency: 'INR',
      status: 'captured',
      verificationStatus: 'verified',
      paidAt: new Date(),
    });

    const deliveredAt =
      options.fulfillmentStatus === 'delivered'
        ? new Date(Date.now() - (options.deliveredDaysAgo ?? 2) * 24 * 60 * 60 * 1000)
        : null;

    const orderItemId = new mongoose.Types.ObjectId();
    const order = await OrderModel.create({
      orderNumber,
      user: new mongoose.Types.ObjectId(options.customerId),
      checkoutSession: checkoutSessionId,
      checkoutReference,
      payment: payment._id,
      paymentReference: payment.paymentReference,
      providerPaymentId,
      source: 'web_checkout',
      idempotencyKey: `idem_ord_${crypto.randomBytes(6).toString('hex')}`,
      items: [
        {
          _id: orderItemId,
          product: prodId,
          productName: 'Module 20 Test Product',
          productSlug: 'mod20-product',
          sku,
          variantId: null,
          productImage: '/uploads/products/sample.jpg',
          selectedVariant: {},
          selectedSpecifications: [],
          quantity: options.quantity,
          originalUnitPricePaise: Math.round(options.itemNetPaidPaise / options.quantity),
          discountPerUnitPaise: 0,
          finalUnitPricePaise: Math.round(options.itemNetPaidPaise / options.quantity),
          discountPercentage: 0,
          taxRateBps: 0,
          taxPercentage: 0,
          taxInclusive: true,
          taxAmountPaise: 0,
          lineSubtotalPaise: options.itemNetPaidPaise + (options.couponDiscountPaise ?? 0),
          lineTotalPaise: options.itemNetPaidPaise + (options.couponDiscountPaise ?? 0),
        },
      ],
      shippingAddressSnapshot: {
        fullName: 'Customer Test',
        mobile: '9876543210',
        alternateMobile: null,
        email: 'cust@mod20.local',
        addressLine1: '100 Main Rd',
        addressLine2: 'Suite 4',
        landmark: null,
        city: 'Bengaluru',
        state: 'KA',
        postalCode: '560001',
        country: 'India',
        addressType: 'home',
      },
      billingAddressSnapshot: {
        fullName: 'Customer Test',
        mobile: '9876543210',
        alternateMobile: null,
        email: 'cust@mod20.local',
        addressLine1: '100 Main Rd',
        addressLine2: 'Suite 4',
        landmark: null,
        city: 'Bengaluru',
        state: 'KA',
        postalCode: '560001',
        country: 'India',
        addressType: 'home',
      },
      shippingMethod: 'standard',
      shippingOptionSnapshot: {
        code: 'standard',
        name: 'Standard Shipping',
        estimatedDeliveryWindow: '3-5 business days',
        isEstimateOnly: true,
        description: 'Standard delivery',
        chargePaise: shipPaise,
      },
      pricing: {
        subtotalPaise: options.itemNetPaidPaise + (options.couponDiscountPaise ?? 0),
        itemDiscountsPaise: 0,
        couponDiscountPaise: options.couponDiscountPaise ?? 0,
        automaticDiscountPaise: 0,
        cartLevelDiscountPaise: 0,
        shippingDiscountPaise: 0,
        originalShippingChargesPaise: shipPaise,
        netMerchandisePaise: options.itemNetPaidPaise,
        shippingChargesPaise: shipPaise,
        taxAmountPaise: 0,
        taxIncludedInPricesPaise: 0,
        exclusiveTaxPaise: 0,
        grandTotalPaise,
        currency: 'INR',
      },
      itemDiscountAllocations: [
        {
          itemId: orderItemId.toString(),
          productId: prodId.toString(),
          variantId: null,
          originalMerchandisePaise: options.itemNetPaidPaise + (options.couponDiscountPaise ?? 0),
          catalogProductDiscountPaise: 0,
          automaticDiscountPaise: 0,
          couponDiscountPaise: options.couponDiscountPaise ?? 0,
          totalPromotionDiscountPaise: options.couponDiscountPaise ?? 0,
          finalMerchandisePaise: options.itemNetPaidPaise,
          effectiveTaxPaise: 0,
          appliedCampaignIds: [],
          appliedCouponCodes: options.withCouponCode ? [options.withCouponCode] : [],
        },
      ],
      paymentSnapshot: {
        method: 'upi',
        provider: 'razorpay',
        providerOrderId: payment.providerOrderId,
        providerPaymentId,
        status: 'captured',
        verificationStatus: 'verified',
        paidAt: new Date(),
      },
      fulfillmentStatus: options.fulfillmentStatus,
      inventorySynced: true,
      confirmedAt: new Date(),
      deliveredAt,
    });

    return { order, orderItemId: orderItemId.toString(), payment };
  }

  beforeEach(async () => {
    await ProductModel.updateOne(
      { _id: productId },
      { $set: { stockCount: 20, availability: 'in_stock' } },
    );
  });

  it('1. Support Ticket lifecycle: validated upload, rejects forged exe, enforces ownership, hides internal notes, assigns/replies/closes/reopens', async () => {
    const exeAttempt = await customerA.agent
      .post('/api/v1/support/tickets')
      .set('X-CSRF-Token', customerA.csrfToken)
      .field('subject', 'Bad attachment check')
      .field('description', 'Uploading executable disguised as png should fail.')
      .field('category', 'order_issue')
      .attach('attachments', FAKE_EXE_BYTES, { filename: 'exploit.png', contentType: 'image/png' });
    expect(exeAttempt.status).toBe(400);

    const createRes = await customerA.agent
      .post('/api/v1/support/tickets')
      .set('X-CSRF-Token', customerA.csrfToken)
      .field('subject', 'Headphone cable frayed on arrival')
      .field('description', 'Received the headphone box with a damaged braided cable inside.')
      .field('category', 'damaged_product')
      .field('priority', 'high')
      .attach('attachments', VALID_PNG_BYTES, { filename: 'damage.png', contentType: 'image/png' });

    expect(createRes.status).toBe(201);
    const ticket = asEnvelope<{ readonly ticket: SupportTicketCustomerDto }>(createRes.body).data
      .ticket;
    expect(ticket.ticketNumber).toMatch(/^TKT-/);
    expect(ticket.attachments.length).toBe(1);

    const attUrl = ticket.attachments[0]!.accessUrl;
    const otherTicketRes = await customerB.agent.get(`/api/v1/support/tickets/${ticket.id}`);
    expect(otherTicketRes.status).toBe(404);
    const otherAttRes = await customerB.agent.get(attUrl);
    expect(otherAttRes.status).toBe(404);

    const ownerAttRes = await customerA.agent.get(attUrl);
    expect(ownerAttRes.status).toBe(200);
    expect(ownerAttRes.headers['x-content-type-options']).toBe('nosniff');

    const unauthAdminRes = await customerA.agent.get('/api/v1/admin/support/tickets');
    expect(unauthAdminRes.status).toBe(403);

    const assignRes = await supportAgent.agent
      .patch(`/api/v1/admin/support/tickets/${ticket.id}/assign`)
      .set('X-CSRF-Token', supportAgent.csrfToken)
      .send({ assignedAgentId: supportAgent.userId });
    expect(assignRes.status).toBe(200);
    expect(
      asEnvelope<{ readonly ticket: SupportTicketAdminDto }>(assignRes.body).data.ticket
        .assignedAgentId,
    ).toBe(supportAgent.userId);

    const noteRes = await supportAgent.agent
      .post(`/api/v1/admin/support/tickets/${ticket.id}/internal-notes`)
      .set('X-CSRF-Token', supportAgent.csrfToken)
      .send({ note: 'SECRET_STAFF_NOTE: verify batch serial before issuing return.' });
    expect(noteRes.status).toBe(201);
    expect(
      asEnvelope<{ readonly ticket: SupportTicketAdminDto }>(noteRes.body).data.ticket.internalNotes
        .length,
    ).toBe(1);

    const replyRes = await supportAgent.agent
      .post(`/api/v1/admin/support/tickets/${ticket.id}/messages`)
      .set('X-CSRF-Token', supportAgent.csrfToken)
      .send({ message: 'We have reviewed your photo and approved priority assistance.' });
    expect(replyRes.status).toBe(200);
    expect(
      asEnvelope<{ readonly ticket: SupportTicketAdminDto }>(replyRes.body).data.ticket.status,
    ).toBe('waiting_for_customer');

    const custView = await customerA.agent.get(`/api/v1/support/tickets/${ticket.id}`);
    expect(custView.status).toBe(200);
    const custTicket = asEnvelope<{ readonly ticket: SupportTicketCustomerDto }>(custView.body).data
      .ticket;
    expect((custTicket as { internalNotes?: unknown }).internalNotes).toBeUndefined();
    expect(JSON.stringify(custTicket)).not.toContain('SECRET_STAFF_NOTE');

    const notifs = await customerA.agent.get('/api/v1/users/me/notifications');
    expect(notifs.status).toBe(200);
    const notifBody = asEnvelope<{ readonly items: ReadonlyArray<{ readonly eventType: string }> }>(
      notifs.body,
    );
    expect(notifBody.data.items.some((n) => n.eventType === 'support_agent_replied')).toBe(true);

    const resolveRes = await supportAgent.agent
      .patch(`/api/v1/admin/support/tickets/${ticket.id}/status`)
      .set('X-CSRF-Token', supportAgent.csrfToken)
      .send({ status: 'resolved', resolutionSummary: 'Replacement dispatch approved.' });
    expect(resolveRes.status).toBe(200);

    const closeRes = await customerA.agent
      .patch(`/api/v1/support/tickets/${ticket.id}/close`)
      .set('X-CSRF-Token', customerA.csrfToken)
      .send({});
    expect(closeRes.status).toBe(200);
    expect(
      asEnvelope<{ readonly ticket: SupportTicketCustomerDto }>(closeRes.body).data.ticket.status,
    ).toBe('closed');

    const reopenRes = await customerA.agent
      .patch(`/api/v1/support/tickets/${ticket.id}/reopen`)
      .set('X-CSRF-Token', customerA.csrfToken)
      .send({});
    expect(reopenRes.status).toBe(200);
    expect(
      asEnvelope<{ readonly ticket: SupportTicketCustomerDto }>(reopenRes.body).data.ticket.status,
    ).toBe('open');
  });

  it('2. Return Policies, Expiry, Non-Returnable exclusion, Concurrency Guard & Idempotent Inspection Restocking', async () => {
    const policyRes = await adminUser.agent
      .post('/api/v1/admin/returns/policies')
      .set('X-CSRF-Token', adminUser.csrfToken)
      .send({
        name: `M20 Custom Policy ${runTag}`,
        isDefault: true,
        isActive: true,
        priority: 100,
        returnWindowDays: 7,
        nonReturnableProductIds: [nonReturnableProductId.toString()],
        allowOpenedProducts: true,
        allowPartialReturns: true,
        returnShippingPayer: 'conditional_seller_on_defect',
      });
    expect(policyRes.status).toBe(201);

    const expiredSeed = await seedPaidOrder({
      customerId: customerA.userId,
      quantity: 1,
      itemNetPaidPaise: 150000,
      fulfillmentStatus: 'delivered',
      deliveredDaysAgo: 20,
    });
    const expiredElig = await customerA.agent.get(
      `/api/v1/users/me/return-eligibility/${expiredSeed.order._id.toString()}`,
    );
    expect(expiredElig.status).toBe(200);
    expect(
      asEnvelope<{ readonly eligibility: OrderReturnEligibilityDto }>(expiredElig.body).data
        .eligibility.eligible,
    ).toBe(false);

    const nrSeed = await seedPaidOrder({
      customerId: customerA.userId,
      quantity: 1,
      itemNetPaidPaise: 100000,
      fulfillmentStatus: 'delivered',
      deliveredDaysAgo: 1,
      targetProductId: nonReturnableProductId,
      targetSku: `M20-NR-${runTag}`.toUpperCase(),
    });
    const nrSubmit = await customerA.agent
      .post('/api/v1/returns')
      .set('X-CSRF-Token', customerA.csrfToken)
      .send({
        orderId: nrSeed.order._id.toString(),
        items: [{ orderItemId: nrSeed.orderItemId, quantity: 1 }],
        reasonCode: 'changed_mind',
        detailedExplanation: 'Trying to return a non-returnable SKU',
        productCondition: 'unopened',
      });
    expect(nrSubmit.status).toBe(409);

    const validSeed = await seedPaidOrder({
      customerId: customerA.userId,
      quantity: 2,
      itemNetPaidPaise: 300000,
      fulfillmentStatus: 'delivered',
      deliveredDaysAgo: 2,
    });

    const partialRes = await customerA.agent
      .post('/api/v1/returns')
      .set('X-CSRF-Token', customerA.csrfToken)
      .field('orderId', validSeed.order._id.toString())
      .field('items', JSON.stringify([{ orderItemId: validSeed.orderItemId, quantity: 1 }]))
      .field('reasonCode', 'defective_or_not_working')
      .field('detailedExplanation', 'One unit audio crackles intermittently.')
      .field('productCondition', 'defective')
      .attach('evidence', VALID_PNG_BYTES, { filename: 'defect.png', contentType: 'image/png' });
    expect(partialRes.status).toBe(201);
    const firstRet = asEnvelope<{ readonly returnRequest: ReturnRequestCustomerDto }>(
      partialRes.body,
    ).data.returnRequest;
    expect(firstRet.estimatedRefundPaise).toBe(150000);
    expect(firstRet.policySnapshot.returnWindowDays).toBe(7);

    const [conc1, conc2] = await Promise.all([
      customerA.agent
        .post('/api/v1/returns')
        .set('X-CSRF-Token', customerA.csrfToken)
        .field('orderId', validSeed.order._id.toString())
        .field('items', JSON.stringify([{ orderItemId: validSeed.orderItemId, quantity: 1 }]))
        .field('reasonCode', 'quality_not_as_expected')
        .field('detailedExplanation', 'Concurrent return request A for second unit.')
        .field('productCondition', 'opened_unused'),
      customerA.agent
        .post('/api/v1/returns')
        .set('X-CSRF-Token', customerA.csrfToken)
        .field('orderId', validSeed.order._id.toString())
        .field('items', JSON.stringify([{ orderItemId: validSeed.orderItemId, quantity: 1 }]))
        .field('reasonCode', 'quality_not_as_expected')
        .field('detailedExplanation', 'Concurrent return request B for second unit.')
        .field('productCondition', 'opened_unused'),
    ]);
    const concStatuses = [conc1.status, conc2.status].sort((a, b) => a - b);
    expect(concStatuses).toEqual([201, 409]);

    const approveRes = await adminUser.agent
      .patch(`/api/v1/admin/returns/${firstRet.id}/approve`)
      .set('X-CSRF-Token', adminUser.csrfToken)
      .send({ notes: 'Approved for pickup and inspection' });
    expect(approveRes.status).toBe(200);

    await adminUser.agent
      .patch(`/api/v1/admin/returns/${firstRet.id}/status`)
      .set('X-CSRF-Token', adminUser.csrfToken)
      .send({ status: 'received', reason: 'Package arrived at warehouse' });

    const beforeProd = await ProductModel.findById(productId).select('stockCount').lean();
    const inspectRes = await adminUser.agent
      .post(`/api/v1/admin/returns/${firstRet.id}/inspection`)
      .set('X-CSRF-Token', adminUser.csrfToken)
      .send({
        overallResult: 'passed',
        notes: 'Verified unit sealed accessories intact.',
        itemResults: [
          {
            orderItemId: validSeed.orderItemId,
            quantityReceived: 1,
            condition: 'good',
            passed: true,
            restockable: true,
            restockQuantity: 1,
            notes: 'Safe to restock',
          },
        ],
      });
    expect(inspectRes.status).toBe(200);
    const inspectedRet = asEnvelope<{ readonly returnRequest: ReturnRequestAdminDto }>(
      inspectRes.body,
    ).data.returnRequest;
    expect(inspectedRet.status).toBe('inspection_passed');
    expect(inspectedRet.inspection!.inventoryRestocked).toBe(true);

    const afterProd = await ProductModel.findById(productId).select('stockCount').lean();
    expect(afterProd!.stockCount).toBe(beforeProd!.stockCount + 1);
  });

  it('3. Order Cancellations (eligible, shipped-ineligible, partial cancellation, idempotent stock restoration)', async () => {
    const shippedSeed = await seedPaidOrder({
      customerId: customerA.userId,
      quantity: 1,
      itemNetPaidPaise: 150000,
      fulfillmentStatus: 'shipped',
    });
    const shippedCancelRes = await customerA.agent
      .post(`/api/v1/orders/${shippedSeed.order._id.toString()}/cancellation-requests`)
      .set('X-CSRF-Token', customerA.csrfToken)
      .send({ reason: 'Changed my mind too late' });
    expect(shippedCancelRes.status).toBe(409);

    const cancelSeed = await seedPaidOrder({
      customerId: customerA.userId,
      quantity: 2,
      itemNetPaidPaise: 240000,
      fulfillmentStatus: 'confirmed',
    });
    const reqCancelRes = await customerA.agent
      .post(`/api/v1/orders/${cancelSeed.order._id.toString()}/cancellation-requests`)
      .set('X-CSRF-Token', customerA.csrfToken)
      .send({
        reason: 'Only need 1 unit instead of 2',
        items: [{ orderItemId: cancelSeed.orderItemId, quantity: 1 }],
      });
    expect(reqCancelRes.status).toBe(201);
    const cancellationReq = asEnvelope<{ readonly cancellationRequest: CancellationRequestDto }>(
      reqCancelRes.body,
    ).data.cancellationRequest;
    expect(cancellationReq.cancellationType).toBe('partial');

    const beforeStock = (await ProductModel.findById(productId).select('stockCount').lean())!
      .stockCount;

    const approveRes = await adminUser.agent
      .patch(`/api/v1/admin/cancellations/${cancellationReq.id}/approve`)
      .set('X-CSRF-Token', adminUser.csrfToken)
      .send({ reason: 'Approved before warehouse pack' });
    expect(approveRes.status).toBe(200);
    const approvedCan = asEnvelope<{ readonly cancellationRequest: CancellationRequestDto }>(
      approveRes.body,
    ).data.cancellationRequest;
    expect(approvedCan.status).toBe('approved');
    expect(approvedCan.inventoryRestored).toBe(true);

    const replayRes = await cancellationService.approveCancellation(
      cancellationReq.id,
      'Duplicate replay',
      {
        id: adminUser.userId,
        roles: ['admin'],
        permissions: ['cancellations:review'],
        emailVerified: true,
        accountStatus: 'active',
      },
      { headers: {} } as never,
    );
    expect(replayRes.status).toBe('approved');

    const afterStock = (await ProductModel.findById(productId).select('stockCount').lean())!
      .stockCount;
    expect(afterStock).toBe(beforeStock + 1);
  });

  it('4. Refund Engine, Balance Cap, RBAC Guard, Mocked Gateway Retry, Verified/Deduplicated Webhooks & Coupon Policy', async () => {
    const couponCode = `M20CPN${runTag}`.toUpperCase();
    const coupon = await CouponModel.create({
      code: couponCode,
      name: `M20 Coupon ${runTag}`,
      discountType: 'fixed_amount',
      discountValue: 600,
      startsAt: new Date(Date.now() - 3600_000),
      expiresAt: new Date(Date.now() + 86400_000),
      totalUsageLimit: 10,
      currentUsageCount: 1,
      status: 'active',
    });

    const refundSeed = await seedPaidOrder({
      customerId: customerA.userId,
      quantity: 2,
      itemNetPaidPaise: 240000,
      couponDiscountPaise: 60000,
      fulfillmentStatus: 'delivered',
      deliveredDaysAgo: 1,
      withCouponCode: couponCode,
    });

    await CouponRedemptionModel.create({
      coupon: coupon._id,
      customer: new mongoose.Types.ObjectId(customerA.userId),
      checkoutSession: refundSeed.order.checkoutSession,
      payment: refundSeed.payment._id,
      order: refundSeed.order._id,
      couponCodeSnapshot: couponCode,
      discountAmountPaise: 60000,
      shippingDiscountPaise: 0,
      status: 'confirmed',
      idempotencyKey: `redeem_m20_${runTag}`,
      reservedAt: new Date(),
      confirmedAt: new Date(),
    });

    const supportInitRes = await supportAgent.agent
      .post('/api/v1/admin/refunds')
      .set('X-CSRF-Token', supportAgent.csrfToken)
      .send({
        orderId: refundSeed.order._id.toString(),
        reason: 'Unauthorized support refund check',
      });
    expect(supportInitRes.status).toBe(403);

    const adminActor = {
      id: adminUser.userId,
      roles: ['admin'] as const,
      permissions: ['refunds:create' as const, 'refunds:retry' as const],
      emailVerified: true,
      accountStatus: 'active' as const,
    };

    await expect(
      refundService.initiateRefund({
        orderId: refundSeed.order._id.toString(),
        overrideAmountPaise: 300000,
        reason: 'Over-refund manipulation attempt',
        actor: adminActor,
        providerOverride: makeMockProvider({ refundStatus: 'processed' }),
      }),
    ).rejects.toThrow(/exceeds remaining refundable balance/i);

    const failedRefund = await refundService.initiateRefund({
      orderId: refundSeed.order._id.toString(),
      overrideAmountPaise: 120000,
      reason: 'Partial refund attempt 1',
      idempotencyKey: `rfd_part1_${runTag}`,
      actor: adminActor,
      providerOverride: makeMockProvider({ refundStatus: 'failed', shouldThrow: true }),
    });
    expect(failedRefund.status).toBe('failed');

    const couponAfterFail = await CouponModel.findById(coupon._id)
      .select('currentUsageCount')
      .lean();
    expect(couponAfterFail!.currentUsageCount).toBe(1);

    const retriedRefund = await refundService.retryRefund(
      failedRefund.id,
      adminActor,
      undefined,
      makeMockProvider({ refundStatus: 'processed' }),
    );
    expect(retriedRefund.status).toBe('succeeded');
    expect(retriedRefund.retryCount).toBe(1);

    const custRefundsRes = await customerA.agent.get('/api/v1/users/me/refunds');
    expect(custRefundsRes.status).toBe(200);
    const custRefundsBody = asEnvelope<{ readonly refunds: readonly RefundDto[] }>(
      custRefundsRes.body,
    );
    expect(custRefundsBody.data.refunds.some((r) => r.id === retriedRefund.id)).toBe(true);
    const custBRefund = await customerB.agent.get(`/api/v1/refunds/${retriedRefund.id}`);
    expect(custBRefund.status).toBe(404);

    const pendingRefund = await refundService.initiateRefund({
      orderId: refundSeed.order._id.toString(),
      overrideAmountPaise: 120000,
      reason: 'Remaining balance async refund',
      idempotencyKey: `rfd_part2_${runTag}`,
      actor: adminActor,
      providerOverride: makeMockProvider({ refundStatus: 'pending' }),
    });
    expect(pendingRefund.status).toBe('processing');

    const webhookBody = JSON.stringify({
      event: 'refund.processed',
      payload: {
        refund: {
          entity: {
            id: pendingRefund.providerRefundId,
            payment_id: refundSeed.payment.providerPaymentId,
            amount: 120000,
            status: 'processed',
          },
        },
      },
    });

    const forgedRes = await request(app)
      .post('/api/v1/webhooks/refunds/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', 'forged_bad_signature')
      .set('x-razorpay-event-id', `evt_m20_forged_${runTag}`)
      .send(webhookBody);
    expect([400, 401]).toContain(forgedRes.status);

    const mockProv = makeMockProvider({ refundStatus: 'processed' });
    const validSig = envConfig.razorpayWebhookSecret
      ? crypto
          .createHmac('sha256', envConfig.razorpayWebhookSecret)
          .update(webhookBody)
          .digest('hex')
      : 'valid_test_sig';

    const whResult1 = await refundService.processDedicatedRefundWebhook({
      providerName: 'razorpay',
      rawBody: Buffer.from(webhookBody, 'utf8'),
      signatureHeader: validSig,
      eventIdHeader: `evt_m20_ok_${runTag}`,
      providerOverride: mockProv,
    });
    expect(whResult1.acknowledged).toBe(true);
    expect(whResult1.duplicate).toBe(false);

    const whResult2 = await refundService.processDedicatedRefundWebhook({
      providerName: 'razorpay',
      rawBody: Buffer.from(webhookBody, 'utf8'),
      signatureHeader: validSig,
      eventIdHeader: `evt_m20_ok_${runTag}`,
      providerOverride: mockProv,
    });
    expect(whResult2.duplicate).toBe(true);

    const lateCreatedBody = JSON.stringify({
      event: 'refund.created',
      payload: {
        refund: {
          entity: {
            id: pendingRefund.providerRefundId,
            payment_id: refundSeed.payment.providerPaymentId,
            amount: 120000,
            status: 'pending',
          },
        },
      },
    });
    const lateSig = envConfig.razorpayWebhookSecret
      ? crypto
          .createHmac('sha256', envConfig.razorpayWebhookSecret)
          .update(lateCreatedBody)
          .digest('hex')
      : 'valid_test_sig';
    await refundService.processDedicatedRefundWebhook({
      providerName: 'razorpay',
      rawBody: Buffer.from(lateCreatedBody, 'utf8'),
      signatureHeader: lateSig,
      eventIdHeader: `evt_m20_late_${runTag}`,
      providerOverride: mockProv,
    });

    const settled = await RefundModel.findById(pendingRefund.id).lean();
    expect(settled!.status).toBe('succeeded');

    const finalCoupon = await CouponModel.findById(coupon._id).select('currentUsageCount').lean();
    expect(finalCoupon!.currentUsageCount).toBe(1);
  });
});
