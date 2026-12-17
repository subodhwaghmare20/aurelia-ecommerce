import crypto from 'node:crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../app';
import { databaseConfig } from '../../../config/database.config';
import { AuthAuditLogModel } from '../../../modules/users/models/auth-audit-log.model';
import { RefreshSessionModel } from '../../../modules/users/models/refresh-session.model';
import { UserModel } from '../../../modules/users/models/user.model';
import { AuditChainStateModel } from '../models/audit-chain-state.model';
import { SecurityEventModel } from '../models/security-event.model';
import { auditLogService } from '../services/audit-log.service';
import { redactSensitiveData, sanitizeRedirectUrl } from '../utils/redaction.util';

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
  readonly password: string;
}

async function registerAndLogin(
  prefix: string,
  role: 'customer' | 'admin' | 'super_admin' | 'support' = 'customer',
  targetApp = app,
): Promise<TestUserSession> {
  const email = `${prefix}-${runTag}-${crypto.randomBytes(2).toString('hex')}@mod22test.local`;
  const password = 'Mod22Strong!Password9';
  const agent = request.agent(targetApp);

  const regRes = await agent.post('/api/v1/auth/register').send({
    firstName: 'Mod22',
    lastName: role,
    email,
    mobileNumber: `+9196${Math.floor(10000000 + Math.random() * 89999999)}`,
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
  return { agent, csrfToken, userId, email, password };
}

async function cleanupCollections(): Promise<void> {
  await Promise.all([
    AuthAuditLogModel.deleteMany({}),
    AuditChainStateModel.deleteMany({}),
    SecurityEventModel.deleteMany({}),
    RefreshSessionModel.deleteMany({}),
    UserModel.deleteMany({}),
  ]);
}

describe('Module 22: Advanced Security, Audit Logging & Compliance System', () => {
  beforeAll(async () => {
    await mongoose.connect(databaseConfig.uri, databaseConfig.options);
    await cleanupCollections();
  });

  afterAll(async () => {
    await new Promise((resolve) => setTimeout(resolve, 150));
    await cleanupCollections();
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await cleanupCollections();
  });

  it('redacts sensitive secrets/PII cleanly, blocks unsafe redirects, and hardens HTTP headers & injection filters', async () => {
    const redacted = redactSensitiveData({
      password: 'PlainPassword123',
      accessToken: 'jwt-secret-token',
      cvv: '999',
      email: 'alice.smith@example.com',
      phone: '+919876543210',
      nested: { webhookSecret: 'whsec_123', status: 'ok' },
    }) as Record<string, unknown>;

    expect(redacted['password']).toBe('[REDACTED]');
    expect(redacted['accessToken']).toBe('[REDACTED]');
    expect(redacted['cvv']).toBe('[REDACTED]');
    expect(redacted['email']).toBe('al***@example.com');
    expect(redacted['phone']).toBe('***3210');
    expect((redacted['nested'] as Record<string, unknown>)['webhookSecret']).toBe('[REDACTED]');

    expect(sanitizeRedirectUrl('/account/orders')).toBe('/account/orders');
    expect(sanitizeRedirectUrl('//evil.example/phish')).toBeNull();
    expect(sanitizeRedirectUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeRedirectUrl('https://attacker.invalid/steal')).toBeNull();

    // NoSQL operator & prototype-pollution rejection + Helmet headers
    const nosqlRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: { $ne: '' }, password: 'x' });
    expect(nosqlRes.status).toBe(400);
    expect(nosqlRes.headers['x-content-type-options']).toBe('nosniff');
    expect(nosqlRes.headers['x-frame-options']).toBe('DENY');
    expect(nosqlRes.headers['content-security-policy']).toContain("object-src 'none'");

    const protoRes = await request(app)
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"identifier":"a@b.com","password":"x","__proto__":{"polluted":true}}');
    expect(protoRes.status).toBe(400);

    // Oversized JSON payload > 256kb rejected cleanly
    const hugeBody = { note: 'A'.repeat(280 * 1024) };
    const oversizedRes = await request(app).post('/api/v1/auth/login').send(hugeBody);
    expect(oversizedRes.status).toBe(413);

    // Untrusted CORS origin rejected cleanly
    const corsRes = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', 'https://untrusted-site.invalid')
      .send({ identifier: 'a@b.com', password: 'x' });
    expect(corsRes.status).toBe(403);
  });

  it('maintains append-only hash-chained audit logs across concurrent writes and detects post-write tampering', async () => {
    const superAdmin = await registerAndLogin('sa', 'super_admin');
    const normalAdmin = await registerAndLogin('adm', 'admin');

    // Concurrent writes stay cleanly ordered and chained
    await Promise.all([
      auditLogService.appendAuditRecord({
        eventType: 'product_updated',
        actorType: 'admin',
        actorUserId: superAdmin.userId,
        action: 'update_price',
        targetResource: 'product:p-1',
        previousStateSummary: { price: 1000, apiKey: 'secret-val' },
        newStateSummary: { price: 900 },
        outcome: 'success',
      }),
      auditLogService.appendAuditRecord({
        eventType: 'order_status_updated',
        actorType: 'admin',
        actorUserId: superAdmin.userId,
        action: 'ship_order',
        targetResource: 'order:o-1',
        outcome: 'success',
      }),
    ]);

    // Append-only Mongoose guard rejects application updates or deletes
    await expect(
      AuthAuditLogModel.updateOne({}, { $set: { action: 'tampered' } }).exec(),
    ).rejects.toThrow(/append-only/i);
    await expect(AuthAuditLogModel.deleteOne({}).exec()).rejects.toThrow(/append-only/i);

    // Non-super-admin cannot access super-admin audit logs or settings
    const deniedAudit = await normalAdmin.agent.get('/api/v1/admin/audit-logs');
    expect(deniedAudit.status).toBe(403);
    const deniedSettings = await normalAdmin.agent.get('/api/v1/admin/security/settings');
    expect(deniedSettings.status).toBe(403);

    // Super-admin verifies valid chain integrity & sees redacted state
    const listRes = await superAdmin.agent.get('/api/v1/admin/audit-logs?limit=20');
    expect(listRes.status).toBe(200);
    const items = asEnvelope<{
      items: Array<{ action: string; previousStateSummary: Record<string, unknown> | null }>;
    }>(listRes.body).data.items;
    const priceLog = items.find((i) => i.action === 'update_price');
    expect(priceLog?.previousStateSummary?.['apiKey']).toBe('[REDACTED]');

    const validVerifyRes = await superAdmin.agent.get('/api/v1/admin/audit-logs/verify-integrity');
    expect(validVerifyRes.status).toBe(200);
    expect(
      asEnvelope<{ valid: boolean; chainedRecordsVerified: number }>(validVerifyRes.body).data
        .valid,
    ).toBe(true);
    expect(
      asEnvelope<{ chainedRecordsVerified: number }>(validVerifyRes.body).data
        .chainedRecordsVerified,
    ).toBeGreaterThanOrEqual(2);

    // Simulate direct MongoDB raw tampering outside Mongoose hooks -> verify-integrity detects it!
    const rawTarget = await AuthAuditLogModel.findOne({ action: 'update_price' }).lean().exec();
    expect(rawTarget).toBeTruthy();
    await AuthAuditLogModel.collection.updateOne(
      { _id: rawTarget!._id },
      { $set: { outcome: 'blocked' } },
    );

    const brokenVerifyRes = await superAdmin.agent.get('/api/v1/admin/audit-logs/verify-integrity');
    expect(brokenVerifyRes.status).toBe(200);
    const brokenReport = asEnvelope<{ valid: boolean; firstBrokenSequence: number | null }>(
      brokenVerifyRes.body,
    ).data;
    expect(brokenReport.valid).toBe(false);
    expect(brokenReport.firstBrokenSequence).toBe(rawTarget!.sequenceNumber);
  });

  it('detects suspicious failed logins & webhook tampering, supports admin investigation, and handles refresh reuse & session governance', async () => {
    const superAdmin = await registerAndLogin('sec-sa', 'super_admin');
    const customer = await registerAndLogin('sec-cust', 'customer');

    // Second session on another device for the same customer
    const device2 = request.agent(app);
    const dev2Login = await device2.post('/api/v1/auth/login').send({
      identifier: customer.email,
      password: customer.password,
    });
    expect(dev2Login.status).toBe(200);
    const dev2Csrf = asEnvelope<{ csrfToken: string }>(dev2Login.body).data.csrfToken;

    // Revoke other devices from device 1 -> device 2 refresh must fail cleanly
    const revokeOthers = await customer.agent
      .post('/api/v1/users/me/sessions/revoke-others')
      .set('X-CSRF-Token', customer.csrfToken)
      .send({});
    expect(revokeOthers.status).toBe(200);

    const dev2Refresh = await device2
      .post('/api/v1/auth/refresh')
      .set('X-CSRF-Token', dev2Csrf)
      .send({});
    expect(dev2Refresh.status).toBe(401);

    // Trigger repeated failed logins (threshold=5) -> suspicious security event raised cleanly
    for (let i = 0; i < 5; i++) {
      await request(app).post('/api/v1/auth/login').send({
        identifier: customer.email,
        password: 'WrongPassword!123',
      });
    }

    // Also send invalid webhook signature -> records webhook rejection event
    const badWh = await request(app)
      .post('/api/v1/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', 'invalid-sig')
      .send(JSON.stringify({ event: 'payment.captured' }));
    expect(badWh.status).toBe(400);

    const ovRes = await superAdmin.agent.get('/api/v1/admin/security/overview');
    expect(ovRes.status).toBe(200);
    expect(
      asEnvelope<{ openEventsCount: number }>(ovRes.body).data.openEventsCount,
    ).toBeGreaterThanOrEqual(2);

    const eventsRes = await superAdmin.agent.get('/api/v1/admin/security/events');
    expect(eventsRes.status).toBe(200);
    const eventItems = asEnvelope<{ items: Array<{ id: string; eventType: string }> }>(
      eventsRes.body,
    ).data.items;
    const failedEvent = eventItems.find((e) => e.eventType === 'repeated_failed_logins');
    expect(failedEvent).toBeTruthy();

    // Investigate + add note + resolve cleanly
    const noteRes = await superAdmin.agent
      .post(`/api/v1/admin/security/events/${failedEvent!.id}/notes`)
      .set('X-CSRF-Token', superAdmin.csrfToken)
      .send({ note: 'Customer mistyped credentials; no takeover confirmed.' });
    expect(noteRes.status).toBe(200);

    const resolveRes = await superAdmin.agent
      .patch(`/api/v1/admin/security/events/${failedEvent!.id}/status`)
      .set('X-CSRF-Token', superAdmin.csrfToken)
      .send({ status: 'dismissed', resolutionSummary: 'False positive' });
    expect(resolveRes.status).toBe(200);

    // Super-admin lists active sessions without token hashes & revokes customer session
    const sessList = await superAdmin.agent.get('/api/v1/admin/security/sessions?activeOnly=true');
    expect(sessList.status).toBe(200);
    const custSess = asEnvelope<{
      items: Array<{ id: string; userId: string; refreshTokenHash?: unknown }>;
    }>(sessList.body).data.items.find((s) => s.userId === customer.userId);
    expect(custSess).toBeTruthy();
    expect(custSess?.refreshTokenHash).toBeUndefined();

    const adminRevoke = await superAdmin.agent
      .delete(`/api/v1/admin/security/sessions/${custSess!.id}`)
      .set('X-CSRF-Token', superAdmin.csrfToken);
    expect(adminRevoke.status).toBe(200);

    const postRevokeProfile = await customer.agent.get('/api/v1/users/me');
    expect(postRevokeProfile.status).toBe(401);
  });

  it('exports safe customer privacy data and anonymizes deactivated accounts while preserving audit trails', async () => {
    const privacyApp = createApp();
    const customer = await registerAndLogin('priv-cust', 'customer', privacyApp);
    const superAdmin = await registerAndLogin('priv-sa', 'super_admin', privacyApp);

    const exportRes = await customer.agent.get('/api/v1/users/me/privacy/export');
    expect(exportRes.status).toBe(200);
    const exported = asEnvelope<{
      account: { email: string; passwordHash?: string };
      orders: unknown[];
    }>(exportRes.body).data;
    expect(exported.account.email).toBe(customer.email);
    expect(exported.account.passwordHash).toBeUndefined();

    // Reject anonymization without valid password
    const badAnon = await customer.agent
      .post('/api/v1/users/me/privacy/deactivate')
      .set('X-CSRF-Token', customer.csrfToken)
      .send({ currentPassword: 'WrongPassword!', reason: 'Leaving' });
    expect(badAnon.status).toBe(401);

    // Block admin self-anonymization via customer endpoint (rbac permission denied 403)
    const adminAnon = await superAdmin.agent
      .post('/api/v1/users/me/privacy/deactivate')
      .set('X-CSRF-Token', superAdmin.csrfToken)
      .send({ currentPassword: superAdmin.password });
    expect(adminAnon.status).toBe(403);

    // Valid customer anonymization clears PII and revokes sessions while keeping audit entries
    const okAnon = await customer.agent
      .post('/api/v1/users/me/privacy/deactivate')
      .set('X-CSRF-Token', customer.csrfToken)
      .send({ currentPassword: customer.password, reason: 'No longer needed' });
    expect(okAnon.status).toBe(200);
    expect(asEnvelope<{ deactivated: boolean }>(okAnon.body).data.deactivated).toBe(true);

    const anonymizedUser = await UserModel.findById(customer.userId).lean().exec();
    expect(anonymizedUser?.accountStatus).toBe('disabled');
    expect(anonymizedUser?.firstName).toBe('Deleted');
    expect(anonymizedUser?.email).toContain('@anonymized.local');

    const auditCount = await AuthAuditLogModel.countDocuments({
      eventType: 'account_anonymized',
    }).exec();
    expect(auditCount).toBe(1);
  });
});
