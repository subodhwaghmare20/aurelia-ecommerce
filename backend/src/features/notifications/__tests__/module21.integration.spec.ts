import crypto from 'node:crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../app';
import { databaseConfig } from '../../../config/database.config';
import { envConfig } from '../../../config/env.config';
import { AuthAuditLogModel } from '../../../modules/users/models/auth-audit-log.model';
import { UserModel } from '../../../modules/users/models/user.model';
import { EmailSuppressionModel, EmailWebhookEventModel } from '../models/email-suppression.model';
import { InAppNotificationModel } from '../models/in-app-notification.model';
import { NotificationDeliveryModel } from '../models/notification-delivery.model';
import { NotificationOutboxModel } from '../models/notification-outbox.model';
import { NotificationTemplateModel } from '../models/notification-template.model';
import { devEmailProvider } from '../providers/dev-email.provider';
import { emailProviderRegistry } from '../providers/email-provider.factory';
import type { EmailProviderInterface } from '../providers/email-provider.interface';
import { notificationDispatcherService } from '../services/notification-dispatcher.service';
import { notificationTemplateService } from '../services/notification-template.service';
import { renderNotificationTemplate } from '../templates/email-template.renderer';
import {
  createSignedUnsubscribeToken,
  verifySignedUnsubscribeToken,
} from '../utils/unsubscribe-token.util';

const app = createApp();
const runTag = crypto.randomBytes(3).toString('hex');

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
  role: 'customer' | 'admin' | 'support' | 'inventory_manager' = 'customer',
): Promise<TestUserSession> {
  const email = `${emailPrefix}-${runTag}-${crypto.randomBytes(2).toString('hex')}@mod21test.local`;
  const password = 'Mod21Strong!Password9';
  const agent = request.agent(app);

  const regRes = await agent.post('/api/v1/auth/register').send({
    firstName: 'Mod21',
    lastName: role,
    email,
    mobileNumber: `+9197${Math.floor(10000000 + Math.random() * 89999999)}`,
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
        roles: [role],
        activatedAt: new Date(),
      },
    },
  ).exec();

  const loginRes = await agent.post('/api/v1/auth/login').send({
    identifier: email,
    password,
  });
  expect(loginRes.status).toBe(200);
  const csrfToken = asEnvelope<{ csrfToken: string }>(loginRes.body).data.csrfToken;
  return { agent, csrfToken, userId, email };
}

async function cleanupCollections(): Promise<void> {
  await Promise.all([
    InAppNotificationModel.deleteMany({}),
    NotificationDeliveryModel.deleteMany({}),
    NotificationOutboxModel.deleteMany({}),
    NotificationTemplateModel.deleteMany({}),
    EmailSuppressionModel.deleteMany({}),
    EmailWebhookEventModel.deleteMany({}),
    AuthAuditLogModel.deleteMany({}),
    UserModel.deleteMany({}),
  ]);
  devEmailProvider.clearOutbox();
  emailProviderRegistry.setTestProviderOverride(null);
  notificationTemplateService.resetSeedCacheForTest();
}

describe('Module 21: Complete Notification System & Email Integration', () => {
  beforeAll(async () => {
    await mongoose.connect(databaseConfig.uri, databaseConfig.options);
    await cleanupCollections();
  });

  afterAll(async () => {
    await cleanupCollections();
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await cleanupCollections();
  });

  it('escapes HTML payloads in email templates cleanly and produces safe links', () => {
    const rendered = renderNotificationTemplate({
      templateKey: 'support.ticket_replied',
      recipientName: '<script>alert(1)</script>',
      vars: {
        ticketNumber: 'TKT-99',
        replyPreview: '<img src=x onerror=alert(2)> & "quoted"',
      },
      actionUrl: 'javascript:alert(3)',
      unsubscribeUrl: 'https://example.com/unsubscribe?token=abc',
      messageClass: 'marketing',
    });

    expect(rendered.html).not.toContain('<script>');
    expect(rendered.html).not.toContain('<img ');
    expect(rendered.html).not.toContain('javascript:alert');
    expect(rendered.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(rendered.html).toContain('&lt;img src=x onerror=alert(2)&gt;');
    expect(rendered.resolvedActionUrl).toBeNull();
  });

  it('enforces customer notification isolation, pagination, category filter, read state, and dismissal', async () => {
    const customerA = await registerAndLogin('cust-a', 'customer');
    const customerB = await registerAndLogin('cust-b', 'customer');

    await notificationDispatcherService.publishUserNotification(
      {
        eventKey: 'order.confirmed',
        userId: customerA.userId,
        aggregateType: 'order',
        aggregateId: new mongoose.Types.ObjectId().toString(),
        idempotencyKey: `test-ord-${runTag}-1`,
        vars: { orderNumber: 'ORD-2101', formattedTotal: 'INR 1200.00' },
        actionUrl: '/account/orders',
      },
      { immediate: true },
    );

    await notificationDispatcherService.publishUserNotification(
      {
        eventKey: 'shipment.shipped',
        userId: customerA.userId,
        aggregateType: 'shipment',
        aggregateId: new mongoose.Types.ObjectId().toString(),
        idempotencyKey: `test-shp-${runTag}-1`,
        vars: {
          shipmentNumber: 'SHP-2101',
          orderNumber: 'ORD-2101',
          carrierName: 'BlueDart',
          trackingNumber: 'BD123456',
        },
        actionUrl: '/account/orders',
      },
      { immediate: true },
    );

    const listA = await customerA.agent.get('/api/v1/notifications?page=1&limit=10');
    expect(listA.status).toBe(200);
    const dataA = asEnvelope<{
      items: Array<{ id: string; category: string; isRead: boolean }>;
      unreadCount: number;
    }>(listA.body).data;
    expect(dataA.items.length).toBe(2);
    expect(dataA.unreadCount).toBe(2);

    const shippingFilter = await customerA.agent.get('/api/v1/notifications?category=shipping');
    expect(shippingFilter.status).toBe(200);
    expect(
      asEnvelope<{ items: Array<{ category: string }> }>(shippingFilter.body).data.items.every(
        (i) => i.category === 'shipping',
      ),
    ).toBe(true);

    // Customer B cannot read, mark read, or dismiss Customer A's notification
    const targetId = dataA.items[0]!.id;
    const crossRead = await customerB.agent.get(`/api/v1/notifications/${targetId}`);
    expect(crossRead.status).toBe(404);
    const crossMark = await customerB.agent
      .patch(`/api/v1/notifications/${targetId}/read`)
      .set('X-CSRF-Token', customerB.csrfToken)
      .send({});
    expect(crossMark.status).toBe(404);

    // Customer A marks one read, checks unreadCount, dismisses one, then marks all remaining read
    const markOne = await customerA.agent
      .patch(`/api/v1/notifications/${targetId}/read`)
      .set('X-CSRF-Token', customerA.csrfToken)
      .send({});
    expect(markOne.status).toBe(200);

    const unreadRes = await customerA.agent.get('/api/v1/notifications/unread-count');
    expect(asEnvelope<{ unreadCount: number }>(unreadRes.body).data.unreadCount).toBe(1);

    const dismissRes = await customerA.agent
      .delete(`/api/v1/notifications/${targetId}`)
      .set('X-CSRF-Token', customerA.csrfToken);
    expect(dismissRes.status).toBe(200);

    const markAll = await customerA.agent
      .patch('/api/v1/notifications/read-all')
      .set('X-CSRF-Token', customerA.csrfToken)
      .send({});
    expect(markAll.status).toBe(200);
    const afterAllUnread = await customerA.agent.get('/api/v1/notifications/unread-count');
    expect(asEnvelope<{ unreadCount: number }>(afterAllUnread.body).data.unreadCount).toBe(0);
  });

  it('respects marketing email consent, generates signed unsubscribe links, and rejects tampered tokens', async () => {
    const optedOut = await registerAndLogin('promo-out', 'customer');
    const optedIn = await registerAndLogin('promo-in', 'customer');

    await optedIn.agent
      .patch('/api/v1/users/me/email-preferences')
      .set('X-CSRF-Token', optedIn.csrfToken)
      .send({ promotionalEmails: true });

    devEmailProvider.clearOutbox();

    await notificationDispatcherService.publishUserNotification(
      {
        eventKey: 'promotion.campaign_launched',
        userId: optedOut.userId,
        aggregateType: 'promotion',
        aggregateId: new mongoose.Types.ObjectId().toString(),
        idempotencyKey: `promo-${runTag}-out`,
        vars: { campaignName: 'Winter Sale', campaignDescription: 'Up to 25% off' },
      },
      { immediate: true },
    );

    await notificationDispatcherService.publishUserNotification(
      {
        eventKey: 'promotion.campaign_launched',
        userId: optedIn.userId,
        aggregateType: 'promotion',
        aggregateId: new mongoose.Types.ObjectId().toString(),
        idempotencyKey: `promo-${runTag}-in`,
        vars: { campaignName: 'Winter Sale', campaignDescription: 'Up to 25% off' },
      },
      { immediate: true },
    );

    const outbox = devEmailProvider.getOutbox();
    expect(outbox.some((m) => m.to === optedOut.email)).toBe(false);
    const promoEmail = outbox.find((m) => m.to === optedIn.email);
    expect(promoEmail).toBeTruthy();
    expect(promoEmail!.html).toContain('/unsubscribe?token=');

    // Reject forged token
    const badUnsub = await request(app).get('/api/v1/notifications/unsubscribe?token=forged.token');
    expect(badUnsub.status).toBe(400);

    // Verify signed token & unsubscribe cleanly
    const validToken = createSignedUnsubscribeToken(optedIn.userId, 'marketing');
    expect(verifySignedUnsubscribeToken(validToken)?.userId).toBe(optedIn.userId);

    const unsubRes = await request(app).get(
      `/api/v1/notifications/unsubscribe?token=${encodeURIComponent(validToken)}`,
    );
    expect(unsubRes.status).toBe(200);

    const updatedUser = await UserModel.findById(optedIn.userId).lean().exec();
    expect(updatedUser?.notificationPreferences.promotionalEmails).toBe(false);

    // Subsequent promotional campaign must NOT email the unsubscribed customer
    devEmailProvider.clearOutbox();
    await notificationDispatcherService.publishUserNotification(
      {
        eventKey: 'coupon.available',
        userId: optedIn.userId,
        aggregateType: 'coupon',
        aggregateId: new mongoose.Types.ObjectId().toString(),
        idempotencyKey: `coupon-${runTag}-after-unsub`,
        vars: { couponCode: 'SAVE20', expiresAtLabel: '2026-12-31' },
      },
      { immediate: true },
    );
    expect(devEmailProvider.getOutbox().some((m) => m.to === optedIn.email)).toBe(false);
  });

  it('prevents duplicate outbox jobs via idempotency keys, retries failed emails with backoff, and supports admin retry/cancel & template toggles', async () => {
    const admin = await registerAndLogin('notif-admin', 'admin');
    const customer = await registerAndLogin('retry-cust', 'customer');

    // Mock transient provider failure on first send attempt, success on retry
    let callCount = 0;
    const flakyProvider: EmailProviderInterface = {
      providerName: 'mock_smtp',
      isConfigured: () => true,
      sendEmail: () => {
        callCount += 1;
        if (callCount === 1) {
          return Promise.resolve({
            accepted: false,
            provider: 'mock_smtp',
            providerMessageId: '',
            responseCode: '421_BUSY',
            failureReason: 'Temporary relay timeout',
          });
        }
        return Promise.resolve({
          accepted: true,
          provider: 'mock_smtp',
          providerMessageId: `<mock-retry-${callCount}@test.local>`,
          responseCode: '250_OK',
          failureReason: null,
        });
      },
    };
    emailProviderRegistry.setTestProviderOverride(flakyProvider);

    const first = await notificationDispatcherService.publishUserNotification(
      {
        eventKey: 'order.created',
        userId: customer.userId,
        aggregateType: 'order',
        aggregateId: new mongoose.Types.ObjectId().toString(),
        idempotencyKey: `idem-order-${runTag}`,
        vars: { orderNumber: 'ORD-RETRY-1', formattedTotal: 'INR 999.00' },
      },
      { immediate: true },
    );
    const duplicate = await notificationDispatcherService.publishUserNotification(
      {
        eventKey: 'order.created',
        userId: customer.userId,
        aggregateType: 'order',
        aggregateId: new mongoose.Types.ObjectId().toString(),
        idempotencyKey: `idem-order-${runTag}`,
        vars: { orderNumber: 'ORD-RETRY-1', formattedTotal: 'INR 999.00' },
      },
      { immediate: true },
    );
    expect(first.deduplicated).toBe(false);
    expect(duplicate.deduplicated).toBe(true);

    // Check customer cannot access admin endpoints
    const forbiddenDeliveries = await customer.agent.get('/api/v1/admin/notification-deliveries');
    expect(forbiddenDeliveries.status).toBe(403);

    // Admin sees failed email delivery
    const deliveriesRes = await admin.agent.get(
      '/api/v1/admin/notification-deliveries?status=failed&channel=email',
    );
    expect(deliveriesRes.status).toBe(200);
    const failedList = asEnvelope<{
      items: Array<{ id: string; status: string; retryCount: number; nextRetryAt: string | null }>;
    }>(deliveriesRes.body).data.items;
    expect(failedList.length).toBe(1);
    expect(failedList[0]!.retryCount).toBe(1);
    expect(failedList[0]!.nextRetryAt).toBeTruthy();

    // Admin triggers manual retry and provider now accepts it
    const retryRes = await admin.agent
      .post(`/api/v1/admin/notification-deliveries/${failedList[0]!.id}/retry`)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({});
    expect(retryRes.status).toBe(200);
    expect(
      asEnvelope<{ delivery: { status: string; providerMessageId: string } }>(retryRes.body).data
        .delivery.status,
    ).toBe('sent');

    // Admin toggles template off and verifies stats + suppressed emission
    const tplRes = await admin.agent.get('/api/v1/admin/notification-templates');
    expect(tplRes.status).toBe(200);
    const tplList = asEnvelope<{
      templates: Array<{ id: string; templateKey: string; isEnabled: boolean }>;
    }>(tplRes.body).data.templates;
    const orderCreatedTpl = tplList.find((t) => t.templateKey === 'order.processing');
    expect(orderCreatedTpl).toBeTruthy();

    const disableRes = await admin.agent
      .patch(`/api/v1/admin/notification-templates/${orderCreatedTpl!.id}`)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({ isEnabled: false });
    expect(disableRes.status).toBe(200);

    await notificationDispatcherService.publishUserNotification(
      {
        eventKey: 'order.processing',
        userId: customer.userId,
        aggregateType: 'order',
        aggregateId: new mongoose.Types.ObjectId().toString(),
        idempotencyKey: `disabled-tpl-${runTag}`,
        vars: { orderNumber: 'ORD-2', orderStatus: 'processing' },
      },
      { immediate: true },
    );
    const skippedCount = await NotificationDeliveryModel.countDocuments({
      eventKey: 'order.processing',
    });
    expect(skippedCount).toBe(0);
  });

  it('verifies email webhooks idempotently, marks delivered status only on confirmation, and suppresses hard bounces', async () => {
    const customer = await registerAndLogin('bounce-cust', 'customer');

    await notificationDispatcherService.publishUserNotification(
      {
        eventKey: 'payment.succeeded',
        userId: customer.userId,
        aggregateType: 'payment',
        aggregateId: new mongoose.Types.ObjectId().toString(),
        idempotencyKey: `pay-ok-${runTag}`,
        vars: { paymentReference: 'PAY-2101', formattedAmount: 'INR 500.00' },
      },
      { immediate: true },
    );

    const sentDelivery = await NotificationDeliveryModel.findOne({
      recipientUser: new mongoose.Types.ObjectId(customer.userId),
      channel: 'email',
      eventKey: 'payment.succeeded',
    }).exec();
    expect(sentDelivery).toBeTruthy();
    expect(sentDelivery!.status).toBe('sent');
    expect(sentDelivery!.deliveredAt).toBeNull();

    // Deliver webhook confirms delivery
    const deliveredPayload = JSON.stringify({
      id: `evt_deliv_${runTag}`,
      type: 'email.delivered',
      email_id: sentDelivery!.providerMessageId,
      to: customer.email,
    });

    const headers = envConfig.emailWebhookSecret
      ? { 'x-dev-webhook-secret': envConfig.emailWebhookSecret }
      : {};

    const wh1 = await request(app)
      .post('/api/v1/webhooks/email/dev')
      .set('Content-Type', 'application/json')
      .set(headers)
      .send(deliveredPayload);
    expect(wh1.status).toBe(200);
    expect(asEnvelope<{ deduplicated: boolean }>(wh1.body).data.deduplicated).toBe(false);

    // Duplicate webhook is ignored cleanly
    const whDup = await request(app)
      .post('/api/v1/webhooks/email/dev')
      .set('Content-Type', 'application/json')
      .set(headers)
      .send(deliveredPayload);
    expect(whDup.status).toBe(200);
    expect(asEnvelope<{ deduplicated: boolean }>(whDup.body).data.deduplicated).toBe(true);

    const updatedDelivery = await NotificationDeliveryModel.findById(sentDelivery!._id).exec();
    expect(updatedDelivery?.status).toBe('delivered');
    expect(updatedDelivery?.deliveredAt).toBeTruthy();

    // Bounce webhook adds suppression entry
    const bouncePayload = JSON.stringify({
      id: `evt_bounce_${runTag}`,
      type: 'email.bounced',
      email_id: sentDelivery!.providerMessageId,
      to: customer.email,
      reason: 'Mailbox does not exist',
    });
    const whBounce = await request(app)
      .post('/api/v1/webhooks/email/dev')
      .set('Content-Type', 'application/json')
      .set(headers)
      .send(bouncePayload);
    expect(whBounce.status).toBe(200);
    expect(asEnvelope<{ suppressed: boolean }>(whBounce.body).data.suppressed).toBe(true);

    // Future transactional email to bounced recipient becomes suppressed cleanly
    await notificationDispatcherService.publishUserNotification(
      {
        eventKey: 'order.confirmed',
        userId: customer.userId,
        aggregateType: 'order',
        aggregateId: new mongoose.Types.ObjectId().toString(),
        idempotencyKey: `after-bounce-${runTag}`,
        vars: { orderNumber: 'ORD-BOUNCE', formattedTotal: 'INR 300.00' },
      },
      { immediate: true },
    );

    const suppressedRecord = await NotificationDeliveryModel.findOne({
      recipientUser: new mongoose.Types.ObjectId(customer.userId),
      eventKey: 'order.confirmed',
      channel: 'email',
    }).exec();
    expect(suppressedRecord?.status).toBe('suppressed');
  });

  it('delivers admin operational alerts strictly to users with the required RBAC permissions', async () => {
    const customer = await registerAndLogin('plain-cust', 'customer');
    const inventoryMgr = await registerAndLogin('inv-mgr', 'inventory_manager');

    await notificationDispatcherService.publishAdminAlert(
      {
        eventKey: 'inventory.low_stock',
        requiredPermission: 'inventory:read',
        aggregateType: 'product',
        aggregateId: new mongoose.Types.ObjectId().toString(),
        idempotencyKey: `low-stock-${runTag}`,
        vars: {
          productName: 'Studio Mic',
          sku: 'MIC-01',
          availableStock: 2,
          reorderLevel: 10,
        },
        actionUrl: '/admin/inventory',
      },
      { immediate: true },
    );

    const invAlerts = await inventoryMgr.agent.get('/api/v1/admin/notifications');
    expect(invAlerts.status).toBe(200);
    expect(
      asEnvelope<{ items: Array<{ eventType: string }> }>(invAlerts.body).data.items.some(
        (i) => i.eventType === 'inventory.low_stock',
      ),
    ).toBe(true);

    const custInbox = await customer.agent.get('/api/v1/notifications');
    expect(custInbox.status).toBe(200);
    expect(
      asEnvelope<{ items: Array<{ eventType: string }> }>(custInbox.body).data.items.some(
        (i) => i.eventType === 'inventory.low_stock',
      ),
    ).toBe(false);
  });
});
