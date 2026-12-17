import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';
import { API_CONFIG } from '../../core/config/api.config';
import type { PublicUser } from '../../core/models/auth.model';
import { AuthService } from '../../core/services/auth.service';
import type { PublicPaymentDto } from '../payments/models/payment.models';
import { PaymentResultPage } from '../payments/pages/payment-result-page/payment-result-page';
import type { OrderDto, OrderListItemDto } from './models/order.model';
import { OrderConfirmationPage } from './pages/order-confirmation/order-confirmation';
import { OrderDetailsPage } from './pages/order-details/order-details';
import { OrderListPage } from './pages/order-list/order-list';
import { OrderService } from './services/order.service';

function makeCustomer(): PublicUser {
  return {
    id: 'cust-1301',
    firstName: 'Nikhil',
    lastName: 'Verma',
    email: 'nikhil@example.com',
    mobileNumber: '+919877001122',
    profileImage: '',
    profileImageMeta: null,
    dateOfBirth: null,
    gender: null,
    role: 'customer',
    roles: ['customer'],
    permissions: ['profile:read:own', 'cart:manage:own', 'orders:read:own'],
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

function makeOrderDto(overrides: Partial<OrderDto> = {}): OrderDto {
  return {
    id: 'ord-1300',
    orderNumber: 'ORD-20261206-ABC123',
    customerId: 'cust-1301',
    checkoutSessionId: 'sess-1300',
    checkoutReference: 'CHK-1300-XYZ',
    source: 'web_checkout',
    fulfillmentStatus: 'confirmed',
    itemCount: 1,
    totalUnits: 2,
    items: [
      {
        itemId: 'oi-1',
        productId: 'prod-1',
        productName: 'WH-900 Studio Headphones',
        productSlug: 'wh-900-studio-headphones',
        sku: 'SNY-WH900-BLK',
        variantId: 'SNY-WH900-BLK',
        productImage: '/images/products/headphones.svg',
        selectedVariant: { color: 'Matte Black' },
        selectedSpecifications: [
          { key: 'battery', label: 'Battery Life', value: '40 Hours', group: 'Power' },
        ],
        quantity: 2,
        originalUnitPricePaise: 200_000,
        originalUnitPrice: 2000,
        discountPerUnitPaise: 50_000,
        discountPerUnit: 500,
        finalUnitPricePaise: 150_000,
        finalUnitPrice: 1500,
        discountPercentage: 25,
        taxRateBps: 1800,
        taxPercentage: 18,
        taxInclusive: true,
        taxAmountPaise: 45_763,
        taxAmount: 457.63,
        lineSubtotalPaise: 300_000,
        lineSubtotal: 3000,
        lineTotalPaise: 300_000,
        lineTotal: 3000,
      },
    ],
    shippingAddress: {
      fullName: 'Nikhil Verma',
      mobile: '+919877001122',
      alternateMobile: null,
      email: 'nikhil@example.com',
      addressLine1: '18 Church Street',
      addressLine2: 'Floor 3',
      landmark: null,
      city: 'Bengaluru',
      state: 'Karnataka',
      postalCode: '560001',
      country: 'India',
      addressType: 'home',
    },
    billingAddress: {
      fullName: 'Nikhil Verma',
      mobile: '+919877001122',
      alternateMobile: null,
      email: 'nikhil@example.com',
      addressLine1: '18 Church Street',
      addressLine2: 'Floor 3',
      landmark: null,
      city: 'Bengaluru',
      state: 'Karnataka',
      postalCode: '560001',
      country: 'India',
      addressType: 'home',
    },
    shippingOption: {
      method: 'standard',
      name: 'Standard Ground Delivery',
      estimatedDeliveryWindow: '3-5 business days (estimated)',
      isEstimateOnly: true,
      description: 'Free standard shipping above ₹999',
      chargePaise: 0,
      charge: 0,
    },
    pricing: {
      subtotalPaise: 400_000,
      subtotal: 4000,
      itemDiscountsPaise: 100_000,
      itemDiscounts: 1000,
      couponDiscountPaise: 0,
      couponDiscount: 0,
      netMerchandisePaise: 300_000,
      netMerchandise: 3000,
      shippingChargesPaise: 0,
      shippingCharges: 0,
      taxAmountPaise: 45_763,
      taxAmount: 457.63,
      taxIncludedInPricesPaise: 45_763,
      exclusiveTaxPaise: 0,
      grandTotalPaise: 300_000,
      grandTotal: 3000,
      currency: 'INR',
    },
    payment: {
      paymentId: 'pay-1300',
      paymentReference: 'PAY-1300-OK',
      provider: 'razorpay',
      providerOrderId: 'order_rzp_1300',
      providerPaymentId: 'pay_rzp_1300',
      method: 'upi',
      status: 'captured',
      verificationStatus: 'verified',
      paidAt: '2026-12-06T08:00:00.000Z',
    },
    tracking: {
      carrierName: null,
      trackingNumber: null,
      trackingUrl: null,
      estimatedDeliveryAt: null,
      isShipmentIntegrated: false,
    },
    cancellation: {
      eligible: true,
      reason: null,
      requestedAt: null,
      cancelledAt: null,
      inventoryRestored: false,
      refundStatus: 'not_required',
      refundReference: null,
    },
    statusHistory: [
      {
        id: 'ev-1',
        orderId: 'ord-1300',
        orderNumber: 'ORD-20261206-ABC123',
        previousStatus: null,
        newStatus: 'confirmed',
        description: 'Payment verified and order confirmed.',
        occurredAt: '2026-12-06T08:00:00.000Z',
        actorRole: 'system',
        eventSource: 'payment_verification',
      },
    ],
    businessSummary: {
      documentTitle: 'Order Summary Receipt',
      summaryReference: 'ORD-SUM-ORD-20261206-ABC123',
      legalName: 'Aurelia Commerce',
      address: '',
      supportEmail: 'support@aureliacommerce.local',
      taxRegistrationId: null,
      isFormalTaxInvoice: false,
      complianceNotice: 'Customer order summary only. No unverified GST tax invoice claim.',
    },
    confirmedAt: '2026-12-06T08:00:00.000Z',
    deliveredAt: null,
    createdAt: '2026-12-06T08:00:00.000Z',
    updatedAt: '2026-12-06T08:00:00.000Z',
    ...overrides,
  };
}

function makeOrderListItem(overrides: Partial<OrderListItemDto> = {}): OrderListItemDto {
  return {
    id: 'ord-1300',
    orderNumber: 'ORD-20261206-ABC123',
    fulfillmentStatus: 'confirmed',
    paymentStatus: 'captured',
    paymentMethod: 'upi',
    itemCount: 1,
    totalUnits: 2,
    grandTotalPaise: 300_000,
    grandTotal: 3000,
    currency: 'INR',
    cancellable: true,
    previewItems: [
      {
        productName: 'WH-900 Studio Headphones',
        productSlug: 'wh-900-studio-headphones',
        productImage: '/images/products/headphones.svg',
        quantity: 2,
        sku: 'SNY-WH900-BLK',
      },
    ],
    createdAt: '2026-12-06T08:00:00.000Z',
    updatedAt: '2026-12-06T08:00:00.000Z',
    ...overrides,
  };
}

function makeCapturedPayment(): PublicPaymentDto {
  return {
    id: 'pay-1300',
    paymentReference: 'PAY-1300-OK',
    checkoutSessionId: 'sess-1300',
    checkoutReference: 'CHK-1300-XYZ',
    provider: 'razorpay',
    environment: 'test',
    providerOrderId: 'order_rzp_1300',
    providerPaymentId: 'pay_rzp_1300',
    providerMethod: 'upi',
    amountMinor: 300_000,
    amount: 3000,
    refundedAmountMinor: 0,
    currency: 'INR',
    status: 'captured',
    verificationStatus: 'verified',
    failureCode: null,
    failureReason: null,
    refunds: [],
    paidAt: '2026-12-06T08:00:00.000Z',
    authorizedAt: null,
    failedAt: null,
    cancelledAt: null,
    refundedAt: null,
    createdAt: '2026-12-06T08:00:00.000Z',
    updatedAt: '2026-12-06T08:00:00.000Z',
  };
}

describe('Module 13 Orders, Confirmation & Tracking Frontend Suite', () => {
  let httpMock: HttpTestingController;
  let orderService: OrderService;
  let authService: AuthService;
  let router: Router;
  let baseUrl: string;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PaymentResultPage, OrderConfirmationPage, OrderListPage, OrderDetailsPage],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap({
                paymentId: 'pay-1300',
                orderNumber: 'ORD-20261206-ABC123',
              }),
              queryParamMap: convertToParamMap({}),
            },
          },
        },
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    orderService = TestBed.inject(OrderService);
    authService = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
    baseUrl = TestBed.inject(API_CONFIG).baseUrl;
    authService.setAuthenticatedUser(makeCustomer());
    httpMock.match(`${baseUrl}/users/me/wishlist?page=1&limit=24`).forEach((req) =>
      req.flush({
        success: true,
        message: 'ok',
        data: {
          items: [],
          pagination: {
            currentPage: 1,
            totalPages: 1,
            totalProducts: 0,
            limit: 24,
            hasNextPage: false,
            hasPreviousPage: false,
          },
        },
      }),
    );
  });

  afterEach(() => {
    orderService.reset();
    vi.restoreAllMocks();
    httpMock.match(`${baseUrl}/users/me/wishlist?page=1&limit=24`).forEach((req) =>
      req.flush({
        success: true,
        message: 'ok',
        data: {
          items: [],
          pagination: {
            currentPage: 1,
            totalPages: 1,
            totalProducts: 0,
            limit: 24,
            hasNextPage: false,
            hasPreviousPage: false,
          },
        },
      }),
    );
    httpMock.verify();
  });

  it('places order from verified PaymentResultPage, refreshes cart count, and renders OrderConfirmationPage', () => {
    const navSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    const payFixture = TestBed.createComponent(PaymentResultPage);
    payFixture.detectChanges();

    httpMock.expectOne(`${baseUrl}/payments/pay-1300`).flush({
      success: true,
      message: 'ok',
      data: { payment: makeCapturedPayment() },
    });
    payFixture.detectChanges();

    const placeBtn = Array.from(
      (payFixture.nativeElement as HTMLElement).querySelectorAll('button'),
    ).find((b) => b.textContent?.includes('Place Order & Confirm')) as HTMLButtonElement;
    expect(placeBtn).toBeTruthy();
    placeBtn.click();

    const orderReq = httpMock.expectOne(`${baseUrl}/orders`);
    expect(orderReq.request.method).toBe('POST');
    expect(orderReq.request.body).toEqual({
      checkoutSessionId: 'sess-1300',
      paymentId: 'pay-1300',
      idempotencyKey: 'ord_web_sess-1300_pay-1300',
    });

    const createdOrder = makeOrderDto();
    orderReq.flush({
      success: true,
      message: 'placed',
      data: { order: createdOrder, alreadyCreated: false },
    });

    // Cart refresh request triggered cleanly to clear purchased cart items live
    httpMock.expectOne(`${baseUrl}/cart`).flush({
      success: true,
      message: 'ok',
      data: {
        cartId: 'cart-1',
        ownerType: 'customer',
        currency: 'INR',
        items: [],
        warnings: [],
        summary: {
          itemCount: 0,
          totalUnits: 0,
          subtotalPaise: 0,
          subtotal: 0,
          productDiscountPaise: 0,
          productDiscount: 0,
          netMerchandisePaise: 0,
          netMerchandise: 0,
          taxIncludedInPricesPaise: 0,
          taxIncludedInPrices: 0,
          exclusiveTaxPaise: 0,
          exclusiveTax: 0,
          totalTaxPaise: 0,
          totalTax: 0,
          shippingChargePaise: 0,
          shippingCharge: 0,
          shippingRuleDescription: '',
          totalPayablePaise: 0,
          totalPayable: 0,
          currency: 'INR',
          unavailableItemCount: 0,
          hasPriceChanges: false,
          hasStockAdjustments: false,
        },
        expiresAt: null,
        updatedAt: '2026-12-06T08:00:00.000Z',
      },
    });

    expect(navSpy).toHaveBeenCalledWith(['/order-confirmation', 'ORD-20261206-ABC123']);

    // Render OrderConfirmationPage and verify backend data
    const confFixture = TestBed.createComponent(OrderConfirmationPage);
    confFixture.detectChanges();

    httpMock.expectOne(`${baseUrl}/users/me/orders/ORD-20261206-ABC123`).flush({
      success: true,
      message: 'ok',
      data: { order: createdOrder },
    });
    confFixture.detectChanges();

    const confText = (confFixture.nativeElement as HTMLElement).textContent ?? '';
    expect(confText).toContain('Thank you! Your order has been placed successfully.');
    expect(confText).toContain('ORD-20261206-ABC123');
    expect(confText).toContain('18 Church Street');
    expect(confText).toContain('₹3,000.00');
  });

  it('loads paginated OrderListPage, cancels an eligible order, and renders OrderDetailsPage timeline & print summary', () => {
    const listFixture = TestBed.createComponent(OrderListPage);
    listFixture.detectChanges();

    httpMock.expectOne(`${baseUrl}/users/me/orders?page=1&limit=10&sort=newest`).flush({
      success: true,
      message: 'ok',
      data: {
        items: [makeOrderListItem()],
        pagination: {
          currentPage: 1,
          totalPages: 1,
          totalProducts: 1,
          limit: 10,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      },
    });
    listFixture.detectChanges();

    const listEl = listFixture.nativeElement as HTMLElement;
    expect(listEl.textContent).toContain('ORD-20261206-ABC123');
    expect(listEl.textContent).toContain('WH-900 Studio Headphones');

    // Open cancel dialog and confirm cancellation
    const cancelBtn = Array.from(listEl.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Cancel Order'),
    ) as HTMLButtonElement;
    cancelBtn.click();
    listFixture.detectChanges();

    const textarea = listEl.querySelector('#cancel-reason-input') as HTMLTextAreaElement;
    textarea.value = 'Selected wrong color variant';
    textarea.dispatchEvent(new Event('input'));
    listFixture.detectChanges();

    const confirmCancelBtn = Array.from(listEl.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Confirm Cancellation'),
    ) as HTMLButtonElement;
    confirmCancelBtn.click();

    httpMock.expectOne(`${baseUrl}/users/me/orders/ORD-20261206-ABC123/cancel`).flush({
      success: true,
      message: 'cancelled',
      data: {
        order: makeOrderDto({
          fulfillmentStatus: 'cancelled',
          cancellation: {
            eligible: false,
            reason: 'Selected wrong color variant',
            requestedAt: '2026-12-06T08:05:00.000Z',
            cancelledAt: '2026-12-06T08:05:00.000Z',
            inventoryRestored: true,
            refundStatus: 'pending_review',
            refundReference: null,
          },
        }),
      },
    });
    listFixture.detectChanges();
    expect(listEl.textContent).toContain('Cancelled');

    // Render OrderDetailsPage and verify honest timeline, compliance notice, and print trigger
    const detailFixture = TestBed.createComponent(OrderDetailsPage);
    detailFixture.detectChanges();

    httpMock.expectOne(`${baseUrl}/users/me/orders/ORD-20261206-ABC123`).flush({
      success: true,
      message: 'ok',
      data: { order: makeOrderDto() },
    });
    httpMock.expectOne(`${baseUrl}/users/me/orders/ORD-20261206-ABC123/tracking`).flush({
      success: true,
      message: 'ok',
      data: {
        orderId: 'ord-1300',
        orderNumber: 'ORD-20261206-ABC123',
        fulfillmentStatus: 'confirmed',
        paymentStatus: 'captured',
        shippingOption: makeOrderDto().shippingOption,
        tracking: makeOrderDto().tracking,
        history: makeOrderDto().statusHistory,
        shipments: [],
        fulfillmentProgress: { totalUnits: 2, shippedUnits: 0, deliveredUnits: 0, percentage: 0 },
        createdAt: '2026-12-06T08:00:00.000Z',
        updatedAt: '2026-12-06T08:00:00.000Z',
      },
    });
    detailFixture.detectChanges();

    const detailEl = detailFixture.nativeElement as HTMLElement;
    expect(detailEl.textContent).toContain('Order Summary Receipt');
    expect(detailEl.textContent).toContain('Battery Life');
    expect(detailEl.textContent).toContain('Pending upcoming fulfillment milestone');
    expect(detailEl.textContent).toContain('No unverified GST tax invoice claim');

    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    const printBtn = Array.from(detailEl.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Print Order Summary'),
    ) as HTMLButtonElement;
    printBtn.click();
    expect(printSpy).toHaveBeenCalledTimes(1);
  });
});
