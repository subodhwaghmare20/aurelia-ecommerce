import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { ADMIN_PANEL_ROLES, USER_ROLES } from '../../../authorization/constants/roles';
import { permissionService } from '../../../authorization/services/permission.service';
import { envConfig } from '../../../config/env.config';
import { passwordService } from '../../../modules/auth/services/password.service';
import { tokenService } from '../../../modules/auth/services/token.service';
import {
  paiseToRupees,
  resolveEffectiveTaxBps,
  rupeesToPaise,
} from '../../cart/config/cart-rules.config';
import { computeProportionalRefundForItemUnits } from '../../returns/services/return-eligibility.service';
import { redactSensitiveData, sanitizeRedirectUrl } from '../../security/utils/redaction.util';

describe('Module 24 Backend Pure Unit Tests: Auth, RBAC, Pricing, Refunds & Security', () => {
  it('enforces isolated test database configuration distinct from dev/prod URIs', () => {
    expect(envConfig.isTest).toBe(true);
    expect(envConfig.mongoDbUri).toMatch(/(_test|-test)(\?|$)/i);
  });

  it('hashes and verifies passwords with Argon2id and detects incorrect passwords', async () => {
    const plain = 'QA!StrongPass#2026';
    const hash = await passwordService.hashPassword(plain);

    expect(hash).toContain('$argon2id$');
    expect(hash).not.toContain(plain);
    expect(await passwordService.verifyPassword(hash, plain)).toBe(true);
    expect(await passwordService.verifyPassword(hash, 'WrongPassword#2026')).toBe(false);
    expect(await passwordService.verifyPassword('corrupted-hash', plain)).toBe(false);
  });

  it('signs access JWTs with issuer/audience and rejects tampered or wrong-secret tokens', () => {
    const token = tokenService.signAccessToken({
      userId: '507f1f77bcf86cd799439011',
      sessionId: '507f1f77bcf86cd799439012',
      role: 'customer',
      roles: ['customer'],
      authorizationVersion: 1,
      emailVerified: true,
    });

    const verified = tokenService.verifyAccessToken(token);
    expect(verified.sub).toBe('507f1f77bcf86cd799439011');
    expect(verified.sid).toBe('507f1f77bcf86cd799439012');
    expect(verified.role).toBe('customer');

    const parts = token.split('.');
    const tamperedPayload = Buffer.from(
      JSON.stringify({ ...verified, roles: ['super_admin'], role: 'super_admin' }),
    ).toString('base64url');
    expect(() =>
      tokenService.verifyAccessToken(`${parts[0]}.${tamperedPayload}.${parts[2]}`),
    ).toThrow();

    const wrongKeyToken = jwt.sign(
      { sub: '507f1f77bcf86cd799439011', sid: '507f1f77bcf86cd799439012' },
      'unrelated-wrong-secret-0123456789abcdef',
      { issuer: envConfig.jwtIssuer, audience: envConfig.jwtAudience },
    );
    expect(() => tokenService.verifyAccessToken(wrongKeyToken)).toThrow();
  });

  it('enforces RBAC role hierarchy and strict customer/manager permission isolation', () => {
    expect(USER_ROLES).toContain('customer');
    expect(ADMIN_PANEL_ROLES).not.toContain('customer');

    const customerPerms = permissionService.getPermissionsForRoles(['customer']);
    expect(customerPerms).toContain('cart:manage:own');
    expect(customerPerms).toContain('privacy:export:own');
    expect(customerPerms).not.toContain('dashboard:read');
    expect(customerPerms).not.toContain('roles:assign');
    expect(customerPerms).not.toContain('audit-logs:read');

    const invPerms = permissionService.getPermissionsForRoles(['inventory_manager']);
    expect(invPerms).toContain('inventory:read');
    expect(invPerms).not.toContain('roles:assign');
    expect(invPerms).not.toContain('refunds:process');

    expect(permissionService.resolvePrimaryRole(['customer', 'super_admin'])).toBe('super_admin');
  });

  it('converts INR integer minor units accurately without floating-point drift', () => {
    expect(rupeesToPaise(19.99)).toBe(1999);
    expect(rupeesToPaise(-5)).toBe(0);
    expect(rupeesToPaise(Number.NaN)).toBe(0);
    expect(paiseToRupees(1999)).toBe(19.99);
    expect(paiseToRupees(14950)).toBe(149.5);

    expect(resolveEffectiveTaxBps(undefined, 'books')).toBe(0);
    expect(resolveEffectiveTaxBps(undefined, 'fashion')).toBe(1200);
    expect(resolveEffectiveTaxBps(5, 'electronics')).toBe(500);
    expect(resolveEffectiveTaxBps(undefined, 'unknown-cat')).toBe(1800);
  });

  it('allocates proportional partial refunds across multi-unit returns without over-refunding cents', () => {
    // 100 paise divided across 3 items across 3 separate 1-unit returns:
    // cumulative floor splits cleanly: 33 + 33 + 34 = 100 (exact total, zero penny drift)
    const unit1 = computeProportionalRefundForItemUnits({
      lineNetPaidPaise: 100,
      orderedQuantity: 3,
      alreadyClaimedQuantity: 0,
      targetQuantity: 1,
      restockingFeePercentage: 0,
    });
    const unit2 = computeProportionalRefundForItemUnits({
      lineNetPaidPaise: 100,
      orderedQuantity: 3,
      alreadyClaimedQuantity: 1,
      targetQuantity: 1,
      restockingFeePercentage: 0,
    });
    const unit3 = computeProportionalRefundForItemUnits({
      lineNetPaidPaise: 100,
      orderedQuantity: 3,
      alreadyClaimedQuantity: 2,
      targetQuantity: 1,
      restockingFeePercentage: 0,
    });

    expect(unit1 + unit2 + unit3).toBe(100);

    const withRestocking = computeProportionalRefundForItemUnits({
      lineNetPaidPaise: 10000,
      orderedQuantity: 2,
      alreadyClaimedQuantity: 0,
      targetQuantity: 1,
      restockingFeePercentage: 10,
    });
    expect(withRestocking).toBe(4500);
  });

  it('redacts credentials/PII and neutralizes open-redirect/XSS URL payloads', () => {
    const clean = redactSensitiveData({
      passwordHash: 'argon2-secret',
      razorpayWebhookSecret: 'whsec_1234',
      customer: { email: 'alice@example.com', phone: '+919876543210' },
    }) as {
      passwordHash: string;
      razorpayWebhookSecret: string;
      customer: { email: string; phone: string };
    };

    expect(clean.passwordHash).toBe('[REDACTED]');
    expect(clean.razorpayWebhookSecret).toBe('[REDACTED]');
    expect(clean.customer.email).toBe('al***@example.com');
    expect(clean.customer.phone).toBe('***3210');

    expect(sanitizeRedirectUrl('/account/orders?page=2')).toBe('/account/orders?page=2');
    expect(sanitizeRedirectUrl('https://evil.invalid/phish')).toBeNull();
    expect(sanitizeRedirectUrl('//evil.invalid/phish')).toBeNull();
    expect(sanitizeRedirectUrl('javascript:alert(1)')).toBeNull();
  });
});
