import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../app';
import { databaseService } from '../../../services/database.service';
import { AuthAuditLogModel } from '../../users/models/auth-audit-log.model';
import { RefreshSessionModel } from '../../users/models/refresh-session.model';
import { UserModel } from '../../users/models/user.model';
import type { PublicUserDto, UserSessionDto } from '../../users/types/user.types';
import { emailService } from '../services/email.service';
import { tokenService } from '../services/token.service';

interface SuccessEnvelope<T> {
  success: boolean;
  message: string;
  data: T;
}

interface ErrorEnvelope {
  success: boolean;
  message: string;
  errors: Array<{ field?: string; message: string }>;
}

const STRONG_PASSWORD = 'Str0ng!Password2026';
const SECOND_PASSWORD = 'N3w!Str0ngPassword2026';

function extractCookieValue(setCookies: readonly string[], name: string): string | null {
  for (const header of setCookies) {
    if (header.startsWith(`${name}=`)) {
      const semi = header.indexOf(';');
      const eq = header.indexOf('=');
      return decodeURIComponent(semi === -1 ? header.slice(eq + 1) : header.slice(eq + 1, semi));
    }
  }
  return null;
}

function buildCookieHeader(setCookies: readonly string[]): string {
  return setCookies
    .map((c) => {
      const semi = c.indexOf(';');
      return semi === -1 ? c : c.slice(0, semi);
    })
    .join('; ');
}

describe('Module 06 Auth & Account Integration Suite', () => {
  beforeAll(async () => {
    await databaseService.connect();
  });

  beforeEach(async () => {
    emailService.clearDevOutbox();
    await Promise.all([
      UserModel.deleteMany({ email: /@authtest\.local$/i }),
      RefreshSessionModel.deleteMany({}),
      AuthAuditLogModel.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    await Promise.all([
      UserModel.deleteMany({ email: /@authtest\.local$/i }),
      RefreshSessionModel.deleteMany({}),
      AuthAuditLogModel.deleteMany({}),
    ]);
    await databaseService.disconnect();
  });

  async function registerAndVerifyUser(email = 'alice@authtest.local', mobile = '+919800000001') {
    const app = createApp();
    const regRes = await request(app).post('/api/v1/auth/register').send({
      firstName: 'Alice',
      lastName: 'Verma',
      email,
      mobileNumber: mobile,
      password: STRONG_PASSWORD,
      confirmPassword: STRONG_PASSWORD,
      acceptedTerms: true,
    });
    expect(regRes.status).toBe(201);

    const outboxMsg = emailService.getDevOutbox().find((m) => m.to === email);
    expect(outboxMsg?.rawToken).toBeTruthy();

    const verifyRes = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ token: outboxMsg?.rawToken });
    expect(verifyRes.status).toBe(200);

    return app;
  }

  it('registers with Argon2id hash, enforces uniqueness, validates inputs, and blocks role escalation', async () => {
    const app = createApp();

    const missingRes = await request(app).post('/api/v1/auth/register').send({
      firstName: 'A',
      email: 'bad-email',
      password: 'weak',
    });
    expect(missingRes.status).toBe(400);

    const roleEscRes = await request(app).post('/api/v1/auth/register').send({
      firstName: 'Eve',
      lastName: 'Mallory',
      email: 'eve@authtest.local',
      mobileNumber: '+919800000002',
      password: STRONG_PASSWORD,
      confirmPassword: STRONG_PASSWORD,
      acceptedTerms: true,
      role: 'admin',
    });
    expect(roleEscRes.status).toBe(400);

    const validRes = await request(app).post('/api/v1/auth/register').send({
      firstName: 'Bob',
      lastName: 'Sen',
      email: 'BOB@authtest.local',
      mobileNumber: '+91 98000-00003',
      password: STRONG_PASSWORD,
      confirmPassword: STRONG_PASSWORD,
      acceptedTerms: true,
    });
    expect(validRes.status).toBe(201);
    const body = validRes.body as SuccessEnvelope<{
      user: PublicUserDto;
      verificationEmailSent: boolean;
    }>;
    expect(body.data.user.email).toBe('bob@authtest.local');
    expect(body.data.user.emailVerified).toBe(false);
    expect(body.data.user.role).toBe('customer');
    expect(body.data.verificationEmailSent).toBe(true);
    expect('passwordHash' in body.data.user).toBe(false);

    const stored = await UserModel.findOne({ email: 'bob@authtest.local' })
      .select('+passwordHash +emailVerificationTokenHash')
      .lean()
      .exec();
    expect(stored?.passwordHash.startsWith('$argon2id$')).toBe(true);
    expect(stored?.passwordHash).not.toBe(STRONG_PASSWORD);
    expect(stored?.emailVerificationTokenHash).toBeTruthy();

    const dupRes = await request(app).post('/api/v1/auth/register').send({
      firstName: 'Bob',
      lastName: 'Sen',
      email: 'bob@authtest.local',
      mobileNumber: '+919800000004',
      password: STRONG_PASSWORD,
      confirmPassword: STRONG_PASSWORD,
      acceptedTerms: true,
    });
    expect(dupRes.status).toBe(409);
  });

  it('verifies email once, rejects expired/reused tokens, and rate-limits resends', async () => {
    const app = createApp();
    await request(app).post('/api/v1/auth/register').send({
      firstName: 'Cara',
      lastName: 'Rao',
      email: 'cara@authtest.local',
      mobileNumber: '+919800000005',
      password: STRONG_PASSWORD,
      confirmPassword: STRONG_PASSWORD,
      acceptedTerms: true,
    });

    const token = emailService.getDevOutbox().find((m) => m.to === 'cara@authtest.local')?.rawToken;
    expect(token).toBeTruthy();

    // Expire token manually for test
    await UserModel.updateOne(
      { email: 'cara@authtest.local' },
      { $set: { emailVerificationExpiresAt: new Date(Date.now() - 1000) } },
    );
    const expiredRes = await request(app).post('/api/v1/auth/verify-email').send({ token });
    expect(expiredRes.status).toBe(400);

    // Resend produces fresh valid token
    const resendRes = await request(app)
      .post('/api/v1/auth/resend-verification')
      .send({ email: 'cara@authtest.local' });
    expect(resendRes.status).toBe(200);
    const freshToken = emailService
      .getDevOutbox()
      .find((m) => m.to === 'cara@authtest.local')?.rawToken;
    expect(freshToken).toBeTruthy();

    const verifyOk = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ token: freshToken });
    expect(verifyOk.status).toBe(200);

    // Reusing verified token fails
    const reuseRes = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ token: freshToken });
    expect(reuseRes.status).toBe(400);

    // Resend limiter enforces 429
    for (let i = 0; i < 4; i += 1) {
      await request(app)
        .post('/api/v1/auth/resend-verification')
        .send({ email: 'unknown@authtest.local' });
    }
    const rateLimited = await request(app)
      .post('/api/v1/auth/resend-verification')
      .send({ email: 'unknown@authtest.local' });
    expect(rateLimited.status).toBe(429);
  });

  it('enforces login brute-force lockout, disabled account, unverified policy, cookies, and rate limits', async () => {
    const app = await registerAndVerifyUser('dan@authtest.local', '+919800000006');

    // Unknown user returns generic 401
    const unknownRes = await request(app).post('/api/v1/auth/login').send({
      identifier: 'nobody@authtest.local',
      password: STRONG_PASSWORD,
    });
    expect(unknownRes.status).toBe(401);

    // Wrong passwords trigger temporary lockout on 5th failure
    for (let i = 1; i <= 4; i += 1) {
      const failRes = await request(app).post('/api/v1/auth/login').send({
        identifier: 'dan@authtest.local',
        password: 'WrongPassword1!',
      });
      expect(failRes.status).toBe(401);
    }
    const lockRes = await request(app).post('/api/v1/auth/login').send({
      identifier: 'dan@authtest.local',
      password: 'WrongPassword1!',
    });
    expect(lockRes.status).toBe(429);

    // Lift temporary lockout window -> valid login succeeds immediately (not permanently locked)
    await UserModel.updateOne(
      { email: 'dan@authtest.local' },
      { $set: { lockoutUntil: new Date(Date.now() - 1000) } },
    );

    const loginRes = await request(app).post('/api/v1/auth/login').send({
      identifier: '+919800000006',
      password: STRONG_PASSWORD,
      rememberMe: true,
    });
    expect(loginRes.status).toBe(200);
    const cookies = loginRes.headers['set-cookie'] as unknown as string[];
    const accessCookieHeader = cookies.find((c) => c.startsWith('aurelia_access_token='));
    const refreshCookieHeader = cookies.find((c) => c.startsWith('aurelia_refresh_token='));
    expect(accessCookieHeader).toContain('HttpOnly');
    expect(accessCookieHeader).toContain('SameSite=Lax');
    expect(refreshCookieHeader).toContain('HttpOnly');
    expect(refreshCookieHeader).toContain('Path=/api/v1/auth');

    // Unverified user login hits EmailVerified policy on protected mutation
    await request(app).post('/api/v1/auth/register').send({
      firstName: 'Unv',
      lastName: 'User',
      email: 'unverified@authtest.local',
      mobileNumber: '+919800000007',
      password: STRONG_PASSWORD,
      confirmPassword: STRONG_PASSWORD,
      acceptedTerms: true,
    });
    const unvLogin = await request(app).post('/api/v1/auth/login').send({
      identifier: 'unverified@authtest.local',
      password: STRONG_PASSWORD,
    });
    expect(unvLogin.status).toBe(200);
    const unvCookies = unvLogin.headers['set-cookie'] as unknown as string[];
    const unvCsrf = extractCookieValue(unvCookies, 'aurelia_csrf') ?? '';
    const unvPatch = await request(app)
      .patch('/api/v1/users/me')
      .set('Cookie', buildCookieHeader(unvCookies))
      .set('X-CSRF-Token', unvCsrf)
      .send({ firstName: 'Blocked' });
    expect(unvPatch.status).toBe(403);

    // Disabled user blocked at login
    await UserModel.updateOne(
      { email: 'dan@authtest.local' },
      { $set: { accountStatus: 'disabled' } },
    );
    const disabledRes = await request(app).post('/api/v1/auth/login').send({
      identifier: 'dan@authtest.local',
      password: STRONG_PASSWORD,
    });
    expect(disabledRes.status).toBe(403);
  });

  it('rotates refresh tokens, detects replay & revokes token family, and supports logout/logout-all', async () => {
    const app = await registerAndVerifyUser('frank@authtest.local', '+919800000008');

    const login1 = await request(app).post('/api/v1/auth/login').send({
      identifier: 'frank@authtest.local',
      password: STRONG_PASSWORD,
    });
    const cookies1 = login1.headers['set-cookie'] as unknown as string[];
    const csrf1 = extractCookieValue(cookies1, 'aurelia_csrf') ?? '';

    // Rotate refresh token once
    const refresh1 = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', buildCookieHeader(cookies1))
      .set('X-CSRF-Token', csrf1)
      .send({});
    expect(refresh1.status).toBe(200);
    const rotatedCookies = refresh1.headers['set-cookie'] as unknown as string[];
    const rotatedCsrf = extractCookieValue(rotatedCookies, 'aurelia_csrf') ?? '';

    // Replay OLD refresh token from cookies1 -> reuse detection revokes whole family
    const replayRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', buildCookieHeader(cookies1))
      .set('X-CSRF-Token', csrf1)
      .send({});
    expect(replayRes.status).toBe(401);

    // Subsequent use of rotatedCookies ALSO rejected because family was revoked!
    const compromisedRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', buildCookieHeader(rotatedCookies))
      .set('X-CSRF-Token', rotatedCsrf)
      .send({});
    expect(compromisedRes.status).toBe(401);

    // Multi-session login + logout + logout-all
    const sA = await request(app).post('/api/v1/auth/login').send({
      identifier: 'frank@authtest.local',
      password: STRONG_PASSWORD,
    });
    const sB = await request(app).post('/api/v1/auth/login').send({
      identifier: 'frank@authtest.local',
      password: STRONG_PASSWORD,
    });
    const cA = sA.headers['set-cookie'] as unknown as string[];
    const cB = sB.headers['set-cookie'] as unknown as string[];

    await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', buildCookieHeader(cA))
      .set('X-CSRF-Token', extractCookieValue(cA, 'aurelia_csrf') ?? '')
      .send({});
    const afterLogoutMe = await request(app)
      .get('/api/v1/users/me')
      .set('Cookie', buildCookieHeader(cA));
    expect(afterLogoutMe.status).toBe(401);

    const logoutAllRes = await request(app)
      .post('/api/v1/auth/logout-all')
      .set('Cookie', buildCookieHeader(cB))
      .set('X-CSRF-Token', extractCookieValue(cB, 'aurelia_csrf') ?? '')
      .send({});
    expect(logoutAllRes.status).toBe(200);

    const afterLogoutAllMe = await request(app)
      .get('/api/v1/users/me')
      .set('Cookie', buildCookieHeader(cB));
    expect(afterLogoutAllMe.status).toBe(401);
  });

  it('handles forgot-password, single-use reset-password, change-password, profile APIs, CSRF, CORS & NoSQL guards', async () => {
    const app = await registerAndVerifyUser('gina@authtest.local', '+919800000009');

    // Sign in so an active session exists before password reset
    const loginBeforeReset = await request(app).post('/api/v1/auth/login').send({
      identifier: 'gina@authtest.local',
      password: STRONG_PASSWORD,
    });
    const sessionBeforeCookies = loginBeforeReset.headers['set-cookie'] as unknown as string[];

    // Generic forgot-password response for unknown vs existing email
    const fpUnknown = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'nobody@authtest.local' });
    const fpReal = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'gina@authtest.local' });
    expect(fpUnknown.status).toBe(200);
    expect(fpReal.status).toBe(200);
    expect((fpUnknown.body as SuccessEnvelope<unknown>).message).toBe(
      (fpReal.body as SuccessEnvelope<unknown>).message,
    );

    const resetToken = emailService
      .getDevOutbox()
      .find((m) => m.to === 'gina@authtest.local' && m.subject.includes('Reset'))?.rawToken;
    expect(resetToken).toBeTruthy();

    // Reset password revokes existing sessions and does NOT set auth cookies
    const resetOk = await request(app).post('/api/v1/auth/reset-password').send({
      token: resetToken,
      newPassword: SECOND_PASSWORD,
      confirmNewPassword: SECOND_PASSWORD,
    });
    expect(resetOk.status).toBe(200);
    expect(
      extractCookieValue(
        (resetOk.headers['set-cookie'] as unknown as string[]) ?? [],
        'aurelia_access_token',
      ),
    ).toBeFalsy();

    // Prior session invalidated
    const oldSessionMe = await request(app)
      .get('/api/v1/users/me')
      .set('Cookie', buildCookieHeader(sessionBeforeCookies));
    expect(oldSessionMe.status).toBe(401);

    // Reusing reset token fails
    const reuseReset = await request(app).post('/api/v1/auth/reset-password').send({
      token: resetToken,
      newPassword: STRONG_PASSWORD,
      confirmNewPassword: STRONG_PASSWORD,
    });
    expect(reuseReset.status).toBe(400);

    // Sign in with new password
    const loginRes = await request(app).post('/api/v1/auth/login').send({
      identifier: 'gina@authtest.local',
      password: SECOND_PASSWORD,
    });
    expect(loginRes.status).toBe(200);
    const activeCookies = loginRes.headers['set-cookie'] as unknown as string[];
    const csrf = extractCookieValue(activeCookies, 'aurelia_csrf') ?? '';

    // CSRF rejection without X-CSRF-Token
    const csrfBlocked = await request(app)
      .patch('/api/v1/users/me')
      .set('Cookie', buildCookieHeader(activeCookies))
      .send({ firstName: 'Hacker' });
    expect(csrfBlocked.status).toBe(403);

    // Protected field update rejection
    const roleTamper = await request(app)
      .patch('/api/v1/users/me')
      .set('Cookie', buildCookieHeader(activeCookies))
      .set('X-CSRF-Token', csrf)
      .send({ role: 'admin' });
    expect(roleTamper.status).toBe(400);

    // Valid profile update & sessions listing
    const patchOk = await request(app)
      .patch('/api/v1/users/me')
      .set('Cookie', buildCookieHeader(activeCookies))
      .set('X-CSRF-Token', csrf)
      .send({ firstName: 'Geeta', preferences: { marketingEmails: true } });
    expect(patchOk.status).toBe(200);
    expect((patchOk.body as SuccessEnvelope<{ user: PublicUserDto }>).data.user.firstName).toBe(
      'Geeta',
    );

    const sessionsRes = await request(app)
      .get('/api/v1/users/me/sessions')
      .set('Cookie', buildCookieHeader(activeCookies));
    expect(sessionsRes.status).toBe(200);
    const sessionsBody = sessionsRes.body as SuccessEnvelope<{ sessions: UserSessionDto[] }>;
    expect(sessionsBody.data.sessions.length).toBeGreaterThanOrEqual(1);

    // Change password rejects reusing current password and invalid current password
    const wrongCurrent = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Cookie', buildCookieHeader(activeCookies))
      .set('X-CSRF-Token', csrf)
      .send({
        currentPassword: 'WrongPassword1!',
        newPassword: STRONG_PASSWORD,
        confirmNewPassword: STRONG_PASSWORD,
      });
    expect(wrongCurrent.status).toBe(401);

    const changeOk = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Cookie', buildCookieHeader(activeCookies))
      .set('X-CSRF-Token', csrf)
      .send({
        currentPassword: SECOND_PASSWORD,
        newPassword: STRONG_PASSWORD,
        confirmNewPassword: STRONG_PASSWORD,
      });
    expect(changeOk.status).toBe(200);

    // Expired JWT rejected cleanly
    const forgedPayload = Buffer.from(
      JSON.stringify({ sub: new mongoose.Types.ObjectId().toString() }),
    ).toString('base64url');
    const tamperedJwt = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer a.${forgedPayload}.c`);
    expect(tamperedJwt.status).toBe(401);

    // CORS untrusted origin rejected
    const badCors = await request(app)
      .get('/api/v1/auth/csrf')
      .set('Origin', 'https://untrusted-site.example');
    expect(badCors.status).toBe(403);

    // NoSQL operator injection rejected
    const nosqlRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: { $gt: '' }, password: 'x' });
    expect(nosqlRes.status).toBe(400);

    // Token verification check ensures valid TokenService behavior
    expect(tokenService.isValidSignedCsrfToken(csrf)).toBe(true);
    expect(tokenService.isValidSignedCsrfToken('forged.token')).toBe(false);
  });

  it('enforces login rate limiting cleanly on repeated attempts', async () => {
    const app = createApp();
    let lastStatus = 0;
    for (let i = 0; i < 11; i += 1) {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({
          identifier: `nobody${i}@authtest.local`,
          password: 'SomePassword1!',
        });
      lastStatus = res.status;
    }
    expect(lastStatus).toBe(429);
    const errBody = await request(app).post('/api/v1/auth/login').send({
      identifier: 'nobody@authtest.local',
      password: 'SomePassword1!',
    });
    expect((errBody.body as ErrorEnvelope).success).toBe(false);
  });
});
