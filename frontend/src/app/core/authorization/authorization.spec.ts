import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  provideRouter,
  Router,
  UrlTree,
  type ActivatedRouteSnapshot,
  type RouterStateSnapshot,
} from '@angular/router';
import { firstValueFrom, Observable } from 'rxjs';
import { API_CONFIG } from '../config/api.config';
import type { PublicUser } from '../models/auth.model';
import { AuthService } from '../services/auth.service';
import { HasPermissionDirective } from './directives/has-permission.directive';
import { adminGuard } from './guards/admin.guard';
import { permissionGuard } from './guards/permission.guard';
import { roleGuard } from './guards/role.guard';
import type { Permission, UserRole } from './models/authorization.models';
import { AuthorizationService } from './services/authorization.service';
import { PermissionService } from './services/permission.service';

@Component({
  selector: 'app-rbac-directive-host',
  standalone: true,
  imports: [HasPermissionDirective],
  template: `
    <button *appHasPermission="'products:manage'" id="btn-add-product" type="button">
      Add Product
    </button>
    <button *appHasPermission="'roles:assign'" id="btn-assign-roles" type="button">
      Assign Roles
    </button>
    <button
      *appHasPermission="['inventory:manage', 'inventory:update']; mode: 'any'"
      id="btn-inventory"
      type="button"
    >
      Inventory
    </button>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class RbacDirectiveHostComponent {}

function makeUser(role: UserRole, verified = true): PublicUser {
  const perms = new PermissionService().getPermissionsForRoles([role]);
  return {
    id: `u-${role}`,
    firstName: 'Role',
    lastName: 'Tester',
    email: `${role}@example.com`,
    mobileNumber: '+919900000099',
    profileImage: '',
    dateOfBirth: null,
    gender: null,
    role,
    roles: [role],
    permissions: perms,
    accountStatus: 'active',
    emailVerified: verified,
    mobileVerified: false,
    preferences: {
      preferredLanguage: 'en',
      preferredCurrency: 'INR',
      marketingEmails: false,
      notifications: { orderUpdates: true, promotions: false, securityAlerts: true },
    },
    lastLoginAt: null,
    passwordChangedAt: null,
    activatedAt: null,
    lastActivityAt: null,
    createdAt: '2026-12-06T00:00:00.000Z',
    updatedAt: '2026-12-06T00:00:00.000Z',
  };
}

describe('Module 07 Frontend RBAC Authorization Suite', () => {
  let httpMock: HttpTestingController;
  let authService: AuthService;
  let authorizationService: AuthorizationService;
  let router: Router;
  let baseUrl: string;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RbacDirectiveHostComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
    authorizationService = TestBed.inject(AuthorizationService);
    router = TestBed.inject(Router);
    baseUrl = TestBed.inject(API_CONFIG).baseUrl;
  });

  afterEach(() => {
    httpMock.verify();
  });

  function signInAs(role: UserRole, verified = true): void {
    authService
      .login({ identifier: `${role}@example.com`, password: 'x', rememberMe: false })
      .subscribe();
    httpMock.expectOne(`${baseUrl}/auth/login`).flush({
      success: true,
      message: 'ok',
      data: {
        user: makeUser(role, verified),
        requiresEmailVerification: !verified,
        csrfToken: 'csrf-rbac',
      },
    });
  }

  it('derives permissions and evaluates roleGuard, permissionGuard, and adminGuard cleanly', async () => {
    // Customer denied on admin routes and role/permission restricted routes
    signInAs('customer', true);
    expect(authorizationService.isAdminStaff()).toBe(false);
    expect(authorizationService.hasPermission('products:manage')).toBe(false);
    expect(authorizationService.hasPermission('profile:read:own')).toBe(true);

    const state = { url: '/admin/roles' } as RouterStateSnapshot;
    const roleRoute = {
      data: { roles: ['super_admin'] as readonly UserRole[] },
    } as unknown as ActivatedRouteSnapshot;
    const permRoute = {
      data: { permissions: ['products:manage'] as readonly Permission[], permissionMode: 'all' },
    } as unknown as ActivatedRouteSnapshot;

    const custAdminRes = await firstValueFrom(
      TestBed.runInInjectionContext(() => adminGuard(roleRoute, state)) as Observable<
        boolean | UrlTree
      >,
    );
    expect(router.serializeUrl(custAdminRes as UrlTree)).toBe('/unauthorized');

    const custPermRes = await firstValueFrom(
      TestBed.runInInjectionContext(() => permissionGuard(permRoute, state)) as Observable<
        boolean | UrlTree
      >,
    );
    expect(router.serializeUrl(custPermRes as UrlTree)).toBe('/unauthorized');

    // Unverified admin redirected to /verify-email
    signInAs('admin', false);
    const unverifiedAdminRes = await firstValueFrom(
      TestBed.runInInjectionContext(() => adminGuard(roleRoute, state)) as Observable<
        boolean | UrlTree
      >,
    );
    expect(router.serializeUrl(unverifiedAdminRes as UrlTree)).toContain('/verify-email');

    // Verified admin allowed on products:manage, denied on super_admin-only roleGuard
    signInAs('admin', true);
    expect(authorizationService.isAdminStaff()).toBe(true);
    const admPermRes = await firstValueFrom(
      TestBed.runInInjectionContext(() => permissionGuard(permRoute, state)) as Observable<
        boolean | UrlTree
      >,
    );
    expect(admPermRes).toBe(true);

    const admSuperRoleRes = await firstValueFrom(
      TestBed.runInInjectionContext(() => roleGuard(roleRoute, state)) as Observable<
        boolean | UrlTree
      >,
    );
    expect(router.serializeUrl(admSuperRoleRes as UrlTree)).toBe('/unauthorized');

    // Super admin allowed everywhere
    signInAs('super_admin', true);
    const superRoleRes = await firstValueFrom(
      TestBed.runInInjectionContext(() => roleGuard(roleRoute, state)) as Observable<
        boolean | UrlTree
      >,
    );
    expect(superRoleRes).toBe(true);
  });

  it('toggles DOM elements reactively with *appHasPermission across roles and logout', () => {
    const fixture = TestBed.createComponent(RbacDirectiveHostComponent);
    const el = fixture.nativeElement as HTMLElement;

    // Customer sees none of the admin buttons
    signInAs('customer', true);
    fixture.detectChanges();
    expect(el.querySelector('#btn-add-product')).toBeNull();
    expect(el.querySelector('#btn-assign-roles')).toBeNull();
    expect(el.querySelector('#btn-inventory')).toBeNull();

    // Inventory manager sees ONLY Inventory button
    signInAs('inventory_manager', true);
    fixture.detectChanges();
    expect(el.querySelector('#btn-add-product')).toBeNull();
    expect(el.querySelector('#btn-assign-roles')).toBeNull();
    expect(el.querySelector('#btn-inventory')).toBeTruthy();

    // Admin sees Add Product & Inventory, NOT Assign Roles
    signInAs('admin', true);
    fixture.detectChanges();
    expect(el.querySelector('#btn-add-product')).toBeTruthy();
    expect(el.querySelector('#btn-inventory')).toBeTruthy();
    expect(el.querySelector('#btn-assign-roles')).toBeNull();

    // Super admin sees ALL including Assign Roles
    signInAs('super_admin', true);
    fixture.detectChanges();
    expect(el.querySelector('#btn-assign-roles')).toBeTruthy();

    // Logout removes privileged views immediately
    authService.clearClientAuthState();
    fixture.detectChanges();
    expect(el.querySelector('#btn-add-product')).toBeNull();
    expect(el.querySelector('#btn-assign-roles')).toBeNull();
    expect(el.querySelector('#btn-inventory')).toBeNull();
  });
});
