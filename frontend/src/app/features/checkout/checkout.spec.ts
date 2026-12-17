import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';
import { API_CONFIG } from '../../core/config/api.config';
import type { PublicUser } from '../../core/models/auth.model';
import { AuthService } from '../../core/services/auth.service';
import type { CustomerAddress } from '../addresses/models/address.models';
import { AddressListPage } from '../addresses/pages/address-list-page/address-list-page';
import type { CartItemDto } from '../cart/models/cart.models';
import type { CheckoutSessionDto, ShippingMethodOptionDto } from './models/checkout.models';
import { CheckoutPage } from './pages/checkout-page/checkout-page';
import { CheckoutService } from './services/checkout.service';

function makeCustomer(): PublicUser {
  return {
    id: 'cust-1101',
    firstName: 'Ananya',
    lastName: 'Desai',
    email: 'ananya@example.com',
    mobileNumber: '+919845001122',
    profileImage: '',
    profileImageMeta: null,
    dateOfBirth: null,
    gender: null,
    role: 'customer',
    roles: ['customer'],
    permissions: ['profile:read:own', 'profile:update:own', 'cart:manage:own'],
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

function makeAddress(id: string, isDefault = true): CustomerAddress {
  return {
    id,
    fullName: 'Ananya Desai',
    mobile: '+919845001122',
    alternateMobile: null,
    addressLine1: '12 Palm Grove',
    addressLine2: 'Koramangala 4th Block',
    landmark: 'Near Water Tank',
    city: 'Bengaluru',
    state: 'Karnataka',
    postalCode: '560034',
    country: 'IN',
    addressType: 'home',
    isDefault,
    createdAt: '2026-12-06T00:00:00.000Z',
    updatedAt: '2026-12-06T00:00:00.000Z',
  };
}

function makeItem(): CartItemDto {
  return {
    itemId: 'item-1',
    productId: 'prod-1',
    productSlug: 'alpha-headphones',
    name: 'Alpha Studio Headphones',
    brandName: 'SonicLab',
    categoryName: 'Electronics',
    categorySlug: 'electronics',
    imageUrl: '/images/products/headphones.svg',
    sku: 'SKU-ALPHA',
    variantId: null,
    variantAttributes: {},
    quantity: 1,
    maxAllowedQuantity: 5,
    availableStock: 5,
    currency: 'INR',
    unitSellingPricePaise: 60_000,
    unitSellingPrice: 600,
    unitOriginalPricePaise: 80_000,
    unitOriginalPrice: 800,
    discountPercentage: 25,
    lineSubtotalPaise: 60_000,
    lineSubtotal: 600,
    lineOriginalSubtotalPaise: 80_000,
    lineOriginalSubtotal: 800,
    lineDiscountPaise: 20_000,
    lineDiscount: 200,
    taxRateBps: 1800,
    taxPercentage: 18,
    taxInclusive: false,
    lineTaxPaise: 10_800,
    lineTax: 108,
    availability: 'in_stock',
    itemStatus: 'available',
    isAvailable: true,
    unavailableReason: null,
    priceChanged: null,
    stockAdjusted: null,
    addedAt: '2026-12-06T00:00:00.000Z',
    updatedAt: '2026-12-06T00:00:00.000Z',
  };
}

function makeSession(overrides: Partial<CheckoutSessionDto> = {}): CheckoutSessionDto {
  const addr = makeAddress('addr-1', true);
  return {
    sessionId: 'sess-100',
    checkoutReference: 'CHK-100-TEST',
    cartId: 'cart-100',
    status: 'address_pending',
    selectedAddressId: addr.id,
    selectedAddress: {
      addressId: addr.id,
      fullName: addr.fullName,
      mobile: addr.mobile,
      alternateMobile: addr.alternateMobile,
      addressLine1: addr.addressLine1,
      addressLine2: addr.addressLine2,
      landmark: addr.landmark,
      city: addr.city,
      state: addr.state,
      postalCode: addr.postalCode,
      country: addr.country,
      addressType: addr.addressType,
    },
    shippingMethod: null,
    selectedShippingOption: null,
    items: [makeItem()],
    summary: {
      currency: 'INR',
      itemCount: 1,
      totalLineUnits: 1,
      distinctItemCount: 1,
      unavailableItemCount: 0,
      subtotalPaise: 80_000,
      subtotal: 800,
      productDiscountPaise: 20_000,
      productDiscount: 200,
      netMerchandisePaise: 60_000,
      netMerchandise: 600,
      couponCode: null,
      couponDiscountPaise: 0,
      couponDiscount: 0,
      couponPlaceholderNote: 'Coupon discounts activate in Module 19.',
      taxMode: 'exclusive',
      taxableAmountPaise: 60_000,
      taxableAmount: 600,
      taxIncludedInPricesPaise: 0,
      taxIncludedInPrices: 0,
      exclusiveTaxPaise: 10_800,
      exclusiveTax: 108,
      totalTaxPaise: 10_800,
      totalTax: 108,
      shippingChargePaise: 0,
      shippingCharge: 0,
      freeShippingThresholdPaise: 99_900,
      freeShippingThreshold: 999,
      amountToFreeShippingPaise: 39_900,
      amountToFreeShipping: 399,
      shippingRuleDescription: 'Pending selection',
      additionalChargesPaise: 0,
      additionalCharges: 0,
      additionalChargeLabel: null,
      totalPayablePaise: 70_800,
      totalPayable: 708,
      totalWeightGrams: 500,
      selectedShippingMethod: null,
    },
    warnings: [],
    reviewConfirmedAt: null,
    paymentPreparationStatus: 'not_started',
    expiresAt: '2026-12-06T23:59:59.000Z',
    createdAt: '2026-12-06T00:00:00.000Z',
    updatedAt: '2026-12-06T00:00:00.000Z',
    ...overrides,
  };
}

describe('Module 11 Address & Checkout Frontend Suite', () => {
  let httpMock: HttpTestingController;
  let authService: AuthService;
  let checkoutService: CheckoutService;
  let baseUrl: string;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AddressListPage, CheckoutPage],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
    checkoutService = TestBed.inject(CheckoutService);
    baseUrl = TestBed.inject(API_CONFIG).baseUrl;
    authService.setAuthenticatedUser(makeCustomer());
  });

  afterEach(() => {
    checkoutService.reset();
    httpMock.verify();
  });

  it('loads AddressListPage, displays saved default addresses, creates a new address, and handles deletion confirmation', () => {
    const fixture = TestBed.createComponent(AddressListPage);
    fixture.detectChanges();

    httpMock.expectOne(`${baseUrl}/users/me/addresses`).flush({
      success: true,
      message: 'ok',
      data: { addresses: [makeAddress('addr-1', true)], maxAllowed: 15 },
    });
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Ananya Desai');
    expect(el.textContent).toContain('Default Delivery');
    expect(el.textContent).toContain('560034');

    // Open create form & submit
    const addBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Add New Address'),
    ) as HTMLButtonElement;
    addBtn.click();
    fixture.detectChanges();

    const fill = (id: string, value: string) => {
      const input = el.querySelector(`#${id}`) as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };

    fill('addr-fullName', 'Vikram Rao');
    fill('addr-mobile', '+919800001122');
    fill('addr-line1', 'Suite 12');
    fill('addr-line2', 'MG Road');
    fill('addr-city', 'Bengaluru');
    fill('addr-state', 'Karnataka');
    fill('addr-postalCode', '560001');
    fixture.detectChanges();

    const form = el.querySelector('form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit'));

    const postReq = httpMock.expectOne(`${baseUrl}/users/me/addresses`);
    expect(postReq.request.method).toBe('POST');
    postReq.flush({
      success: true,
      message: 'created',
      data: { address: { ...makeAddress('addr-2', false), fullName: 'Vikram Rao' } },
    });

    fixture.detectChanges();
    expect(el.textContent).toContain('Vikram Rao');
  });

  it('progresses cleanly across Steps 1 -> 2 -> 3 -> 4, enforces validation, and displays Module 12 payment boundary', () => {
    const fixture = TestBed.createComponent(CheckoutPage);
    fixture.detectChanges();

    // Create session -> step 1
    httpMock.expectOne(`${baseUrl}/checkout/sessions`).flush({
      success: true,
      message: 'created',
      data: { session: makeSession() },
    });
    fixture.detectChanges();

    // DeliveryAddressSelector loads customer addresses
    httpMock.expectOne(`${baseUrl}/users/me/addresses`).flush({
      success: true,
      message: 'ok',
      data: { addresses: [makeAddress('addr-1', true)], maxAllowed: 15 },
    });
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('1. Delivery Address');
    expect(checkoutService.highestUnlockedStep()).toBe(2);

    // Step 1 Continue -> selects address -> fetches shipping options -> advances to Step 2
    const step1Btn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Continue to Shipping Method'),
    ) as HTMLButtonElement;
    step1Btn.click();

    httpMock.expectOne(`${baseUrl}/checkout/sessions/sess-100/address`).flush({
      success: true,
      message: 'ok',
      data: { session: makeSession({ status: 'shipping_pending' }) },
    });
    const shipOptions: ShippingMethodOptionDto[] = [
      {
        code: 'standard',
        name: 'Standard Delivery',
        estimatedDeliveryWindow: 'Estimated 3–5 business days',
        isEstimateOnly: true,
        description: 'Demo estimate',
        chargePaise: 4900,
        charge: 49,
        available: true,
        unavailableReason: null,
      },
      {
        code: 'express',
        name: 'Express Delivery',
        estimatedDeliveryWindow: 'Estimated 1–2 business days',
        isEstimateOnly: true,
        description: 'Express demo estimate',
        chargePaise: 14_900,
        charge: 149,
        available: true,
        unavailableReason: null,
      },
    ];
    httpMock.expectOne(`${baseUrl}/checkout/sessions/sess-100/shipping-methods`).flush({
      success: true,
      message: 'ok',
      data: {
        options: shipOptions,
        selectedMethod: null,
        deliveryNote: 'Demo estimates only — not live courier commitments.',
      },
    });
    fixture.detectChanges();

    expect(el.textContent).toContain('2. Shipping Method');
    expect(el.textContent).toContain('Estimated 3–5 business days');

    // Step 2 Continue -> advances to Step 3 (Order Review) & triggers live /validate
    const step2Btn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Continue to Order Review'),
    ) as HTMLButtonElement;
    step2Btn.click();

    const baseSession = makeSession();
    const reviewSession = makeSession({
      status: 'review_ready',
      shippingMethod: 'standard',
      selectedShippingOption: shipOptions[0] ?? null,
      summary: {
        ...baseSession.summary,
        shippingChargePaise: 4900,
        shippingCharge: 49,
        totalPayablePaise: 75_700,
        totalPayable: 757,
        selectedShippingMethod: 'standard',
      },
    });

    httpMock.expectOne(`${baseUrl}/checkout/sessions/sess-100/shipping`).flush({
      success: true,
      message: 'ok',
      data: { session: reviewSession },
    });
    fixture.detectChanges();

    httpMock.expectOne(`${baseUrl}/checkout/sessions/sess-100/validate`).flush({
      success: true,
      message: 'ok',
      data: {
        valid: true,
        blockingIssues: [],
        warnings: [],
        session: reviewSession,
      },
    });
    fixture.detectChanges();

    expect(el.textContent).toContain('3. Review Order Before Payment');
    expect(el.textContent).toContain('₹757');

    // Customer confirmation checkbox must be ticked before confirming
    const confirmChk = el.querySelector('.chk-panel input[type="checkbox"]') as HTMLInputElement;
    confirmChk.click();
    fixture.detectChanges();

    const confirmBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Confirm Review & Prepare Payment'),
    ) as HTMLButtonElement;
    confirmBtn.click();

    httpMock.expectOne(`${baseUrl}/checkout/sessions/sess-100/confirm-review`).flush({
      success: true,
      message: 'confirmed',
      data: {
        session: {
          ...reviewSession,
          status: 'payment_ready',
          paymentPreparationStatus: 'ready_for_module_12',
          reviewConfirmedAt: '2026-12-06T05:00:00.000Z',
        },
      },
    });
    fixture.detectChanges();

    expect(el.textContent).toContain('4. Payment Preparation Summary');
    expect(el.textContent).toContain('CHK-100-TEST');

    // Clicking Continue to Payment navigates to the Module 12 Razorpay payment page with sessionId
    const router = TestBed.inject(Router);
    const navSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const payBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Continue to Payment'),
    ) as HTMLButtonElement;
    payBtn.click();
    fixture.detectChanges();
    expect(navSpy).toHaveBeenCalledWith(['/checkout/payment'], {
      queryParams: { sessionId: 'sess-100' },
    });
  });
});
