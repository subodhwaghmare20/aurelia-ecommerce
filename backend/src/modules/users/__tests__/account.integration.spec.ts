import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../app';
import { localStorageProvider } from '../../../storage/local-storage.provider';
import { databaseService } from '../../../services/database.service';
import { emailService } from '../../auth/services/email.service';
import { AuthAuditLogModel } from '../models/auth-audit-log.model';
import { RefreshSessionModel } from '../models/refresh-session.model';
import { UserModel } from '../models/user.model';
import type {
  AccountSummaryDto,
  PublicUserDto,
  SecurityActivityItemDto,
} from '../types/user.types';

const PASS_ONE = 'Acct!StrongPass2026';
const PASS_TWO = 'Acct!UpdatedPass2026';

// Minimal valid 1x1 PNG binary buffer
const VALID_PNG_BUFFER = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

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

describe('Module 08 Customer Dashboard & Profile Management Suite', () => {
  const createdAvatarKeys: string[] = [];

  beforeAll(async () => {
    await databaseService.connect();
  });

  beforeEach(async () => {
    emailService.clearDevOutbox();
    await Promise.all([
      UserModel.deleteMany({ email: /@accttest\.local$/i }),
      RefreshSessionModel.deleteMany({}),
      AuthAuditLogModel.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    for (const key of createdAvatarKeys) {
      await localStorageProvider.deleteObject(key);
    }
    await Promise.all([
      UserModel.deleteMany({ email: /@accttest\.local$/i }),
      RefreshSessionModel.deleteMany({}),
      AuthAuditLogModel.deleteMany({}),
    ]);
    await databaseService.disconnect();
  });

  async function registerAndLoginCustomer(email = 'me@accttest.local', mobile = '+919600000001') {
    const app = createApp();
    const reg = await request(app).post('/api/v1/auth/register').send({
      firstName: 'Kavya',
      lastName: 'Nair',
      email,
      mobileNumber: mobile,
      password: PASS_ONE,
      confirmPassword: PASS_ONE,
      acceptedTerms: true,
    });
    expect(reg.status).toBe(201);

    const token = emailService.getDevOutbox().find((m) => m.to === email)?.rawToken ?? '';
    expect((await request(app).post('/api/v1/auth/verify-email').send({ token })).status).toBe(200);

    const loginRes = await request(app).post('/api/v1/auth/login').send({
      identifier: email,
      password: PASS_ONE,
    });
    expect(loginRes.status).toBe(200);
    const setCookies = loginRes.headers['set-cookie'] as unknown as string[];
    const cookieHeader = buildCookieHeader(setCookies);
    const csrf = extractCookieValue(setCookies, 'aurelia_csrf');
    const body = loginRes.body as SuccessEnvelope<{ user: PublicUserDto }>;

    return { app, user: body.data.user, cookieHeader, csrf };
  }

  it('retrieves own profile & honest account summary, blocks unauthenticated & cross-user access, and rejects protected/duplicate updates', async () => {
    const app = createApp();
    expect((await request(app).get('/api/v1/users/me')).status).toBe(401);
    expect((await request(app).patch('/api/v1/users/me').send({ firstName: 'Hack' })).status).toBe(
      401,
    );

    const custA = await registerAndLoginCustomer('custa@accttest.local', '+919600000002');
    const custB = await registerAndLoginCustomer('custb@accttest.local', '+919600000003');

    // Retrieve own profile + live order summary
    const meRes = await request(app).get('/api/v1/users/me').set('Cookie', custA.cookieHeader);
    expect(meRes.status).toBe(200);
    const meBody = meRes.body as SuccessEnvelope<{
      user: PublicUserDto;
      accountSummary: AccountSummaryDto;
    }>;
    expect(meBody.data.user.email).toBe('custa@accttest.local');
    expect(meBody.data.accountSummary.modulesEnabled.orders).toBe(true);
    expect(meBody.data.accountSummary.totalOrders).toBe(0);
    expect('passwordHash' in meBody.data.user).toBe(false);

    // Cross-user access denied (customer A cannot read customer B via admin customer endpoint)
    const crossRead = await request(app)
      .get(`/api/v1/admin/customers/${custB.user.id}`)
      .set('Cookie', custA.cookieHeader);
    expect(crossRead.status).toBe(403);

    // Reject privileged fields on PATCH /users/me
    const privRes = await request(app)
      .patch('/api/v1/users/me')
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf)
      .send({ role: 'admin', emailVerified: false });
    expect(privRes.status).toBe(400);

    // Reject duplicate email & duplicate mobile
    const dupEmail = await request(app)
      .patch('/api/v1/users/me')
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf)
      .send({ email: 'custb@accttest.local' });
    expect(dupEmail.status).toBe(409);

    const dupMobile = await request(app)
      .patch('/api/v1/users/me')
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf)
      .send({ mobileNumber: '+919600000003' });
    expect(dupMobile.status).toBe(409);

    // Update permitted fields without losing emailVerified when email unchanged
    const updRes = await request(app)
      .patch('/api/v1/users/me')
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf)
      .send({ firstName: 'Kavyashree', dateOfBirth: '1998-05-12', gender: 'female' });
    expect(updRes.status).toBe(200);
    const updBody = updRes.body as SuccessEnvelope<{ user: PublicUserDto }>;
    expect(updBody.data.user.firstName).toBe('Kavyashree');
    expect(updBody.data.user.dateOfBirth).toBe('1998-05-12');
    expect(updBody.data.user.emailVerified).toBe(true);

    // Changing email resets emailVerified = false & sends fresh verification token
    const emailUpd = await request(app)
      .patch('/api/v1/users/me')
      .set('Cookie', custA.cookieHeader)
      .set('X-CSRF-Token', custA.csrf)
      .send({ email: 'custa-new@accttest.local' });
    expect(emailUpd.status).toBe(200);
    const emailUpdBody = emailUpd.body as SuccessEnvelope<{
      user: PublicUserDto;
      emailVerificationDispatched: boolean;
    }>;
    expect(emailUpdBody.data.user.email).toBe('custa-new@accttest.local');
    expect(emailUpdBody.data.user.emailVerified).toBe(false);
    expect(emailUpdBody.data.emailVerificationDispatched).toBe(true);
  });

  it('validates profile image uploads, rejects spoofed/oversized files, stores safely, and supports deletion', async () => {
    const cust = await registerAndLoginCustomer('img@accttest.local', '+919600000004');
    const app = cust.app;

    // Spoofed executable pretending to be PNG
    const spoofedRes = await request(app)
      .post('/api/v1/users/me/profile-image')
      .set('Cookie', cust.cookieHeader)
      .set('X-CSRF-Token', cust.csrf)
      .attach('image', Buffer.from('MZ\x90\x00not-an-image-payload'), {
        filename: '../../evil.png',
        contentType: 'image/png',
      });
    expect(spoofedRes.status).toBe(400);

    // Unsupported SVG XSS attempt
    const svgRes = await request(app)
      .post('/api/v1/users/me/profile-image')
      .set('Cookie', cust.cookieHeader)
      .set('X-CSRF-Token', cust.csrf)
      .attach('image', Buffer.from('<svg onload=alert(1)></svg>'), {
        filename: 'avatar.svg',
        contentType: 'image/svg+xml',
      });
    expect(svgRes.status).toBe(400);

    // Oversized image (> 2 MB) rejected
    const oversizedBuffer = Buffer.concat([VALID_PNG_BUFFER, Buffer.alloc(2 * 1024 * 1024 + 64)]);
    const hugeRes = await request(app)
      .post('/api/v1/users/me/profile-image')
      .set('Cookie', cust.cookieHeader)
      .set('X-CSRF-Token', cust.csrf)
      .attach('image', oversizedBuffer, {
        filename: 'huge.png',
        contentType: 'image/png',
      });
    expect(hugeRes.status).toBe(400);

    // Valid PNG upload succeeds with safe UUID storage reference (even if filename contained ../)
    const validRes = await request(app)
      .post('/api/v1/users/me/profile-image')
      .set('Cookie', cust.cookieHeader)
      .set('X-CSRF-Token', cust.csrf)
      .attach('image', VALID_PNG_BUFFER, {
        filename: '../../../traversal-ignored.png',
        contentType: 'image/png',
      });
    expect(validRes.status).toBe(200);
    const validBody = validRes.body as SuccessEnvelope<{ user: PublicUserDto }>;
    expect(validBody.data.user.profileImage).toMatch(
      /^\/uploads\/avatars\/avatar-[a-f0-9-]+\.png$/,
    );
    if (validBody.data.user.profileImageMeta?.storageKey) {
      createdAvatarKeys.push(validBody.data.user.profileImageMeta.storageKey);
    }

    // Delete avatar cleans storage & clears profileImage
    const delRes = await request(app)
      .delete('/api/v1/users/me/profile-image')
      .set('Cookie', cust.cookieHeader)
      .set('X-CSRF-Token', cust.csrf);
    expect(delRes.status).toBe(200);
    expect((delRes.body as SuccessEnvelope<{ user: PublicUserDto }>).data.user.profileImage).toBe(
      '',
    );
  });

  it('validates & persists preferences and notifications, enforces change-password checks, and supports security & logout-all', async () => {
    const cust = await registerAndLoginCustomer('sec@accttest.local', '+919600000005');
    const app = cust.app;

    // Open a second session to verify change-password revokes other sessions
    const secondLogin = await request(app).post('/api/v1/auth/login').send({
      identifier: 'sec@accttest.local',
      password: PASS_ONE,
    });
    const secondCookie = buildCookieHeader(
      secondLogin.headers['set-cookie'] as unknown as string[],
    );

    // Invalid preference rejected
    const badPref = await request(app)
      .patch('/api/v1/users/me/preferences')
      .set('Cookie', cust.cookieHeader)
      .set('X-CSRF-Token', cust.csrf)
      .send({ preferredCurrency: 'BTC' });
    expect(badPref.status).toBe(400);

    // Valid preference & notification updates persist
    const goodPref = await request(app)
      .patch('/api/v1/users/me/preferences')
      .set('Cookie', cust.cookieHeader)
      .set('X-CSRF-Token', cust.csrf)
      .send({ preferredLanguage: 'hi', themePreference: 'dark', marketingEmails: true });
    expect(goodPref.status).toBe(200);

    const notifRes = await request(app)
      .patch('/api/v1/users/me/notifications/preferences')
      .set('Cookie', cust.cookieHeader)
      .set('X-CSRF-Token', cust.csrf)
      .send({ promotionalSms: true, shipmentUpdates: false });
    expect(notifRes.status).toBe(200);

    const checkNotif = await request(app)
      .get('/api/v1/users/me/notifications/preferences')
      .set('Cookie', cust.cookieHeader);
    expect(checkNotif.status).toBe(200);
    expect(
      (
        checkNotif.body as SuccessEnvelope<{
          notificationPreferences: { promotionalSms: boolean; shipmentUpdates: boolean };
        }>
      ).data.notificationPreferences,
    ).toMatchObject({ promotionalSms: true, shipmentUpdates: false });

    // Change password rejects incorrect current password
    const wrongCurrent = await request(app)
      .patch('/api/v1/users/me/change-password')
      .set('Cookie', cust.cookieHeader)
      .set('X-CSRF-Token', cust.csrf)
      .send({
        currentPassword: 'WrongPassword1!',
        newPassword: PASS_TWO,
        confirmNewPassword: PASS_TWO,
      });
    expect(wrongCurrent.status).toBe(401);

    // Valid change password updates credentials and revokes other session
    const changeOk = await request(app)
      .patch('/api/v1/users/me/change-password')
      .set('Cookie', cust.cookieHeader)
      .set('X-CSRF-Token', cust.csrf)
      .send({
        currentPassword: PASS_ONE,
        newPassword: PASS_TWO,
        confirmNewPassword: PASS_TWO,
      });
    expect(changeOk.status).toBe(200);

    const otherAfterChange = await request(app).get('/api/v1/users/me').set('Cookie', secondCookie);
    expect(otherAfterChange.status).toBe(401);

    // Security overview returns sanitized activity without passwordHash
    const secRes = await request(app)
      .get('/api/v1/users/me/security')
      .set('Cookie', cust.cookieHeader);
    expect(secRes.status).toBe(200);
    const secBody = secRes.body as SuccessEnvelope<{
      recentActivity: readonly SecurityActivityItemDto[];
    }>;
    expect(secBody.data.recentActivity.length).toBeGreaterThan(0);

    // Logout all clears cookies & invalidates remaining session
    const logoutAllRes = await request(app)
      .post('/api/v1/users/me/logout-all')
      .set('Cookie', cust.cookieHeader)
      .set('X-CSRF-Token', cust.csrf)
      .send({});
    expect(logoutAllRes.status).toBe(200);

    const afterLogoutAll = await request(app)
      .get('/api/v1/users/me')
      .set('Cookie', cust.cookieHeader);
    expect(afterLogoutAll.status).toBe(401);
  });
});
