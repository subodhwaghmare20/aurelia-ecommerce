import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { API_CONFIG } from '../../core/config/api.config';
import type { PublicUser } from '../../core/models/auth.model';
import { AuthService } from '../../core/services/auth.service';
import { Header } from '../../layout/header/header';
import { WishlistService } from '../wishlist/services/wishlist.service';
import type { CartItemDto, CartResponseData } from './models/cart.models';
import { CartPage } from './pages/cart-page/cart-page';
import { CartService } from './services/cart.service';

function makeCartItem(overrides: Partial<CartItemDto> = {}): CartItemDto {
  return {
    itemId: 'item-1',
    productId: 'prod-1',
    productSlug: 'alpha-headphones',
    name: 'Alpha Studio Headphones',
    brandName: 'SonicLab',
    categoryName: 'Electronics',
    categorySlug: 'electronics',
    imageUrl: '/images/products/headphones.svg',
    sku: 'SKU-ALPHA-1',
    variantId: 'BLK-PRO',
    variantAttributes: { Color: 'Black' },
    quantity: 2,
    maxAllowedQuantity: 5,
    availableStock: 5,
    currency: 'INR',
    unitSellingPricePaise: 250_000,
    unitSellingPrice: 2500,
    unitOriginalPricePaise: 300_000,
    unitOriginalPrice: 3000,
    discountPercentage: 17,
    lineSubtotalPaise: 500_000,
    lineSubtotal: 5000,
    lineOriginalSubtotalPaise: 600_000,
    lineOriginalSubtotal: 6000,
    lineDiscountPaise: 100_000,
    lineDiscount: 1000,
    taxRateBps: 1800,
    taxPercentage: 18,
    taxInclusive: true,
    lineTaxPaise: 76_271,
    lineTax: 762.71,
    availability: 'in_stock',
    itemStatus: 'available',
    isAvailable: true,
    unavailableReason: null,
    priceChanged: null,
    stockAdjusted: null,
    addedAt: '2026-12-06T00:00:00.000Z',
    updatedAt: '2026-12-06T00:00:00.000Z',
    ...overrides,
  };
}

function makeCartResponse(items: readonly CartItemDto[]): CartResponseData {
  const itemCount = items.reduce((s, i) => s + (i.isAvailable ? i.quantity : 0), 0);
  const netMerchandise = items.reduce((s, i) => s + (i.isAvailable ? i.lineSubtotal : 0), 0);
  const subtotal = items.reduce((s, i) => s + (i.isAvailable ? i.lineOriginalSubtotal : 0), 0);
  const productDiscount = Math.max(0, subtotal - netMerchandise);
  const shippingCharge = itemCount > 0 && netMerchandise < 999 ? 49 : 0;

  return {
    cartId: 'cart-101',
    ownerType: 'guest',
    currency: 'INR',
    items,
    summary: {
      currency: 'INR',
      itemCount,
      totalLineUnits: items.reduce((s, i) => s + i.quantity, 0),
      distinctItemCount: items.length,
      unavailableItemCount: items.filter((i) => !i.isAvailable).length,
      subtotalPaise: subtotal * 100,
      subtotal,
      productDiscountPaise: productDiscount * 100,
      productDiscount,
      netMerchandisePaise: netMerchandise * 100,
      netMerchandise,
      couponCode: null,
      couponDiscountPaise: 0,
      couponDiscount: 0,
      couponPlaceholderNote: 'Coupon discounts activate in Module 19.',
      taxMode: 'inclusive',
      taxableAmountPaise: 423_729,
      taxableAmount: 4237.29,
      taxIncludedInPricesPaise: 76_271,
      taxIncludedInPrices: 762.71,
      exclusiveTaxPaise: 0,
      exclusiveTax: 0,
      totalTaxPaise: 76_271,
      totalTax: 762.71,
      shippingChargePaise: shippingCharge * 100,
      shippingCharge,
      freeShippingThresholdPaise: 99_900,
      freeShippingThreshold: 999,
      amountToFreeShippingPaise: 0,
      amountToFreeShipping: 0,
      shippingRuleDescription: 'Free delivery unlocked on orders ₹999 or above.',
      additionalChargesPaise: 0,
      additionalCharges: 0,
      additionalChargeLabel: null,
      totalPayablePaise: (netMerchandise + shippingCharge) * 100,
      totalPayable: netMerchandise + shippingCharge,
    },
    warnings: [],
    expiresAt: null,
    updatedAt: '2026-12-06T00:00:00.000Z',
  };
}

function makeCustomer(): PublicUser {
  return {
    id: 'cust-101',
    firstName: 'Kiran',
    lastName: 'Das',
    email: 'kiran@example.com',
    mobileNumber: '+919820000001',
    profileImage: '',
    profileImageMeta: null,
    dateOfBirth: null,
    gender: null,
    role: 'customer',
    roles: ['customer'],
    permissions: ['profile:read:own', 'cart:manage:own', 'wishlist:manage:own'],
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

describe('Module 10 Shopping Cart Frontend Suite', () => {
  let httpMock: HttpTestingController;
  let cartService: CartService;
  let authService: AuthService;
  let wishlistService: WishlistService;
  let baseUrl: string;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CartPage, Header],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    cartService = TestBed.inject(CartService);
    authService = TestBed.inject(AuthService);
    wishlistService = TestBed.inject(WishlistService);
    baseUrl = TestBed.inject(API_CONFIG).baseUrl;
  });

  afterEach(() => {
    httpMock
      .match((req) => req.url.includes('/promotions/active'))
      .forEach((req) => req.flush({ success: true, message: 'ok', data: { promotions: [] } }));
    httpMock
      .match((req) => req.url.includes('/users/me/coupons'))
      .forEach((req) => req.flush({ success: true, message: 'ok', data: { coupons: [] } }));
    httpMock.verify();
  });

  it('updates live header unit count, serializes concurrent quantity changes, and renders CartPage items, warnings, and summary', () => {
    const headerFixture = TestBed.createComponent(Header);
    headerFixture.detectChanges();

    const pageFixture = TestBed.createComponent(CartPage);
    pageFixture.detectChanges();

    // Initial load returns item with qty 2
    const initialReq = httpMock.expectOne(`${baseUrl}/cart`);
    initialReq.flush({
      success: true,
      message: 'ok',
      data: makeCartResponse([makeCartItem({ quantity: 2 })]),
    });

    headerFixture.detectChanges();
    pageFixture.detectChanges();

    const pageEl = pageFixture.nativeElement as HTMLElement;
    const headerEl = headerFixture.nativeElement as HTMLElement;
    expect(pageEl.textContent).toContain('Alpha Studio Headphones');
    expect(pageEl.textContent).toContain('Color: Black');
    expect(pageEl.textContent).toContain('SKU-ALPHA-1');
    expect(
      headerEl.querySelector('.header-action--cart .header-action__badge')?.textContent?.trim(),
    ).toBe('2');

    // Trigger rapid sequential quantity updates (2 -> 3 then 3 -> 4) via queue
    const incBtn = pageEl.querySelector(
      'button[aria-label*="Increase quantity"]',
    ) as HTMLButtonElement;
    incBtn.click();
    cartService.updateQuantity('item-1', 4, 'Alpha Studio Headphones').subscribe();

    // Only the first PATCH must be open until it completes (prevents race conditions!)
    const patch1 = httpMock.expectOne(`${baseUrl}/cart/items/item-1`);
    expect(patch1.request.body).toEqual({ quantity: 3 });
    patch1.flush({
      success: true,
      message: 'updated',
      data: makeCartResponse([makeCartItem({ quantity: 3, lineSubtotal: 7500 })]),
    });

    const patch2 = httpMock.expectOne(`${baseUrl}/cart/items/item-1`);
    expect(patch2.request.body).toEqual({ quantity: 4 });
    patch2.flush({
      success: true,
      message: 'updated',
      data: makeCartResponse([makeCartItem({ quantity: 4, lineSubtotal: 10000 })]),
    });

    headerFixture.detectChanges();
    expect(
      headerEl.querySelector('.header-action--cart .header-action__badge')?.textContent?.trim(),
    ).toBe('4');
  });

  it('displays empty-cart state, error recovery state, price/stock warnings, and merges guest cart after login', () => {
    const pageFixture = TestBed.createComponent(CartPage);
    pageFixture.detectChanges();

    // Error state first -> retry -> empty state
    httpMock
      .expectOne(`${baseUrl}/cart`)
      .flush(
        { success: false, message: 'Temporary cart failure', errors: [] },
        { status: 500, statusText: 'Server Error' },
      );
    pageFixture.detectChanges();
    expect((pageFixture.nativeElement as HTMLElement).textContent).toContain(
      'Temporary cart failure',
    );

    const retryBtn = Array.from(
      (pageFixture.nativeElement as HTMLElement).querySelectorAll('button'),
    ).find((b) => b.textContent?.includes('Retry Loading Cart')) as HTMLButtonElement;
    retryBtn.click();

    httpMock.expectOne(`${baseUrl}/cart`).flush({
      success: true,
      message: 'ok',
      data: makeCartResponse([]),
    });
    pageFixture.detectChanges();
    expect((pageFixture.nativeElement as HTMLElement).textContent).toContain(
      'Your shopping cart is empty',
    );

    // Signing in triggers guest cart merge automatically once cart state was initialized
    authService.setAuthenticatedUser(makeCustomer());
    TestBed.flushEffects();

    // Wishlist & RecentlyViewed effects may also fire on login; match cleanly
    const wishReq = httpMock.match(`${baseUrl}/users/me/wishlist?page=1&limit=24`);
    wishReq.forEach((r) =>
      r.flush({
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
      }),
    );

    const mergeReq = httpMock.expectOne(`${baseUrl}/cart/merge`);
    mergeReq.flush({
      success: true,
      message: 'merged',
      data: {
        ...makeCartResponse([
          makeCartItem({
            priceChanged: {
              previousUnitPricePaise: 220_000,
              previousUnitPrice: 2200,
              currentUnitPricePaise: 250_000,
              currentUnitPrice: 2500,
              direction: 'increased',
            },
          }),
        ]),
        warnings: [{ type: 'price_changed', message: 'Price changed since added.' }],
      },
    });

    pageFixture.detectChanges();
    const el = pageFixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Price increased from ₹2200 to ₹2500 per unit.');
    expect(el.textContent).toContain('Price changed since added.');
    expect(wishlistService.wishlistCount()).toBe(0);
  });
});
