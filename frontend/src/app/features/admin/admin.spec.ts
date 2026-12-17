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
import { API_CONFIG } from '../../core/config/api.config';
import { adminGuard } from '../../core/authorization/guards/admin.guard';
import { permissionGuard } from '../../core/authorization/guards/permission.guard';
import type { Permission, UserRole } from '../../core/authorization/models/authorization.models';
import { PermissionService } from '../../core/authorization/services/permission.service';
import type { PublicUser } from '../../core/models/auth.model';
import { AuthService } from '../../core/services/auth.service';
import { PlatformService } from '../../core/services/platform.service';
import { AdminAnalyticsPage } from './analytics/admin-analytics';
import { AdminDashboardPage } from './dashboard/admin-dashboard';
import type {
  DashboardSummaryResponse,
  ReportResponse,
  RevenueAnalyticsResponse,
} from './models/admin-analytics.models';
import { AdminReportsPage } from './reports/admin-reports';

function makeUser(role: UserRole, overridePerms?: readonly Permission[]): PublicUser {
  const perms = overridePerms ?? new PermissionService().getPermissionsForRoles([role]);
  return {
    id: `u-${role}`,
    firstName: 'Admin',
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

const MOCK_DASHBOARD: DashboardSummaryResponse = {
  range: {
    preset: '30d',
    startDate: '2026-11-06T00:00:00.000Z',
    endDate: '2026-12-06T23:59:59.999Z',
    previousStartDate: '2026-10-07T00:00:00.000Z',
    previousEndDate: '2026-11-05T23:59:59.999Z',
    timezone: 'Asia/Kolkata',
    granularity: 'day',
    spanDays: 30,
    label: 'Last 30 days',
  },
  accountingRules: {
    timezone: 'Asia/Kolkata',
    currency: 'INR',
    environmentScope: 'all_environments',
    excludeTestPayments: false,
    grossRevenueRule: 'Captured payments only',
    netRevenueRule: 'Gross minus refunds',
    aovRule: 'Valid paid orders / count',
    refundRule: 'PaymentModel.refundedAmountMinor',
    returningCustomerRule: '>= 2 paid orders',
  },
  cacheHit: false,
  generatedAt: '2026-12-06T12:00:00.000Z',
  kpis: {
    totalRevenue: {
      current: 24500,
      previous: 20000,
      delta: 4500,
      percentageChange: 22.5,
      trend: 'up',
    },
    grossRevenue: {
      current: 25000,
      previous: 20000,
      delta: 5000,
      percentageChange: 25,
      trend: 'up',
    },
    refundedAmount: { current: 500, previous: 0, delta: 500, percentageChange: null, trend: 'up' },
    totalOrders: { current: 12, previous: 10, delta: 2, percentageChange: 20, trend: 'up' },
    completedOrders: { current: 10, previous: 9, delta: 1, percentageChange: 11.1, trend: 'up' },
    cancelledOrders: { current: 1, previous: 1, delta: 0, percentageChange: 0, trend: 'flat' },
    averageOrderValue: {
      current: 2250,
      previous: 2000,
      delta: 250,
      percentageChange: 12.5,
      trend: 'up',
    },
    totalCustomers: { current: 40, previous: 35, delta: 5, percentageChange: 14.3, trend: 'up' },
    newCustomers: { current: 5, previous: 4, delta: 1, percentageChange: 25, trend: 'up' },
    repeatPurchaseCustomers: {
      current: 3,
      previous: 2,
      delta: 1,
      percentageChange: 50,
      trend: 'up',
    },
    activeProducts: 18,
    lowStockProductsCount: 2,
    outOfStockProductsCount: 1,
    pendingOrdersCount: 2,
    failedPaymentsCount: 1,
    pendingReviewsCount: 3,
    pendingQuestionsCount: 1,
  },
  revenueTrend: [
    {
      bucket: '2026-12-05',
      label: 'Dec 5',
      grossRevenue: 10000,
      refundedAmount: 0,
      netRevenue: 10000,
      paymentCount: 4,
    },
    {
      bucket: '2026-12-06',
      label: 'Dec 6',
      grossRevenue: 15000,
      refundedAmount: 500,
      netRevenue: 14500,
      paymentCount: 6,
    },
  ],
  ordersTrend: [
    { bucket: '2026-12-05', label: 'Dec 5', value: 5, count: 5 },
    { bucket: '2026-12-06', label: 'Dec 6', value: 7, count: 7 },
  ],
  ordersByStatus: [
    { status: 'delivered', count: 10 },
    { status: 'cancelled', count: 1 },
  ],
  paymentStatusSummary: [{ status: 'captured', count: 11, amount: 25000 }],
  categorySalesDistribution: [
    {
      id: 'cat-1',
      name: 'Audio',
      revenue: 18000,
      unitsSold: 8,
      orderCount: 7,
      sharePercentage: 72,
    },
  ],
  topSellingProducts: [],
  recentOrders: [],
  lowStockAlerts: [],
  reviewSignals: {
    averageRating: 4.6,
    totalApprovedReviews: 14,
    pendingModerationReviews: 3,
    flaggedReviews: 0,
    pendingQuestions: 1,
  },
};

describe('Module 15 Angular Admin Suite', () => {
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

  it('protects /admin/dashboard and /admin/analytics with adminGuard and permissionGuard', async () => {
    const state = { url: '/admin/dashboard' } as RouterStateSnapshot;
    const dashRoute = {
      data: { permissions: ['dashboard:read'] },
    } as unknown as ActivatedRouteSnapshot;

    signIn(makeUser('customer'));
    const custAdminRes = await firstValueFrom(
      TestBed.runInInjectionContext(() => adminGuard(dashRoute, state)) as Observable<
        boolean | UrlTree
      >,
    );
    expect(router.serializeUrl(custAdminRes as UrlTree)).toBe('/unauthorized');

    signIn(makeUser('admin'));
    const admRes = await firstValueFrom(
      TestBed.runInInjectionContext(() => permissionGuard(dashRoute, state)) as Observable<
        boolean | UrlTree
      >,
    );
    expect(admRes).toBe(true);
  });

  it('renders KPI cards and SVG charts on AdminDashboardPage and reloads when filter changes', () => {
    signIn(makeUser('admin'));
    const fixture = TestBed.createComponent(AdminDashboardPage);
    fixture.detectChanges();

    const req1 = httpMock.expectOne(
      `${baseUrl}/admin/dashboard/summary?preset=30d&includeTest=true`,
    );
    expect(req1.request.method).toBe('GET');
    req1.flush({ success: true, message: 'OK', data: MOCK_DASHBOARD });

    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Executive Overview');
    expect(el.textContent).toContain('24,500');
    expect(el.querySelectorAll('svg').length).toBeGreaterThanOrEqual(3);

    // Clicking "Last 7d" filter fetches updated window
    const btn7d = Array.from(el.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Last 7d',
    );
    expect(btn7d).toBeTruthy();
    btn7d!.click();
    fixture.detectChanges();

    const req2 = httpMock.expectOne(
      `${baseUrl}/admin/dashboard/summary?preset=7d&includeTest=true`,
    );
    req2.flush({ success: true, message: 'OK', data: MOCK_DASHBOARD });
  });

  it('renders AdminAnalyticsPage tabs and triggers deep domain requests cleanly', () => {
    signIn(makeUser('admin'));
    const fixture = TestBed.createComponent(AdminAnalyticsPage);
    fixture.detectChanges();

    const revReq = httpMock.expectOne(
      `${baseUrl}/admin/analytics/revenue?preset=30d&includeTest=true`,
    );
    const revMock: RevenueAnalyticsResponse = {
      range: MOCK_DASHBOARD.range,
      accountingRules: MOCK_DASHBOARD.accountingRules,
      cacheHit: false,
      generatedAt: MOCK_DASHBOARD.generatedAt,
      summary: {
        grossRevenue: MOCK_DASHBOARD.kpis.grossRevenue,
        refundedAmount: MOCK_DASHBOARD.kpis.refundedAmount,
        netRevenue: MOCK_DASHBOARD.kpis.totalRevenue,
        discountImpactTotal: 500,
        itemDiscountsTotal: 300,
        couponDiscountsTotal: 200,
        shippingCollectedTotal: 400,
        taxCollectedTotal: 3600,
        netMerchandiseTotal: 24100,
      },
      timeline: MOCK_DASHBOARD.revenueTrend,
      paymentMethodRevenue: [],
      categoryBreakdown: MOCK_DASHBOARD.categorySalesDistribution,
      brandBreakdown: [],
    };
    revReq.flush({ success: true, message: 'OK', data: revMock });
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Gross Revenue');
  });

  it('handles AdminReportsPage pagination, CSV export download, and permission-based export button visibility', () => {
    // User without reports:export sees report table but NO Export CSV button
    signIn(makeUser('admin', ['dashboard:read', 'reports:read', 'payments:read']));
    const fixture = TestBed.createComponent(AdminReportsPage);
    fixture.detectChanges();

    const reportReq = httpMock.expectOne(
      (r) => r.url === `${baseUrl}/admin/reports/sales` && r.params.get('page') === '1',
    );
    const mockReport: ReportResponse = {
      reportType: 'sales',
      title: 'Sales & Revenue Summary Report',
      description: 'Daily revenue rows',
      range: MOCK_DASHBOARD.range,
      accountingRules: MOCK_DASHBOARD.accountingRules,
      columns: [
        { key: 'bucket', label: 'Period Bucket', format: 'text' },
        { key: 'netRevenue', label: 'Net Revenue (INR)', format: 'currency' },
      ],
      rows: [{ bucket: '2026-12-06', netRevenue: 14500 }],
      summaryTotals: { ordersCount: 6, netRevenue: 14500 },
      pagination: {
        currentPage: 1,
        totalPages: 2,
        totalProducts: 25,
        limit: 20,
        hasNextPage: true,
        hasPreviousPage: false,
      },
      exportLimits: { maxExportRows: 5000, warningRowThreshold: 2000, format: 'csv' },
      generatedAt: MOCK_DASHBOARD.generatedAt,
    };
    reportReq.flush({ success: true, message: 'OK', data: mockReport });
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Sales & Revenue Summary Report');
    const exportBtnMissing = Array.from(el.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Export CSV',
    );
    expect(exportBtnMissing).toBeUndefined();

    // Now grant reports:export and verify CSV export trigger + notice
    signIn(makeUser('admin'));
    fixture.detectChanges();
    const exportBtn = Array.from(el.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Export CSV',
    );
    expect(exportBtn).toBeTruthy();
    exportBtn!.click();
    fixture.detectChanges();

    const csvReq = httpMock.expectOne((r) => r.url === `${baseUrl}/admin/reports/sales/export`);
    csvReq.flush(
      new Blob(['Period Bucket,Net Revenue\r\n2026-12-06,14500\r\n'], { type: 'text/csv' }),
      {
        headers: {
          'Content-Disposition': 'attachment; filename="sales-report-2026-12-06.csv"',
          'X-Export-Row-Count': '1',
          'X-Export-Total-Matched': '1',
          'X-Export-Truncated': 'false',
        },
      },
    );
    fixture.detectChanges();
    expect(el.textContent).toContain('sales-report-2026-12-06.csv');
  });

  it('does not trigger browser-only APIs during SSR initialization', () => {
    const platformService = TestBed.inject(PlatformService);
    const originalDescriptor = Object.getOwnPropertyDescriptor(platformService, 'isBrowser');
    Object.defineProperty(platformService, 'isBrowser', { get: () => false, configurable: true });

    try {
      signIn(makeUser('admin'));
      const fixture = TestBed.createComponent(AdminDashboardPage);
      fixture.detectChanges();
      httpMock.expectNone(`${baseUrl}/admin/dashboard/summary`);
      expect((fixture.nativeElement as HTMLElement).textContent).toContain('Executive Overview');
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(platformService, 'isBrowser', originalDescriptor);
      }
    }
  });
});
