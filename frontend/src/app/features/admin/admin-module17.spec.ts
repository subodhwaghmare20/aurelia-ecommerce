import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { API_CONFIG } from '../../core/config/api.config';
import type { Permission, UserRole } from '../../core/authorization/models/authorization.models';
import { PermissionService } from '../../core/authorization/services/permission.service';
import type { PublicUser } from '../../core/models/auth.model';
import { AuthService } from '../../core/services/auth.service';
import { PlatformService } from '../../core/services/platform.service';
import { AdminBrandsPage } from './brands/admin-brands';
import { AdminCategoriesPage } from './categories/admin-categories';
import { AdminInventoryDashboardPage } from './inventory/pages/inventory-dashboard/inventory-dashboard';
import { AdminInventoryReceivePage } from './inventory/pages/inventory-receive/inventory-receive';
import { AdminInventoryTransfersPage } from './inventory/pages/inventory-transfers/inventory-transfers';
import { AdminInventoryWarehousesPage } from './inventory/pages/inventory-warehouses/inventory-warehouses';

function makeUser(role: UserRole, overridePerms?: readonly Permission[]): PublicUser {
  const perms = overridePerms ?? new PermissionService().getPermissionsForRoles([role]);
  return {
    id: `u-${role}`,
    firstName: 'Admin',
    lastName: role,
    email: `${role}@example.com`,
    mobileNumber: '+919900000001',
    profileImage: '',
    dateOfBirth: null,
    gender: null,
    role,
    roles: [role],
    permissions: perms,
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

describe('Module 17 Admin Category, Brand, Warehouse & Inventory UI', () => {
  let httpMock: HttpTestingController;
  let currentUser: PublicUser | null = null;
  let permissionService: PermissionService;

  beforeEach(() => {
    currentUser = makeUser('admin');
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_CONFIG, useValue: { baseUrl: 'http://localhost:3000/api/v1' } },
        { provide: PlatformService, useValue: { isBrowser: () => false } },
        {
          provide: AuthService,
          useValue: {
            user: () => currentUser,
            isAuthenticated: () => currentUser !== null,
            logout: () => undefined,
          },
        },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    permissionService = TestBed.inject(PermissionService);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('grants Module 17 permissions cleanly by role and protects admin-only operations', () => {
    const granted = currentUser?.permissions ?? [];
    expect(permissionService.hasPermission(granted, 'categories:read')).toBe(true);
    expect(permissionService.hasPermission(granted, 'inventory:view_cost')).toBe(true);
    expect(permissionService.hasPermission(granted, 'warehouses:create')).toBe(true);

    const invMgrPerms = permissionService.getPermissionsForRoles(['inventory_manager']);
    expect(invMgrPerms).toContain('inventory:receive');
    expect(invMgrPerms).toContain('inventory:transfer');
    expect(invMgrPerms).not.toContain('inventory:view_cost');
    expect(invMgrPerms).not.toContain('categories:delete');
  });

  it('renders hierarchical categories and loads data from admin categories API', () => {
    const fixture = TestBed.createComponent(AdminCategoriesPage);
    fixture.detectChanges();

    const req = httpMock.expectOne('http://localhost:3000/api/v1/admin/categories');
    expect(req.request.method).toBe('GET');
    req.flush({
      success: true,
      message: 'ok',
      data: {
        summary: { total: 2, active: 2, inactive: 0, archived: 0, rootCount: 1 },
        flat: [
          {
            id: 'c1',
            name: 'Electronics',
            slug: 'electronics',
            description: 'Main',
            image: { url: '/images/categories/electronics.svg', alt: 'Electronics' },
            bannerImage: null,
            parentCategoryId: null,
            parentCategoryName: null,
            status: 'active',
            isArchived: false,
            archivedAt: null,
            displayOrder: 0,
            seo: { title: 'Electronics', description: 'Main' },
            productCount: 4,
            directChildCount: 1,
            subcategories: [],
            createdAt: '2026-12-06T00:00:00.000Z',
            updatedAt: '2026-12-06T00:00:00.000Z',
          },
        ],
        tree: [
          {
            id: 'c1',
            name: 'Electronics',
            slug: 'electronics',
            description: 'Main',
            image: { url: '/images/categories/electronics.svg', alt: 'Electronics' },
            bannerImage: null,
            parentCategoryId: null,
            parentCategoryName: null,
            status: 'active',
            isArchived: false,
            archivedAt: null,
            displayOrder: 0,
            seo: { title: 'Electronics', description: 'Main' },
            productCount: 4,
            directChildCount: 1,
            subcategories: [],
            createdAt: '2026-12-06T00:00:00.000Z',
            updatedAt: '2026-12-06T00:00:00.000Z',
          },
        ],
      },
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Electronics');
  });

  it('renders AdminBrandsPage and loads paginated brands', () => {
    const fixture = TestBed.createComponent(AdminBrandsPage);
    fixture.detectChanges();

    const req = httpMock.expectOne('http://localhost:3000/api/v1/admin/brands?page=1&limit=20');
    req.flush({
      success: true,
      message: 'ok',
      data: {
        summary: { total: 1, active: 1, inactive: 0, archived: 0 },
        pagination: { page: 1, limit: 20, totalItems: 1, totalPages: 1 },
        brands: [
          {
            id: 'b1',
            name: 'Aurelia Audio',
            slug: 'aurelia-audio',
            description: 'Audio',
            logoUrl: '',
            logoPublicId: '',
            bannerImage: null,
            website: 'https://aurelia.example.com',
            countryOfOrigin: 'India',
            status: 'active',
            isArchived: false,
            archivedAt: null,
            displayOrder: 0,
            seo: { title: 'Aurelia Audio', description: 'Audio' },
            productCount: 3,
            createdAt: '2026-12-06T00:00:00.000Z',
            updatedAt: '2026-12-06T00:00:00.000Z',
          },
        ],
      },
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Aurelia Audio');
  });

  it('loads inventory dashboard summary, items, warehouses, and gates cost price column', () => {
    const fixture = TestBed.createComponent(AdminInventoryDashboardPage);
    fixture.detectChanges();

    httpMock.expectOne('http://localhost:3000/api/v1/admin/inventory/summary').flush({
      success: true,
      message: 'ok',
      data: {
        summary: {
          totalSkus: 1,
          totalUnitsPhysical: 20,
          totalUnitsReserved: 2,
          totalUnitsAvailable: 18,
          lowStockCount: 0,
          outOfStockCount: 0,
          activeWarehousesCount: 1,
          pendingTransfersCount: 0,
        },
      },
    });
    httpMock.expectOne('http://localhost:3000/api/v1/admin/warehouses').flush({
      success: true,
      message: 'ok',
      data: { warehouses: [] },
    });
    httpMock.expectOne('http://localhost:3000/api/v1/admin/inventory?page=1&limit=25').flush({
      success: true,
      message: 'ok',
      data: {
        pagination: { page: 1, limit: 25, totalItems: 1, totalPages: 1 },
        items: [
          {
            id: 'i1',
            productId: 'p1',
            productName: 'Studio Speaker',
            productSlug: 'studio-speaker',
            productStatus: 'active',
            variantSku: null,
            sku: 'SPK-01',
            warehouseId: 'w1',
            warehouseName: 'Bengaluru FC',
            warehouseCode: 'BLR-01',
            warehouseStatus: 'active',
            physicalStock: 20,
            reservedStock: 2,
            availableToSell: 18,
            reorderLevel: 5,
            maxStockLevel: 100,
            lowStockStatus: 'healthy',
            lastCostPrice: 4200,
            lastReceivedAt: null,
            lastAdjustedAt: null,
            updatedAt: '2026-12-06T00:00:00.000Z',
          },
        ],
      },
    });
    fixture.detectChanges();
    const html = fixture.nativeElement.textContent as string;
    expect(html).toContain('SPK-01');
    expect(html).toContain('4200');
  });

  it('initializes AdminInventoryReceivePage, AdminInventoryTransfersPage, and AdminInventoryWarehousesPage cleanly', () => {
    const rxFixture = TestBed.createComponent(AdminInventoryReceivePage);
    rxFixture.detectChanges();
    httpMock.expectOne('http://localhost:3000/api/v1/admin/warehouses?status=active').flush({
      success: true,
      message: 'ok',
      data: { warehouses: [] },
    });
    httpMock.expectOne('http://localhost:3000/api/v1/admin/products?page=1&limit=50').flush({
      success: true,
      message: 'ok',
      data: { products: [] },
    });

    const trfFixture = TestBed.createComponent(AdminInventoryTransfersPage);
    trfFixture.detectChanges();
    httpMock.expectOne('http://localhost:3000/api/v1/admin/warehouses?status=active').flush({
      success: true,
      message: 'ok',
      data: { warehouses: [] },
    });
    httpMock.expectOne('http://localhost:3000/api/v1/admin/products?page=1&limit=50').flush({
      success: true,
      message: 'ok',
      data: { products: [] },
    });
    httpMock.expectOne('http://localhost:3000/api/v1/admin/inventory/transfers?limit=25').flush({
      success: true,
      message: 'ok',
      data: { transfers: [], pagination: { page: 1, limit: 25, totalItems: 0, totalPages: 1 } },
    });

    const whFixture = TestBed.createComponent(AdminInventoryWarehousesPage);
    whFixture.detectChanges();
    httpMock.expectOne('http://localhost:3000/api/v1/admin/warehouses').flush({
      success: true,
      message: 'ok',
      data: { warehouses: [] },
    });
  });
});
