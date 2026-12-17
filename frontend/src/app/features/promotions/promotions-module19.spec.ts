import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AuthService } from '../../core/services/auth.service';
import { PlatformService } from '../../core/services/platform.service';
import { AdminCouponFormComponent } from '../admin/promotions/components/admin-coupon-form/admin-coupon-form';
import { AdminCouponListComponent } from '../admin/promotions/components/admin-coupon-list/admin-coupon-list';
import { CampaignAnalyticsComponent } from '../admin/promotions/components/campaign-analytics/campaign-analytics';
import { CartSummary } from '../cart/components/cart-summary/cart-summary';
import type { CartSummaryDto } from '../cart/models/cart.models';
import { CouponInputComponent } from './components/coupon-input/coupon-input';
import { DiscountBreakdownComponent } from './components/discount-breakdown/discount-breakdown';
import { WishlistService } from '../wishlist/services/wishlist.service';
import { of } from 'rxjs';

function buildSummary(overrides: Partial<CartSummaryDto> = {}): CartSummaryDto {
  return {
    currency: 'INR',
    itemCount: 2,
    totalLineUnits: 2,
    distinctItemCount: 1,
    unavailableItemCount: 0,
    subtotalPaise: 500_000,
    subtotal: 5000,
    productDiscountPaise: 0,
    productDiscount: 0,
    netMerchandisePaise: 500_000,
    netMerchandise: 5000,
    couponCode: null,
    couponDiscountPaise: 0,
    couponDiscount: 0,
    couponPlaceholderNote: 'Enter a promo code to save on eligible items',
    automaticDiscountPaise: 0,
    automaticDiscount: 0,
    cartLevelDiscountPaise: 0,
    cartLevelDiscount: 0,
    shippingDiscountPaise: 0,
    shippingDiscount: 0,
    originalShippingChargePaise: 0,
    originalShippingCharge: 0,
    appliedCoupons: [],
    appliedCampaigns: [],
    taxMode: 'inclusive',
    taxableAmountPaise: 423_729,
    taxableAmount: 4237.29,
    taxIncludedInPricesPaise: 76_271,
    taxIncludedInPrices: 762.71,
    exclusiveTaxPaise: 0,
    exclusiveTax: 0,
    totalTaxPaise: 76_271,
    totalTax: 762.71,
    shippingChargePaise: 0,
    shippingCharge: 0,
    freeShippingThresholdPaise: 99_900,
    freeShippingThreshold: 999,
    amountToFreeShippingPaise: 0,
    amountToFreeShipping: 0,
    shippingRuleDescription: 'Free delivery unlocked.',
    additionalChargesPaise: 0,
    additionalCharges: 0,
    additionalChargeLabel: null,
    totalPayablePaise: 500_000,
    totalPayable: 5000,
    ...overrides,
  };
}

function setInputValue(el: HTMLInputElement, value: string): void {
  el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('Module 19 Promotions, Coupons & Admin Campaign Frontend Suite', () => {
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: 'admin/coupons', children: [] }]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: { get: () => null } } },
        },
        {
          provide: PlatformService,
          useValue: { isBrowser: true, getWindow: () => globalThis.window },
        },
        {
          provide: AuthService,
          useValue: {
            isAuthenticated: () => false,
            user: () => null,
            hasPermission: () => true,
            hasAnyPermission: () => true,
            hasAllPermissions: () => true,
          },
        },
        {
          provide: WishlistService,
          useValue: {
            isWishlisted: () => false,
            isPending: () => false,
            toggleWishlist: () => undefined,
            addProduct: () => of(null),
          },
        },
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('applies and removes coupons in CartSummary, renders error alerts for invalid codes, and shows breakdown', async () => {
    const fixture = TestBed.createComponent(CartSummary);
    fixture.componentRef.setInput('summary', buildSummary());
    fixture.detectChanges();
    await fixture.whenStable();

    const activeReq = httpMock.expectOne((r) => r.url.includes('/promotions/active'));
    activeReq.flush({ success: true, message: 'ok', data: { promotions: [] } });
    fixture.detectChanges();

    const inputEl = fixture.nativeElement.querySelector(
      '#promo-coupon-code-input',
    ) as HTMLInputElement;
    setInputValue(inputEl, 'INVALID');
    fixture.detectChanges();
    await fixture.whenStable();

    const submitBtn = fixture.nativeElement.querySelector(
      '.promo-coupon-box__btn',
    ) as HTMLButtonElement;
    submitBtn.click();
    fixture.detectChanges();

    const failReq = httpMock.expectOne((r) => r.url.includes('/cart/apply-coupon'));
    expect(failReq.request.body).toEqual({ code: 'INVALID' });
    failReq.flush(
      { success: false, message: 'Invalid coupon code.' },
      { status: 404, statusText: 'Not Found' },
    );
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Invalid coupon code.');

    fixture.componentRef.setInput(
      'summary',
      buildSummary({
        couponCode: 'SAVE10',
        couponDiscountPaise: 50_000,
        couponDiscount: 500,
        totalPayablePaise: 450_000,
        totalPayable: 4500,
        appliedCoupons: [
          {
            couponId: 'c1',
            code: 'SAVE10',
            name: 'Save 10%',
            discountType: 'percentage',
            discountValue: 10,
            maxDiscountPaise: null,
            discountAmountPaise: 50_000,
            discountAmount: 500,
            shippingDiscountPaise: 0,
            shippingDiscount: 0,
            isStackable: false,
          },
        ],
      }),
    );
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('SAVE10');
    expect(fixture.nativeElement.textContent).toContain('₹4,500');

    const removeBtn = fixture.nativeElement.querySelector(
      '.applied-coupon-pill__remove',
    ) as HTMLButtonElement;
    removeBtn.click();
    fixture.detectChanges();

    const rmReq = httpMock.expectOne((r) => r.url.includes('/cart/remove-coupon'));
    expect(rmReq.request.method).toBe('DELETE');
    rmReq.flush({
      success: true,
      message: 'removed',
      data: { items: [], summary: buildSummary(), warnings: [] },
    });
  });

  it('submits CouponInputComponent cleanly and renders DiscountBreakdownComponent', () => {
    const brkFix = TestBed.createComponent(DiscountBreakdownComponent);
    brkFix.componentRef.setInput(
      'summary',
      buildSummary({
        automaticDiscount: 250,
        automaticDiscountPaise: 25_000,
        couponCode: 'WELCOME',
        couponDiscount: 100,
        couponDiscountPaise: 10_000,
        appliedCampaigns: [
          {
            campaignId: 'camp1',
            name: 'Festival Sale',
            promotionType: 'cart_discount',
            discountMode: 'fixed_amount',
            priority: 100,
            badgeText: 'FESTIVE',
            discountAmountPaise: 25_000,
            discountAmount: 250,
            shippingDiscountPaise: 0,
            shippingDiscount: 0,
            freeQuantityAwarded: 0,
          },
        ],
      }),
    );
    brkFix.detectChanges();

    expect(brkFix.nativeElement.textContent).toContain('Festival Sale');
    expect(brkFix.nativeElement.textContent).toContain('WELCOME');

    const cinFix = TestBed.createComponent(CouponInputComponent);
    cinFix.componentRef.setInput('submitting', true);
    cinFix.detectChanges();
    const btn = cinFix.nativeElement.querySelector('.promo-coupon-box__btn') as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    expect(btn.textContent).toContain('Applying...');
  });

  it('loads AdminCouponListComponent from backend API', () => {
    const listFix = TestBed.createComponent(AdminCouponListComponent);
    listFix.detectChanges();

    const listReq = httpMock.expectOne((r) => r.url.includes('/admin/coupons'));
    listReq.flush({
      success: true,
      message: 'ok',
      data: {
        coupons: [
          {
            id: 'c1',
            name: 'Launch Promo',
            code: 'LAUNCH10',
            description: '',
            discountType: 'percentage',
            discountValue: 10,
            discountValuePaise: 0,
            maxDiscountPaise: null,
            maxDiscount: null,
            minCartAmountPaise: 0,
            minCartAmount: 0,
            minItemCount: 0,
            applicableProductIds: [],
            applicableCategoryIds: [],
            applicableBrandIds: [],
            excludedProductIds: [],
            excludedCategoryIds: [],
            excludedBrandIds: [],
            startsAt: new Date().toISOString(),
            expiresAt: new Date(Date.now() + 86400000).toISOString(),
            totalUsageLimit: 100,
            perCustomerUsageLimit: 1,
            currentUsageCount: 5,
            remainingUsage: 95,
            firstOrderOnly: false,
            newCustomerOnly: false,
            allowedCustomerIds: [],
            allowedCustomerRoles: [],
            isStackable: false,
            stackWithAutoCampaigns: true,
            priority: 100,
            isPubliclyListed: true,
            status: 'active',
            effectiveStatus: 'active',
            campaignBatchCode: null,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        ],
        pagination: {
          page: 1,
          limit: 20,
          totalItems: 1,
          totalPages: 1,
          hasNextPage: false,
          hasPrevPage: false,
        },
      },
    });
    listFix.detectChanges();
    expect(listFix.nativeElement.textContent).toContain('LAUNCH10');
  });

  it('submits new coupon via AdminCouponFormComponent and displays real CampaignAnalyticsComponent metrics', async () => {
    const formFix = TestBed.createComponent(AdminCouponFormComponent);
    formFix.detectChanges();
    await formFix.whenStable();

    const nameEl = formFix.nativeElement.querySelector('#c-name') as HTMLInputElement;
    const codeEl = formFix.nativeElement.querySelector('#c-code') as HTMLInputElement;
    setInputValue(nameEl, 'Summer Deal');
    setInputValue(codeEl, 'SUMMER20');
    formFix.detectChanges();
    await formFix.whenStable();

    const submitBtn = formFix.nativeElement.querySelector(
      'button[type="submit"]',
    ) as HTMLButtonElement;
    submitBtn.click();
    formFix.detectChanges();

    const createReq = httpMock.expectOne(
      (r) => r.method === 'POST' && r.url.includes('/admin/coupons'),
    );
    expect(createReq.request.body['code']).toBe('SUMMER20');
    createReq.flush({
      success: true,
      message: 'ok',
      data: { coupon: { code: 'SUMMER20' }, coupons: [{ code: 'SUMMER20' }] },
    });

    const analyticsFix = TestBed.createComponent(CampaignAnalyticsComponent);
    analyticsFix.detectChanges();
    const analyticsReq = httpMock.expectOne((r) => r.url.includes('/admin/promotions/analytics'));
    analyticsReq.flush({
      success: true,
      message: 'ok',
      data: {
        overview: {
          totalCoupons: 3,
          activeCoupons: 2,
          totalCampaigns: 1,
          activeCampaigns: 1,
          confirmedCouponRedemptions: 12,
          totalCouponDiscountPaise: 600_000,
          totalCouponDiscount: 6000,
          totalAutomaticDiscountPaise: 400_000,
          totalAutomaticDiscount: 4000,
          discountedOrdersCount: 15,
        },
        campaigns: [
          {
            campaignId: 'camp1',
            name: 'Festive Auto',
            promotionType: 'cart_discount',
            status: 'active',
            totalRedemptions: 10,
            confirmedOrders: 8,
            totalDiscountPaise: 400_000,
            totalDiscount: 4000,
            totalRevenueInfluencedPaise: 3_000_000,
            totalRevenueInfluenced: 30000,
            usageLimit: 50,
            remainingCapacity: 40,
            startsAt: new Date().toISOString(),
            expiresAt: new Date(Date.now() + 86400000).toISOString(),
          },
        ],
      },
    });
    analyticsFix.detectChanges();
    expect(analyticsFix.nativeElement.textContent).toContain('Festive Auto');
    expect(analyticsFix.nativeElement.textContent).toContain('₹6,000');
  });
});
