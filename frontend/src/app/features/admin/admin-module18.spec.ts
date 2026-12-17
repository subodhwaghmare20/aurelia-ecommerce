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
import { AdminOrderListPage } from './orders/pages/order-list/order-list';
import { AdminShipmentCreatePage } from './shipments/pages/shipment-create/shipment-create';
import { AdminShipmentListPage } from './shipments/pages/shipment-list/shipment-list';

function makeUser(role: UserRole, overridePerms?: readonly Permission[]): PublicUser {
  const perms = overridePerms ?? new PermissionService().getPermissionsForRoles([role]);
  return {
    id: `u-${role}`,
    firstName: 'Admin',
    lastName: 'Tester',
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

describe('Module 18 Admin Order & Shipment Frontend Suite', () => {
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

  it('grants Module 18 permissions across roles while keeping phone read gated to customers:read', () => {
    const orderMgrPerms = permissionService.getPermissionsForRoles(['order_manager']);
    expect(orderMgrPerms).toContain('orders.admin.read');
    expect(orderMgrPerms).toContain('shipments.create');
    expect(orderMgrPerms).toContain('shipments.tracking.update');
    expect(orderMgrPerms).not.toContain('customers:read');

    const supportPerms = permissionService.getPermissionsForRoles(['support']);
    expect(supportPerms).toContain('orders.admin.notes');
    expect(supportPerms).not.toContain('shipments.create');
  });

  it('loads AdminOrderListPage with backend pagination, warehouse options, and KPI metrics', () => {
    const fixture = TestBed.createComponent(AdminOrderListPage);
    fixture.detectChanges();

    httpMock.expectOne('http://localhost:3000/api/v1/admin/warehouses').flush({
      success: true,
      message: 'ok',
      data: { warehouses: [] },
    });
    httpMock
      .expectOne('http://localhost:3000/api/v1/admin/orders?sort=newest&page=1&limit=20')
      .flush({
        success: true,
        message: 'ok',
        data: {
          summary: {
            totalOrders: 1,
            pendingCount: 1,
            processingCount: 0,
            shippedCount: 0,
            cancelledCount: 0,
          },
          pagination: {
            currentPage: 1,
            totalPages: 1,
            totalProducts: 1,
            limit: 20,
            hasNextPage: false,
            hasPreviousPage: false,
          },
          orders: [
            {
              id: 'o1',
              orderNumber: 'ORD-20261206-M181',
              customerId: 'c1',
              customerName: 'Asha Customer',
              customerEmail: 'asha@example.com',
              customerPhone: '+919800110003',
              itemCount: 1,
              totalUnits: 2,
              grandTotalPaise: 500000,
              grandTotal: 5000,
              currency: 'INR',
              paymentMethod: 'upi',
              paymentStatus: 'captured',
              fulfillmentStatus: 'confirmed',
              shippingMethod: 'standard',
              warehouseId: null,
              warehouseName: null,
              warehouseCode: null,
              assignedToId: null,
              assignedToName: null,
              createdAt: '2026-12-06T00:00:00.000Z',
              updatedAt: '2026-12-06T00:00:00.000Z',
            },
          ],
        },
      });

    fixture.detectChanges();
    const html = fixture.nativeElement.textContent as string;
    expect(html).toContain('ORD-20261206-M181');
    expect(html).toContain('Asha Customer');
  });

  it('loads AdminShipmentListPage and initializes AdminShipmentCreatePage', () => {
    const listFixture = TestBed.createComponent(AdminShipmentListPage);
    listFixture.detectChanges();
    httpMock.expectOne('http://localhost:3000/api/v1/admin/warehouses').flush({
      success: true,
      message: 'ok',
      data: { warehouses: [] },
    });
    httpMock.expectOne('http://localhost:3000/api/v1/admin/shipments?page=1&limit=20').flush({
      success: true,
      message: 'ok',
      data: {
        shipments: [],
        pagination: {
          currentPage: 1,
          totalPages: 1,
          totalProducts: 0,
          limit: 20,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      },
    });

    const createFixture = TestBed.createComponent(AdminShipmentCreatePage);
    createFixture.detectChanges();
    httpMock.expectOne('http://localhost:3000/api/v1/admin/orders?limit=50').flush({
      success: true,
      message: 'ok',
      data: {
        orders: [],
        pagination: {
          currentPage: 1,
          totalPages: 1,
          totalProducts: 0,
          limit: 50,
          hasNextPage: false,
          hasPreviousPage: false,
        },
        summary: {
          totalOrders: 0,
          pendingCount: 0,
          processingCount: 0,
          shippedCount: 0,
          cancelledCount: 0,
        },
      },
    });
    httpMock.expectOne('http://localhost:3000/api/v1/admin/warehouses?status=active').flush({
      success: true,
      message: 'ok',
      data: { warehouses: [] },
    });
    httpMock.expectOne('http://localhost:3000/api/v1/admin/shipments/carriers').flush({
      success: true,
      message: 'ok',
      data: { carriers: [] },
    });
  });
});
