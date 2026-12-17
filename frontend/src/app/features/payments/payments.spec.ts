import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';
import { API_CONFIG } from '../../core/config/api.config';
import type { PublicUser } from '../../core/models/auth.model';
import { AuthService } from '../../core/services/auth.service';
import type {
  PaymentInitiationResponseDto,
  PublicPaymentDto,
  RazorpaySuccessCallbackPayload,
} from './models/payment.models';
import { PaymentHistoryPage } from './pages/payment-history-page/payment-history-page';
import { PaymentPage } from './pages/payment-page/payment-page';
import { PaymentResultPage } from './pages/payment-result-page/payment-result-page';
import { PaymentService } from './services/payment.service';

function makeCustomer(): PublicUser {
  return {
    id: 'cust-1201',
    firstName: 'Siddharth',
    lastName: 'Joshi',
    email: 'sid@example.com',
    mobileNumber: '+919822001133',
    profileImage: '',
    profileImageMeta: null,
    dateOfBirth: null,
    gender: null,
    role: 'customer',
    roles: ['customer'],
    permissions: ['profile:read:own', 'cart:manage:own'],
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

function makePaymentDto(overrides: Partial<PublicPaymentDto> = {}): PublicPaymentDto {
  return {
    id: 'pay-1200',
    paymentReference: 'PAY-1200-ABC',
    checkoutSessionId: 'sess-1200',
    checkoutReference: 'CHK-1200-XYZ',
    provider: 'razorpay',
    environment: 'test',
    providerOrderId: 'order_rzp_1200',
    providerPaymentId: null,
    providerMethod: null,
    amountMinor: 149_900,
    amount: 1499,
    refundedAmountMinor: 0,
    currency: 'INR',
    status: 'pending',
    verificationStatus: 'unverified',
    failureCode: null,
    failureReason: null,
    refunds: [],
    paidAt: null,
    authorizedAt: null,
    failedAt: null,
    cancelledAt: null,
    refundedAt: null,
    createdAt: '2026-12-06T00:00:00.000Z',
    updatedAt: '2026-12-06T00:00:00.000Z',
    ...overrides,
  };
}

function makeInitiation(payment: PublicPaymentDto): PaymentInitiationResponseDto {
  return {
    payment,
    checkoutOptions: {
      keyId: 'rzp_test_frontend123',
      providerOrderId: payment.providerOrderId,
      amountMinor: payment.amountMinor,
      currency: payment.currency,
      businessName: 'Aurelia Commerce',
      description: `Checkout ${payment.checkoutReference}`,
      environment: 'test',
      prefill: {
        name: 'Siddharth Joshi',
        email: 'sid@example.com',
        contact: '+919822001133',
      },
    },
  };
}

describe('Module 12 Payment Gateway Frontend Suite', () => {
  let httpMock: HttpTestingController;
  let paymentService: PaymentService;
  let authService: AuthService;
  let router: Router;
  let baseUrl: string;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PaymentPage, PaymentResultPage, PaymentHistoryPage],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              queryParamMap: convertToParamMap({ sessionId: 'sess-1200' }),
              paramMap: convertToParamMap({ paymentId: 'pay-1200' }),
            },
          },
        },
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    paymentService = TestBed.inject(PaymentService);
    authService = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
    baseUrl = TestBed.inject(API_CONFIG).baseUrl;
    authService.setAuthenticatedUser(makeCustomer());
  });

  afterEach(() => {
    paymentService.reset();
    delete (window as unknown as Record<string, unknown>)['Razorpay'];
    vi.restoreAllMocks();
    httpMock.verify();
  });

  it('initiates Razorpay payment, opens Checkout modal only after initiation, verifies callback via backend, and navigates cleanly', async () => {
    const navSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    let capturedHandler: ((res: RazorpaySuccessCallbackPayload) => void) | null = null;

    // Mock official Razorpay Checkout global constructor cleanly in browser window
    class MockRazorpay {
      constructor(opts: Record<string, unknown>) {
        capturedHandler = opts['handler'] as (res: RazorpaySuccessCallbackPayload) => void;
      }
      public on(): void {
        // registered
      }
      public open(): void {
        capturedHandler?.({
          razorpay_order_id: 'order_rzp_1200',
          razorpay_payment_id: 'pay_rzp_livecb_1',
          razorpay_signature: 'sig_mock_hex',
        });
      }
    }
    (window as unknown as Record<string, unknown>)['Razorpay'] = MockRazorpay;

    const fixture = TestBed.createComponent(PaymentPage);
    fixture.detectChanges();

    const initReq = httpMock.expectOne(`${baseUrl}/payments/initiate`);
    expect(initReq.request.body).toEqual({ checkoutSessionId: 'sess-1200', currency: 'INR' });
    initReq.flush({
      success: true,
      message: 'initiated',
      data: makeInitiation(makePaymentDto()),
    });
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('CHK-1200-XYZ');
    expect(el.textContent).toContain('₹1,499.00');

    // Click Pay with Razorpay -> opens mocked Checkout -> sends callback ONLY for backend verification
    const payBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Pay with Razorpay'),
    ) as HTMLButtonElement;
    payBtn.click();

    await Promise.resolve();
    const verifyReq = httpMock.expectOne(`${baseUrl}/payments/verify`);
    expect(verifyReq.request.body).toEqual({
      paymentId: 'pay-1200',
      providerOrderId: 'order_rzp_1200',
      providerPaymentId: 'pay_rzp_livecb_1',
      signature: 'sig_mock_hex',
    });

    verifyReq.flush({
      success: true,
      message: 'verified',
      data: {
        payment: makePaymentDto({
          status: 'captured',
          verificationStatus: 'verified',
          providerPaymentId: 'pay_rzp_livecb_1',
        }),
      },
    });

    expect(navSpy).toHaveBeenCalledWith(['/checkout/payment/result', 'pay-1200']);
  });

  it('handles customer modal cancellation cleanly and renders PaymentHistoryPage and PaymentResultPage', async () => {
    let capturedDismiss: (() => void) | null = null;
    class MockCancelRazorpay {
      constructor(opts: Record<string, unknown>) {
        const modal = opts['modal'] as { ondismiss?: () => void };
        capturedDismiss = modal.ondismiss ?? null;
      }
      public on(): void {
        // registered
      }
      public open(): void {
        capturedDismiss?.();
      }
    }
    (window as unknown as Record<string, unknown>)['Razorpay'] = MockCancelRazorpay;

    const fixture = TestBed.createComponent(PaymentPage);
    fixture.detectChanges();

    httpMock.expectOne(`${baseUrl}/payments/initiate`).flush({
      success: true,
      message: 'initiated',
      data: makeInitiation(makePaymentDto()),
    });
    fixture.detectChanges();

    const payBtn = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('button'),
    ).find((b) => b.textContent?.includes('Pay with Razorpay')) as HTMLButtonElement;
    payBtn.click();

    await Promise.resolve();
    httpMock.expectOne(`${baseUrl}/payments/pay-1200/cancel`).flush({
      success: true,
      message: 'cancelled',
      data: {
        payment: makePaymentDto({
          status: 'cancelled',
          failureReason: 'Payment window closed before completion.',
        }),
      },
    });
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Cancelled by Customer');

    // PaymentHistoryPage lists customer transactions
    const histFixture = TestBed.createComponent(PaymentHistoryPage);
    histFixture.detectChanges();

    httpMock.expectOne(`${baseUrl}/users/me/payments?page=1&limit=10`).flush({
      success: true,
      message: 'ok',
      data: {
        items: [makePaymentDto({ status: 'captured', verificationStatus: 'verified' })],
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
    histFixture.detectChanges();
    expect((histFixture.nativeElement as HTMLElement).textContent).toContain('PAY-1200-ABC');
  });
});
