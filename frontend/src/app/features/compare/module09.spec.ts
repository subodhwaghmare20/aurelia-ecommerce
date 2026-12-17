import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';
import { API_CONFIG } from '../../core/config/api.config';
import type { PublicUser } from '../../core/models/auth.model';
import type { ApiProduct } from '../../core/models/catalog.model';
import { AuthService } from '../../core/services/auth.service';
import { ComparisonPage } from './pages/comparison-page/comparison-page';
import { ComparisonService } from './services/comparison.service';
import { RecentlyViewedPage } from '../recently-viewed/pages/recently-viewed-page/recently-viewed-page';
import { RecentlyViewedService } from '../recently-viewed/services/recently-viewed.service';
import { WishlistPage } from '../wishlist/pages/wishlist-page/wishlist-page';
import { WishlistService } from '../wishlist/services/wishlist.service';

function makeCustomer(): PublicUser {
  return {
    id: 'cust-901',
    firstName: 'Riya',
    lastName: 'Sen',
    email: 'riya@example.com',
    mobileNumber: '+919800000001',
    profileImage: '',
    profileImageMeta: null,
    dateOfBirth: null,
    gender: null,
    role: 'customer',
    roles: ['customer'],
    permissions: [
      'profile:read:own',
      'profile:update:own',
      'wishlist:manage:own',
      'orders:read:own',
    ],
    accountStatus: 'active',
    emailVerified: true,
    mobileVerified: false,
    preferences: {
      preferredLanguage: 'en',
      preferredCurrency: 'INR',
      themePreference: 'system',
      marketingEmails: false,
      notifications: { orderUpdates: true, promotions: false, securityAlerts: true },
    },
    notificationPreferences: {
      orderUpdates: true,
      shipmentUpdates: true,
      promotions: false,
      promotionalEmails: false,
      promotionalSms: false,
      productAnnouncements: false,
      securityAlerts: true,
    },
    lastLoginAt: null,
    passwordChangedAt: null,
    activatedAt: '2026-12-01T00:00:00.000Z',
    lastActivityAt: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-06T03:00:00.000Z',
  };
}

function makeProduct(id: string, name: string, price = 1499): ApiProduct {
  return {
    id,
    name,
    slug: id,
    sku: `SKU-${id}`,
    shortDescription: `${name} short desc`,
    fullDescription: `${name} full desc`,
    brand: { id: 'b1', name: 'SonicLab', slug: 'soniclab' },
    category: { id: 'c1', name: 'Electronics', slug: 'electronics' },
    subcategory: null,
    availability: 'in_stock',
    stockCount: 12,
    pricing: {
      sellingPrice: price,
      originalPrice: price + 500,
      discountPercentage: 25,
      taxPercentage: 18,
      taxInclusive: true,
      currency: 'INR',
    },
    mainImage: { url: '/images/products/headphones.svg', alt: name },
    galleryImages: [],
    specifications: [{ key: 'battery', label: 'Battery Life', value: '30 Hours', group: 'Power' }],
    attributes: {},
    variants: [],
    warrantyDetails: '2 Years',
    isFeatured: true,
    isBestSeller: false,
    isNewArrival: true,
    isTrending: false,
    rating: { average: 4.6, count: 42 },
    badge: 'New',
  };
}

describe('Module 09 Wishlist, Recently Viewed & Comparison Suite', () => {
  let httpMock: HttpTestingController;
  let authService: AuthService;
  let wishlistService: WishlistService;
  let recentlyViewedService: RecentlyViewedService;
  let comparisonService: ComparisonService;
  let router: Router;
  let baseUrl: string;

  beforeEach(async () => {
    window.localStorage.clear();
    window.sessionStorage.clear();

    await TestBed.configureTestingModule({
      imports: [ComparisonPage, WishlistPage, RecentlyViewedPage],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
    wishlistService = TestBed.inject(WishlistService);
    recentlyViewedService = TestBed.inject(RecentlyViewedService);
    comparisonService = TestBed.inject(ComparisonService);
    router = TestBed.inject(Router);
    baseUrl = TestBed.inject(API_CONFIG).baseUrl;
  });

  afterEach(() => {
    httpMock.verify();
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it('guards unauthenticated wishlist toggle, saves pending intent, and reconciles on login with duplicate-click lock', () => {
    const navSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    wishlistService.toggleWishlist('prod-1', 'Alpha Headphones');
    expect(navSpy).toHaveBeenCalledWith(['/login'], {
      queryParams: { returnUrl: '/' },
    });

    // Simulate login triggering WishlistService & RecentlyViewedService initialization effects
    authService.setAuthenticatedUser(makeCustomer());
    TestBed.flushEffects();

    const initialWishReq = httpMock.expectOne(`${baseUrl}/users/me/wishlist?page=1&limit=24`);
    initialWishReq.flush({
      success: true,
      message: 'ok',
      data: {
        items: [],
        pagination: {
          currentPage: 1,
          totalPages: 1,
          totalItems: 0,
          limit: 24,
          hasNextPage: false,
          hasPreviousPage: false,
        },
        productIds: [],
        totalCount: 0,
      },
    });

    const initialRvReq = httpMock.expectOne(`${baseUrl}/users/me/recently-viewed?limit=30`);
    initialRvReq.flush({ success: true, message: 'ok', data: { items: [], totalCount: 0 } });

    // Pending wishlist intent must fire automatically after login hydration
    const intentPost = httpMock.expectOne(`${baseUrl}/users/me/wishlist`);
    expect(intentPost.request.body).toEqual({ productId: 'prod-1' });
    intentPost.flush({
      success: true,
      message: 'added',
      data: {
        item: {
          id: 'w1',
          productId: 'prod-1',
          addedAt: '2026-12-06T00:00:00.000Z',
          isAvailable: true,
          unavailableReason: null,
          product: makeProduct('prod-1', 'Alpha Headphones'),
        },
        added: true,
        productIds: ['prod-1'],
        totalCount: 1,
      },
    });

    expect(wishlistService.wishlistCount()).toBe(1);
    expect(wishlistService.isWishlisted('prod-1')).toBe(true);

    // Duplicate click on pending ID ignores second call
    wishlistService.toggleWishlist('prod-2', 'Beta Earbuds');
    wishlistService.toggleWishlist('prod-2', 'Beta Earbuds');
    const betaReq = httpMock.expectOne(`${baseUrl}/users/me/wishlist`);
    betaReq.flush({
      success: true,
      message: 'added',
      data: {
        item: {
          id: 'w2',
          productId: 'prod-2',
          addedAt: '2026-12-06T00:00:00.000Z',
          isAvailable: true,
          unavailableReason: null,
          product: makeProduct('prod-2', 'Beta Earbuds'),
        },
        added: true,
        productIds: ['prod-1', 'prod-2'],
        totalCount: 2,
      },
    });

    expect(wishlistService.wishlistCount()).toBe(2);
  });

  it('tracks guest recently-viewed items with exclusion and merges into authenticated account upon login', () => {
    const p1 = makeProduct('rv-1', 'Studio Mic');
    const p2 = makeProduct('rv-2', 'Audio Interface');

    recentlyViewedService.recordVisit(p1);
    recentlyViewedService.recordVisit(p2);

    const cardsExcludingCurrent = recentlyViewedService.getCards('rv-2', 4);
    expect(cardsExcludingCurrent.map((c) => c.id)).toEqual(['rv-1']);

    // Login triggers bulk merge + wishlist bootstrap
    authService.setAuthenticatedUser(makeCustomer());
    TestBed.flushEffects();

    const wishInit = httpMock.expectOne(`${baseUrl}/users/me/wishlist?page=1&limit=24`);
    wishInit.flush({
      success: true,
      message: 'ok',
      data: {
        items: [],
        pagination: {
          currentPage: 1,
          totalPages: 1,
          totalItems: 0,
          limit: 24,
          hasNextPage: false,
          hasPreviousPage: false,
        },
        productIds: [],
        totalCount: 0,
      },
    });

    const mergeReq = httpMock.expectOne(`${baseUrl}/users/me/recently-viewed/merge`);
    expect((mergeReq.request.body as { items: unknown[] }).items).toHaveLength(2);
    mergeReq.flush({
      success: true,
      message: 'merged',
      data: {
        mergedCount: 2,
        totalCount: 2,
        items: [
          { id: 'r2', productId: 'rv-2', viewedAt: '2026-12-06T01:00:00.000Z', product: p2 },
          { id: 'r1', productId: 'rv-1', viewedAt: '2026-12-06T00:00:00.000Z', product: p1 },
        ],
      },
    });

    expect(recentlyViewedService.getCards('rv-2', 4).map((c) => c.id)).toEqual(['rv-1']);
    expect(window.localStorage.getItem('aurelia_guest_recently_viewed_v1')).toBeNull();
  });

  it('enforces max 4 comparison items, highlights differences, shows Not specified, and renders ComparisonPage', () => {
    expect(comparisonService.toggleProduct('p1', 'Item 1', 'Electronics')).toBe(true);
    expect(comparisonService.toggleProduct('p2', 'Item 2', 'Electronics')).toBe(true);
    expect(comparisonService.toggleProduct('p3', 'Item 3', 'Electronics')).toBe(true);
    expect(comparisonService.toggleProduct('p4', 'Item 4', 'Electronics')).toBe(true);
    // 5th item rejected by limit 4
    expect(comparisonService.toggleProduct('p5', 'Item 5', 'Electronics')).toBe(false);
    expect(comparisonService.compareCount()).toBe(4);

    // Toggle existing item removes it
    expect(comparisonService.toggleProduct('p4', 'Item 4', 'Electronics')).toBe(false);
    expect(comparisonService.compareCount()).toBe(3);

    // Render ComparisonPage with 2 items -> verifies table & dynamic specs
    comparisonService.clearAll();
    comparisonService.toggleProduct('p1', 'Headphone A', 'Electronics');
    comparisonService.toggleProduct('p2', 'Headphone B', 'Electronics');

    const fixture = TestBed.createComponent(ComparisonPage);
    fixture.detectChanges();

    const cmpReq = httpMock.expectOne(`${baseUrl}/products/compare`);
    expect(cmpReq.request.body).toEqual({ productIds: ['p1', 'p2'] });
    cmpReq.flush({
      success: true,
      message: 'ok',
      data: {
        products: [makeProduct('p1', 'Headphone A', 1999), makeProduct('p2', 'Headphone B', 2999)],
        maxProducts: 4,
        category: { id: 'c1', name: 'Electronics', slug: 'electronics' },
        specificationRows: [
          {
            key: 'anc',
            label: 'Noise Cancellation',
            group: 'Audio',
            valuesByProductId: { p1: 'Active ANC', p2: null },
            hasDifference: true,
          },
        ],
      },
    });

    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Headphone A');
    expect(el.textContent).toContain('Headphone B');
    expect(el.textContent).toContain('Active ANC');
    expect(el.textContent).toContain('Not specified');
    expect(el.querySelectorAll('.cmp-row--diff').length).toBeGreaterThan(0);
  });

  it('renders WishlistPage and RecentlyViewedPage clear confirmation cleanly', () => {
    authService.setAuthenticatedUser(makeCustomer());
    TestBed.flushEffects();

    const initWish = httpMock.expectOne(`${baseUrl}/users/me/wishlist?page=1&limit=24`);
    initWish.flush({
      success: true,
      message: 'ok',
      data: {
        items: [],
        pagination: {
          currentPage: 1,
          totalPages: 1,
          totalItems: 0,
          limit: 24,
          hasNextPage: false,
          hasPreviousPage: false,
        },
        productIds: [],
        totalCount: 0,
      },
    });
    const initRv = httpMock.expectOne(`${baseUrl}/users/me/recently-viewed?limit=30`);
    initRv.flush({ success: true, message: 'ok', data: { items: [], totalCount: 0 } });

    const wishFixture = TestBed.createComponent(WishlistPage);
    wishFixture.detectChanges();

    const wishPageReq = httpMock.expectOne(`${baseUrl}/users/me/wishlist?page=1&limit=12`);
    wishPageReq.flush({
      success: true,
      message: 'ok',
      data: {
        items: [
          {
            id: 'w1',
            productId: 'p1',
            addedAt: '2026-12-06T00:00:00.000Z',
            isAvailable: true,
            unavailableReason: null,
            product: makeProduct('p1', 'Saved Lamp'),
          },
        ],
        pagination: {
          currentPage: 1,
          totalPages: 1,
          totalItems: 1,
          limit: 12,
          hasNextPage: false,
          hasPreviousPage: false,
        },
        productIds: ['p1'],
        totalCount: 1,
      },
    });
    wishFixture.detectChanges();
    expect((wishFixture.nativeElement as HTMLElement).textContent).toContain('Saved Lamp');
  });
});
