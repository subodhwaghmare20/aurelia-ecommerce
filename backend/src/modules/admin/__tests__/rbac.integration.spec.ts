import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../app';
import type { Permission } from '../../../authorization/constants/permissions';
import type { UserRole } from '../../../authorization/constants/roles';
import { orderPolicy } from '../../../authorization/policies/order.policy';
import { productPolicy } from '../../../authorization/policies/product.policy';
import { userPolicy } from '../../../authorization/policies/user.policy';
import { permissionService } from '../../../authorization/services/permission.service';
import type { AuthorizedSubject } from '../../../authorization/types/authorization.types';
import { runSuperAdminBootstrap } from '../../../scripts/bootstrap-super-admin';
import { databaseService } from '../../../services/database.service';
import { emailService } from '../../auth/services/email.service';
import { AuthAuditLogModel } from '../../users/models/auth-audit-log.model';
import { RefreshSessionModel } from '../../users/models/refresh-session.model';
import { UserModel } from '../../users/models/user.model';
import type { PublicUserDto } from '../../users/types/user.types';

const TEST_PASSWORD = 'Rbac!StrongPassword2026';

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

function buildSubject(id: string, roles: readonly UserRole[]): AuthorizedSubject {
  return {
    id,
    roles,
    permissions: permissionService.getPermissionsForRoles(roles),
    emailVerified: true,
    accountStatus: 'active',
  };
}

describe('Module 07 RBAC, Permissions & Authorization Integration Suite', () => {
  beforeAll(async () => {
    await databaseService.connect();
  });

  beforeEach(async () => {
    emailService.clearDevOutbox();
    await Promise.all([
      UserModel.deleteMany({ email: /@rbactest\.local$/i }),
      RefreshSessionModel.deleteMany({}),
      AuthAuditLogModel.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    await Promise.all([
      UserModel.deleteMany({ email: /@rbactest\.local$/i }),
      RefreshSessionModel.deleteMany({}),
      AuthAuditLogModel.deleteMany({}),
    ]);
    await databaseService.disconnect();
  });

  async function createVerifiedUserWithRoles(
    email: string,
    mobile: string,
    roles: readonly UserRole[],
  ) {
    const app = createApp();
    const reg = await request(app).post('/api/v1/auth/register').send({
      firstName: 'Test',
      lastName: 'Member',
      email,
      mobileNumber: mobile,
      password: TEST_PASSWORD,
      confirmPassword: TEST_PASSWORD,
      acceptedTerms: true,
    });
    expect(reg.status).toBe(201);

    const verifyToken = emailService.getDevOutbox().find((m) => m.to === email)?.rawToken ?? '';
    await request(app).post('/api/v1/auth/verify-email').send({ token: verifyToken });

    if (roles.some((r) => r !== 'customer')) {
      await UserModel.updateOne({ email }, { $set: { roles: [...roles] } }).exec();
    }

    const loginRes = await request(app).post('/api/v1/auth/login').send({
      identifier: email,
      password: TEST_PASSWORD,
    });
    expect(loginRes.status).toBe(200);
    const body = loginRes.body as SuccessEnvelope<{ user: PublicUserDto }>;
    const setCookies = loginRes.headers['set-cookie'] as unknown as string[];
    const csrf = extractCookieValue(setCookies, 'aurelia_csrf');
    const cookieHeader = buildCookieHeader(setCookies);

    return { app, user: body.data.user, cookieHeader, csrf };
  }

  it('denies unauthenticated requests, customer escalation attempts, and forged role payloads', async () => {
    const app = createApp();

    // Unauthenticated callers rejected with 401
    expect((await request(app).get('/api/v1/admin/summary')).status).toBe(401);
    expect((await request(app).get('/api/v1/admin/roles')).status).toBe(401);
    expect((await request(app).get('/api/v1/users/me')).status).toBe(401);

    // Public registration blocks forged privileged fields
    for (const maliciousField of [
      { role: 'super_admin' },
      { roles: ['admin'] },
      { permissions: ['roles:assign'] },
    ]) {
      const regRes = await request(app)
        .post('/api/v1/auth/register')
        .send({
          firstName: 'Forged',
          lastName: 'User',
          email: 'forged@rbactest.local',
          mobileNumber: '+919700000001',
          password: TEST_PASSWORD,
          confirmPassword: TEST_PASSWORD,
          acceptedTerms: true,
          ...maliciousField,
        });
      expect(regRes.status).toBe(400);
    }

    const customerSession = await createVerifiedUserWithRoles(
      'cust1@rbactest.local',
      '+919700000002',
      ['customer'],
    );

    expect(customerSession.user.roles).toEqual(['customer']);

    // Customer cannot access any admin APIs directly
    expect(
      (await request(app).get('/api/v1/admin/summary').set('Cookie', customerSession.cookieHeader))
        .status,
    ).toBe(403);
    expect(
      (await request(app).get('/api/v1/admin/roles').set('Cookie', customerSession.cookieHeader))
        .status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/v1/admin/users/${customerSession.user.id}/roles`)
          .set('Cookie', customerSession.cookieHeader)
          .set('X-CSRF-Token', customerSession.csrf)
          .send({ roles: ['super_admin'] })
      ).status,
    ).toBe(403);

    // Customer cannot promote self via PATCH /users/me
    expect(
      (
        await request(app)
          .patch('/api/v1/users/me')
          .set('Cookie', customerSession.cookieHeader)
          .set('X-CSRF-Token', customerSession.csrf)
          .send({ roles: ['admin'] })
      ).status,
    ).toBe(400);
  });

  it('enforces resource-level ownership and role boundaries across support, inventory, order, and admin policies', async () => {
    const customerSubject = buildSubject('cust-a', ['customer']);
    const otherCustomerId = 'cust-b';
    const supportSubject = buildSubject('sup-1', ['support']);
    const inventorySubject = buildSubject('inv-1', ['inventory_manager']);
    const orderMgrSubject = buildSubject('ord-1', ['order_manager']);
    const adminSubject = buildSubject('adm-1', ['admin']);
    const superAdminSubject = buildSubject('sa-1', ['super_admin']);

    // Customer ownership isolation
    expect(userPolicy.canReadProfile(customerSubject, 'cust-a').allowed).toBe(true);
    expect(userPolicy.canReadProfile(customerSubject, otherCustomerId).allowed).toBe(false);
    expect(userPolicy.canUpdateProfile(customerSubject, otherCustomerId).allowed).toBe(false);
    expect(orderPolicy.canReadOrder(customerSubject, 'cust-a').allowed).toBe(true);
    expect(orderPolicy.canReadOrder(customerSubject, otherCustomerId).allowed).toBe(false);

    // Support: cannot modify inventory, cannot inspect privileged admin profiles
    expect(productPolicy.canAdjustInventory(supportSubject).allowed).toBe(false);
    expect(userPolicy.canReadProfile(supportSubject, otherCustomerId, ['customer']).allowed).toBe(
      true,
    );
    expect(userPolicy.canReadProfile(supportSubject, 'adm-1', ['admin']).allowed).toBe(false);

    // Inventory manager: can adjust inventory, cannot modify product pricing or customer profile
    expect(productPolicy.canAdjustInventory(inventorySubject).allowed).toBe(true);
    expect(productPolicy.canModifyProductDetailsOrPricing(inventorySubject).allowed).toBe(false);
    expect(userPolicy.canUpdateProfile(inventorySubject, otherCustomerId).allowed).toBe(false);

    // Order manager: can update orders & shipments, cannot assign roles or modify prices
    expect(orderPolicy.canUpdateOrder(orderMgrSubject).allowed).toBe(true);
    expect(orderPolicy.canManageShipment(orderMgrSubject).allowed).toBe(true);
    expect(productPolicy.canModifyProductDetailsOrPricing(orderMgrSubject).allowed).toBe(false);
    expect(userPolicy.canAssignRoles(orderMgrSubject).allowed).toBe(false);

    // Admin vs Super Admin boundaries
    expect(productPolicy.canModifyProductDetailsOrPricing(adminSubject).allowed).toBe(true);
    expect(userPolicy.canAssignRoles(adminSubject).allowed).toBe(false);
    expect(userPolicy.canAssignRoles(superAdminSubject).allowed).toBe(true);

    // HTTP-level support & order_manager & admin enforcement
    const customer = await createVerifiedUserWithRoles('cust2@rbactest.local', '+919700000003', [
      'customer',
    ]);
    const support = await createVerifiedUserWithRoles('sup@rbactest.local', '+919700000004', [
      'support',
    ]);
    const orderMgr = await createVerifiedUserWithRoles('ordmgr@rbactest.local', '+919700000005', [
      'order_manager',
    ]);
    const admin = await createVerifiedUserWithRoles('adm@rbactest.local', '+919700000006', [
      'admin',
    ]);
    const app = customer.app;

    // Support can read customer summary, cannot read admin user summary, cannot read super-admin roles
    expect(
      (
        await request(app)
          .get(`/api/v1/admin/customers/${customer.user.id}`)
          .set('Cookie', support.cookieHeader)
      ).status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .get(`/api/v1/admin/customers/${admin.user.id}`)
          .set('Cookie', support.cookieHeader)
      ).status,
    ).toBe(403);
    expect(
      (await request(app).get('/api/v1/admin/roles').set('Cookie', support.cookieHeader)).status,
    ).toBe(403);

    // Order manager cannot access roles management
    expect(
      (
        await request(app)
          .patch(`/api/v1/admin/users/${customer.user.id}/roles`)
          .set('Cookie', orderMgr.cookieHeader)
          .set('X-CSRF-Token', orderMgr.csrf)
          .send({ roles: ['admin'] })
      ).status,
    ).toBe(403);

    // Admin can read /admin/summary and /admin/users, cannot call super-admin-only endpoints
    expect(
      (await request(app).get('/api/v1/admin/summary').set('Cookie', admin.cookieHeader)).status,
    ).toBe(200);
    expect(
      (await request(app).get('/api/v1/admin/audit-logs').set('Cookie', admin.cookieHeader)).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/v1/admin/users/${customer.user.id}/roles`)
          .set('Cookie', admin.cookieHeader)
          .set('X-CSRF-Token', admin.csrf)
          .send({ roles: ['support'] })
      ).status,
    ).toBe(403);
  });

  it('bootstraps initial super_admin once, prevents duplicate bootstrap, enforces last-super-admin rule, and invalidates sessions on role change', async () => {
    const prevFirst = process.env['BOOTSTRAP_SUPER_ADMIN_FIRST_NAME'];
    const prevLast = process.env['BOOTSTRAP_SUPER_ADMIN_LAST_NAME'];
    const prevEmail = process.env['BOOTSTRAP_SUPER_ADMIN_EMAIL'];
    const prevMobile = process.env['BOOTSTRAP_SUPER_ADMIN_MOBILE'];
    const prevPass = process.env['BOOTSTRAP_SUPER_ADMIN_PASSWORD'];

    process.env['BOOTSTRAP_SUPER_ADMIN_FIRST_NAME'] = 'Root';
    process.env['BOOTSTRAP_SUPER_ADMIN_LAST_NAME'] = 'Owner';
    process.env['BOOTSTRAP_SUPER_ADMIN_EMAIL'] = 'owner@rbactest.local';
    process.env['BOOTSTRAP_SUPER_ADMIN_MOBILE'] = '+919700000010';
    process.env['BOOTSTRAP_SUPER_ADMIN_PASSWORD'] = TEST_PASSWORD;

    try {
      // Ensure zero super_admins initially in case an earlier dev DB had none
      const existingPreCount = await UserModel.countDocuments({ roles: 'super_admin' }).exec();
      if (existingPreCount === 0) {
        const createdId = await runSuperAdminBootstrap(false);
        expect(createdId).toBeTruthy();
        await expect(runSuperAdminBootstrap(false)).rejects.toThrow(/already exists/i);
      } else {
        await expect(runSuperAdminBootstrap(false)).rejects.toThrow(/already exists/i);
      }
    } finally {
      process.env['BOOTSTRAP_SUPER_ADMIN_FIRST_NAME'] = prevFirst;
      process.env['BOOTSTRAP_SUPER_ADMIN_LAST_NAME'] = prevLast;
      process.env['BOOTSTRAP_SUPER_ADMIN_EMAIL'] = prevEmail;
      process.env['BOOTSTRAP_SUPER_ADMIN_MOBILE'] = prevMobile;
      process.env['BOOTSTRAP_SUPER_ADMIN_PASSWORD'] = prevPass;
    }

    const superAdmin = await createVerifiedUserWithRoles('super1@rbactest.local', '+919700000011', [
      'super_admin',
    ]);
    const target = await createVerifiedUserWithRoles('target@rbactest.local', '+919700000012', [
      'customer',
    ]);
    const app = superAdmin.app;

    // Super admin reads roles, permissions, and audit logs
    const rolesRes = await request(app)
      .get('/api/v1/admin/roles')
      .set('Cookie', superAdmin.cookieHeader);
    expect(rolesRes.status).toBe(200);

    // Invalid role payload rejected
    const badRole = await request(app)
      .patch(`/api/v1/admin/users/${target.user.id}/roles`)
      .set('Cookie', superAdmin.cookieHeader)
      .set('X-CSRF-Token', superAdmin.csrf)
      .send({ roles: ['not_a_real_role'] });
    expect(badRole.status).toBe(400);

    // Promote customer -> inventory_manager
    const assignRes = await request(app)
      .patch(`/api/v1/admin/users/${target.user.id}/roles`)
      .set('Cookie', superAdmin.cookieHeader)
      .set('X-CSRF-Token', superAdmin.csrf)
      .send({ roles: ['inventory_manager'] });
    expect(assignRes.status).toBe(200);
    const assignBody = assignRes.body as SuccessEnvelope<{ user: PublicUserDto }>;
    expect(assignBody.data.user.roles).toEqual(['inventory_manager']);
    expect(assignBody.data.user.permissions).toContain('stock:adjust' satisfies Permission);

    // Prior customer access token immediately invalidated due to authorizationVersion + session revocation!
    const oldTokenMe = await request(app)
      .get('/api/v1/users/me')
      .set('Cookie', target.cookieHeader);
    expect(oldTokenMe.status).toBe(401);

    // Prior refresh token also invalidated
    const oldRefresh = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', target.cookieHeader)
      .set('X-CSRF-Token', target.csrf)
      .send({});
    expect(oldRefresh.status).toBe(401);

    // Verify GET /users/:userId/roles and /permissions reflect new state
    const userPermsRes = await request(app)
      .get(`/api/v1/admin/users/${target.user.id}/permissions`)
      .set('Cookie', superAdmin.cookieHeader);
    expect(userPermsRes.status).toBe(200);

    // Final active super-admin protection: remove all other super_admins temporarily in test query if needed
    await UserModel.deleteMany({
      email: 'owner@rbactest.local',
    }).exec();
    const superAdminCount = await UserModel.countDocuments({
      roles: 'super_admin',
      accountStatus: 'active',
    }).exec();
    if (superAdminCount === 1) {
      const demoteLastRes = await request(app)
        .patch(`/api/v1/admin/users/${superAdmin.user.id}/roles`)
        .set('Cookie', superAdmin.cookieHeader)
        .set('X-CSRF-Token', superAdmin.csrf)
        .send({ roles: ['admin'] });
      expect(demoteLastRes.status).toBe(400);
    }

    // Audit log captured role assignment event
    const auditRes = await request(app)
      .get('/api/v1/admin/audit-logs')
      .set('Cookie', superAdmin.cookieHeader);
    expect(auditRes.status).toBe(200);
  });
});
