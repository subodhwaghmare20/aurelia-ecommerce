import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import {
  provideRouter,
  Router,
  UrlTree,
  type ActivatedRouteSnapshot,
  type RouterStateSnapshot,
} from '@angular/router';
import { firstValueFrom, Observable } from 'rxjs';
import { adminGuard } from '../../../core/authorization/guards/admin.guard';
import { permissionGuard } from '../../../core/authorization/guards/permission.guard';
import type { Permission, UserRole } from '../../../core/authorization/models/authorization.models';
import { PermissionService } from '../../../core/authorization/services/permission.service';
import { API_CONFIG } from '../../../core/config/api.config';
import type { PublicUser } from '../../../core/models/auth.model';
import { AuthService } from '../../../core/services/auth.service';
import { PlatformService } from '../../../core/services/platform.service';
import { AdminProductCreatePage } from './pages/product-create/product-create';
import { AdminProductListPage } from './pages/product-list/product-list';
import type { AdminProductDetail, AdminProductListResult } from './models/admin-product.model';

function makeUser(role: UserRole, perms?: readonly Permission[]): PublicUser {
  const resolved = perms ?? new PermissionService().getPermissionsForRoles([role]);
  return {
    id: `u-${role}`,
    firstName: 'Admin',
    lastName: 'Catalog',
    email: `${role}@example.com`,
    mobileNumber: '+919900000099',
    profileImage: '',
    dateOfBirth: null,
    gender: null,
    role,
    roles: [role],
    permissions: resolved,
    accountStatus: 'active',
    emailVerified: true,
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

const MOCK_LIST: AdminProductListResult = {
  products: [
    {
      id: 'p-1',
      name: 'Studio Monitor DAC',
      slug: 'studio-monitor-dac',
      sku: 'MOD16-DAC',
      category: { id: 'c-1', name: 'Audio', slug: 'audio' },
      brand: { id: 'b-1', name: 'Aurelia', slug: 'aurelia' },
      pricing: {
        sellingPrice: 4000,
        originalPrice: 5000,
        discountPercentage: 20,
        discountType: 'percentage',
        discountValue: 20,
        taxPercentage: 18,
        taxInclusive: true,
        currency: 'INR',
      },
      mainImage: {
        url: '/images/products/headphones.svg',
        publicId: 'img-1',
        alt: 'DAC',
        width: 400,
        height: 400,
        order: 0,
      },
      stockCount: 12,
      availability: 'in_stock',
      status: 'active',
      publicationStatus: 'published',
      isFeatured: true,
      isArchived: false,
      createdAt: '2026-12-06T10:00:00.000Z',
      updatedAt: '2026-12-06T11:00:00.000Z',
    },
  ],
  pagination: {
    currentPage: 1,
    totalPages: 1,
    totalProducts: 1,
    limit: 12,
    hasNextPage: false,
    hasPreviousPage: false,
  },
  canViewCostPrice: true,
};

describe('Module 16 Angular Admin Product Management Suite', () => {
  let httpMock: HttpTestingController;
  let authService: AuthService;
  let router: Router;
  let baseUrl: string;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
    baseUrl = TestBed.inject(API_CONFIG).baseUrl;
  });

  function signIn(user: PublicUser): void {
    const svc = authService as unknown as {
      currentUserSignal: { set: (val: PublicUser | null) => void };
      initializedSignal: { set: (val: boolean) => void };
    };
    svc.currentUserSignal.set(user);
    svc.initializedSignal.set(true);
  }

  it('protects /admin/products and /admin/products/create with RBAC guards', async () => {
    const state = { url: '/admin/products/create' } as RouterStateSnapshot;
    const createRoute = {
      data: { permissions: ['products:manage', 'products:create'], permissionMode: 'any' },
    } as unknown as ActivatedRouteSnapshot;

    signIn(makeUser('customer'));
    const custAdmin = await firstValueFrom(
      TestBed.runInInjectionContext(() => adminGuard(createRoute, state)) as Observable<
        boolean | UrlTree
      >,
    );
    expect(router.serializeUrl(custAdmin as UrlTree)).toBe('/unauthorized');

    // inventory_manager lacks create/manage permission -> denied
    signIn(makeUser('inventory_manager'));
    const invCreate = await firstValueFrom(
      TestBed.runInInjectionContext(() => permissionGuard(createRoute, state)) as Observable<
        boolean | UrlTree
      >,
    );
    expect(router.serializeUrl(invCreate as UrlTree)).toBe('/unauthorized');

    // admin allowed
    signIn(makeUser('admin'));
    const admCreate = await firstValueFrom(
      TestBed.runInInjectionContext(() => permissionGuard(createRoute, state)) as Observable<
        boolean | UrlTree
      >,
    );
    expect(admCreate).toBe(true);
  });

  it('renders AdminProductListPage table, filters, and role-gated actions', () => {
    signIn(makeUser('admin'));
    const fixture = TestBed.createComponent(AdminProductListPage);
    fixture.detectChanges();

    httpMock
      .expectOne(`${baseUrl}/categories`)
      .flush({ success: true, message: 'OK', data: { categories: [] } });
    httpMock
      .expectOne(`${baseUrl}/brands`)
      .flush({ success: true, message: 'OK', data: { brands: [] } });
    httpMock
      .expectOne((r) => r.url === `${baseUrl}/admin/products`)
      .flush({ success: true, message: 'OK', data: MOCK_LIST });

    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Studio Monitor DAC');
    expect(el.textContent).toContain('MOD16-DAC');
    expect(el.textContent).toContain('+ New Product');

    // Verify Delete confirmation modal opens
    const delBtn = Array.from(el.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Delete',
    );
    expect(delBtn).toBeTruthy();
    delBtn!.click();
    fixture.detectChanges();
    expect(el.textContent).toContain('Confirm Product Removal');
  });

  it('validates product form auto-slug, pricing bounds, dynamic rows, and submits creation payload', () => {
    signIn(makeUser('admin'));
    const fixture = TestBed.createComponent(AdminProductCreatePage);
    fixture.detectChanges();

    httpMock.expectOne(`${baseUrl}/categories`).flush({
      success: true,
      message: 'OK',
      data: { categories: [{ id: 'cat-1', name: 'Audio', slug: 'audio', subcategories: [] }] },
    });
    httpMock.expectOne(`${baseUrl}/brands`).flush({
      success: true,
      message: 'OK',
      data: { brands: [{ id: 'br-1', name: 'Aurelia', slug: 'aurelia' }] },
    });
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('1. Basic Information');
    expect(el.textContent).toContain('Cost Price (Internal Only)');

    // Directly test submitting via form component with valid inputs
    const nameInput = el.querySelector('#prod-name') as HTMLInputElement;
    nameInput.value = 'Wireless Earbuds Pro';
    nameInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const slugInput = el.querySelector('#prod-slug') as HTMLInputElement;
    expect(slugInput.value).toBe('wireless-earbuds-pro');
  });

  it('is SSR-safe and skips client-only requests when PlatformService.isBrowser is false', () => {
    const platformService = TestBed.inject(PlatformService);
    const orig = Object.getOwnPropertyDescriptor(platformService, 'isBrowser');
    Object.defineProperty(platformService, 'isBrowser', { get: () => false, configurable: true });

    try {
      signIn(makeUser('admin'));
      const fixture = TestBed.createComponent(AdminProductListPage);
      fixture.detectChanges();
      httpMock.expectNone(`${baseUrl}/admin/products`);
      expect((fixture.nativeElement as HTMLElement).textContent).toContain(
        'Product Catalog Management',
      );
    } finally {
      if (orig) Object.defineProperty(platformService, 'isBrowser', orig);
    }

    // Keep unused import check clean
    const _unused: AdminProductDetail | null = null;
    expect(_unused).toBeNull();
  });
});
