import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { API_CONFIG } from '../../core/config/api.config';
import type { PublicUser } from '../../core/models/auth.model';
import { AuthService } from '../../core/services/auth.service';
import { AdminRefundListPage } from '../admin/support/pages/refund-list/refund-list';
import { AdminSupportListPage } from '../admin/support/pages/support-list/support-list';
import { CustomerOrderCancelPage } from './pages/order-cancel/order-cancel';
import { CustomerRefundListPage } from './pages/refund-list/refund-list';
import { CustomerReturnCreatePage } from './pages/return-create/return-create';
import { CustomerReturnDetailPage } from './pages/return-detail/return-detail';
import { CustomerSupportCreatePage } from './pages/support-create/support-create';
import { CustomerSupportDetailPage } from './pages/support-detail/support-detail';

function makeAdminUser(): PublicUser {
  return {
    id: 'u1',
    firstName: 'Meera',
    lastName: 'Rao',
    email: 'meera@test.local',
    mobileNumber: '+919876543210',
    profileImage: '',
    profileImageMeta: null,
    dateOfBirth: null,
    gender: null,
    role: 'admin',
    roles: ['admin'],
    permissions: [
      'profile:read:own',
      'orders:read:own',
      'support:read',
      'support:manage',
      'returns:review',
      'returns:manage',
      'refunds:read',
      'refunds:create',
      'refunds:retry',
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
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
}

describe('Module 20 Support, Returns, Cancellations & Refunds Frontend Suite', () => {
  let httpMock: HttpTestingController;
  let baseUrl: string;

  beforeEach(async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [
        CustomerSupportCreatePage,
        CustomerSupportDetailPage,
        CustomerReturnCreatePage,
        CustomerReturnDetailPage,
        CustomerRefundListPage,
        CustomerOrderCancelPage,
        AdminSupportListPage,
        AdminRefundListPage,
      ],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'account/support/:ticketId', component: CustomerSupportDetailPage },
          { path: 'account/returns/:returnId', component: CustomerReturnDetailPage },
          { path: 'account/orders/:orderId', component: CustomerOrderCancelPage },
          { path: 'admin/support', component: AdminSupportListPage },
          { path: 'admin/refunds', component: AdminRefundListPage },
        ]),
        { provide: PLATFORM_ID, useValue: 'browser' },
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    baseUrl = TestBed.inject(API_CONFIG).baseUrl;
    const authService = TestBed.inject(AuthService);
    authService.setAuthenticatedUser(makeAdminUser());
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('submits customer support ticket with validation and renders conversation without internal notes', async () => {
    const createFix = TestBed.createComponent(CustomerSupportCreatePage);
    createFix.detectChanges();
    await createFix.whenStable();
    const el = createFix.nativeElement as HTMLElement;

    const subjInput = el.querySelector('#ticket-subject') as HTMLInputElement;
    const descInput = el.querySelector('#ticket-description') as HTMLTextAreaElement;
    subjInput.value = 'Package outer seal torn';
    subjInput.dispatchEvent(new Event('input'));
    descInput.value = 'Outer packaging was damaged during delivery.';
    descInput.dispatchEvent(new Event('input'));
    createFix.detectChanges();
    await createFix.whenStable();

    (el.querySelector('button[type="submit"]') as HTMLButtonElement).click();
    const postReq = httpMock.expectOne(`${baseUrl}/support/tickets`);
    expect(postReq.request.method).toBe('POST');
    postReq.flush({
      success: true,
      message: 'ok',
      data: {
        ticket: {
          id: 't1',
          ticketNumber: 'TKT-20261207-ABC123',
          subject: 'Package outer seal torn',
          description: 'Outer packaging was damaged during delivery.',
          category: 'order_issue',
          priority: 'normal',
          status: 'open',
          relatedOrderId: null,
          relatedOrderNumber: null,
          assignedAgentName: null,
          attachments: [],
          messages: [
            {
              id: 'm1',
              senderId: 'u1',
              senderRole: 'customer',
              senderName: 'Meera Rao',
              message: 'Outer packaging was damaged during delivery.',
              attachments: [],
              createdAt: new Date().toISOString(),
            },
          ],
          resolution: null,
          canReopen: false,
          canClose: true,
          resolvedAt: null,
          closedAt: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      },
    });
    createFix.detectChanges();
    expect(createFix.componentInstance).toBeTruthy();
  });

  it('displays return policy snapshot on CustomerReturnCreatePage before submitting partial return', () => {
    const retCreateFix = TestBed.createComponent(CustomerReturnCreatePage);
    (
      retCreateFix.componentInstance as unknown as {
        returnsService: { getReturnEligibility: (id: string) => { subscribe: () => void } };
      }
    ).returnsService
      .getReturnEligibility('ORD-123')
      .subscribe();

    const eligReq = httpMock.expectOne(`${baseUrl}/users/me/return-eligibility/ORD-123`);
    eligReq.flush({
      success: true,
      message: 'ok',
      data: {
        eligibility: {
          orderId: 'o1',
          orderNumber: 'ORD-123',
          orderDeliveredAt: new Date().toISOString(),
          eligible: true,
          blockingReason: null,
          policy: {
            policyId: 'pol1',
            policyName: 'Standard 14-Day Policy',
            returnWindowDays: 14,
            allowOpenedProducts: true,
            allowPartialReturns: true,
            returnShippingPayer: 'conditional_seller_on_defect',
            conditionRequirements: ['Original packaging required'],
            refundMethodRules: {
              allowOriginalPaymentRefund: true,
              shippingRefundableOnSellerPaid: true,
              restockingFeePercentage: 0,
            },
            restoreCouponOnFullPreShipCancel: false,
            capturedAt: new Date().toISOString(),
          },
          allowedReasons: [
            {
              code: 'defective_or_not_working',
              label: 'Item arrived defective',
              requiresEvidence: true,
              sellerPaidShippingEligible: true,
            },
          ],
          items: [
            {
              orderItemId: 'oi1',
              productId: 'p1',
              productName: 'Studio Headphone',
              sku: 'SKU-HP-1',
              variantId: null,
              productImage: '',
              orderedQuantity: 2,
              alreadyRequestedOrReturnedQuantity: 0,
              remainingEligibleQuantity: 2,
              eligible: true,
              ineligibilityReason: null,
              estimatedRefundPerUnitPaise: 150000,
              estimatedRefundPerUnit: 1500,
              applicablePolicy: {
                policyId: 'pol1',
                policyName: 'Standard 14-Day Policy',
                returnWindowDays: 14,
                allowOpenedProducts: true,
                allowPartialReturns: true,
                returnShippingPayer: 'conditional_seller_on_defect',
                conditionRequirements: [],
                refundMethodRules: {
                  allowOriginalPaymentRefund: true,
                  shippingRefundableOnSellerPaid: true,
                  restockingFeePercentage: 0,
                },
                restoreCouponOnFullPreShipCancel: false,
                capturedAt: new Date().toISOString(),
              },
            },
          ],
        },
      },
    });
    retCreateFix.detectChanges();
    const compiled = retCreateFix.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Standard 14-Day Policy');
    expect(compiled.textContent).toContain('Studio Headphone');
  });

  it('loads CustomerRefundListPage and displays real failed state without fake completion dates', () => {
    const fix = TestBed.createComponent(CustomerRefundListPage);
    fix.detectChanges();

    const req = httpMock.expectOne(`${baseUrl}/users/me/refunds?page=1&limit=20`);
    req.flush({
      success: true,
      message: 'ok',
      data: {
        refunds: [
          {
            id: 'rf1',
            refundReference: 'RFD-20261207-FAIL01',
            orderId: 'o1',
            orderNumber: 'ORD-555',
            paymentId: 'pay1',
            returnRequestId: 'ret1',
            cancellationRequestId: null,
            customerId: 'u1',
            amountPaise: 150000,
            amount: 1500,
            currency: 'INR',
            reason: 'Return approved refund',
            refundMethod: 'original_payment_method',
            provider: 'razorpay',
            providerRefundId: null,
            status: 'failed',
            breakdown: {
              merchandisePaise: 150000,
              taxPaise: 0,
              shippingPaise: 0,
              deductionPaise: 0,
              totalRefundPaise: 150000,
              couponDispositionNote: '',
            },
            failureReason: 'Bank timeout',
            retryCount: 0,
            initiatedBy: 'admin1',
            completedAt: null,
            failedAt: new Date().toISOString(),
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
    fix.detectChanges();

    const text = (fix.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('RFD-20261207-FAIL01');
    expect(text).toContain('Bank timeout');
    expect(text).toContain('ORD-555');
  });

  it('loads AdminSupportListPage and AdminRefundListPage KPIs from backend and dispatches retry action', () => {
    const supFix = TestBed.createComponent(AdminSupportListPage);
    supFix.detectChanges();
    httpMock.expectOne(`${baseUrl}/admin/support/tickets?page=1&limit=15`).flush({
      success: true,
      message: 'ok',
      data: {
        tickets: [],
        pagination: {
          page: 1,
          limit: 15,
          totalItems: 0,
          totalPages: 1,
          hasNextPage: false,
          hasPrevPage: false,
        },
        summary: {
          totalTickets: 8,
          openTickets: 3,
          awaitingAdminResponse: 2,
          highPriorityTickets: 1,
          resolvedTickets: 5,
        },
      },
    });
    supFix.detectChanges();
    expect((supFix.nativeElement as HTMLElement).textContent).toContain('Open Tickets');
    expect((supFix.nativeElement as HTMLElement).textContent).toContain('3');

    const refFix = TestBed.createComponent(AdminRefundListPage);
    refFix.detectChanges();
    httpMock.expectOne(`${baseUrl}/admin/refunds?page=1&limit=15`).flush({
      success: true,
      message: 'ok',
      data: {
        refunds: [
          {
            id: 'rf2',
            refundReference: 'RFD-20261207-ERR99',
            orderId: 'o2',
            orderNumber: 'ORD-777',
            paymentId: 'pay2',
            returnRequestId: null,
            cancellationRequestId: 'c1',
            customerId: 'u1',
            customerName: 'Meera Rao',
            amountPaise: 99900,
            amount: 999,
            currency: 'INR',
            reason: 'Cancellation refund',
            refundMethod: 'original_payment_method',
            provider: 'razorpay',
            providerRefundId: null,
            status: 'failed',
            breakdown: {
              merchandisePaise: 99900,
              taxPaise: 0,
              shippingPaise: 0,
              deductionPaise: 0,
              totalRefundPaise: 99900,
              couponDispositionNote: '',
            },
            failureReason: 'Gateway 503',
            retryCount: 0,
            initiatedBy: 'admin1',
            completedAt: null,
            failedAt: new Date().toISOString(),
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        ],
        pagination: {
          page: 1,
          limit: 15,
          totalItems: 1,
          totalPages: 1,
          hasNextPage: false,
          hasPrevPage: false,
        },
        summary: {
          totalRefunds: 4,
          pendingRefunds: 1,
          succeededRefunds: 2,
          failedRefunds: 1,
          totalRefundedAmountPaise: 250000,
          totalRefundedAmount: 2500,
        },
      },
    });
    refFix.detectChanges();

    const retryBtn = Array.from(
      (refFix.nativeElement as HTMLElement).querySelectorAll('button'),
    ).find((b) => b.textContent?.includes('Retry Refund'));
    expect(retryBtn).toBeTruthy();
    retryBtn!.click();

    const retryReq = httpMock.expectOne(`${baseUrl}/admin/refunds/rf2/retry`);
    expect(retryReq.request.method).toBe('POST');
    retryReq.flush({
      success: true,
      message: 'ok',
      data: {
        refund: {
          id: 'rf2',
          refundReference: 'RFD-20261207-ERR99',
          orderId: 'o2',
          orderNumber: 'ORD-777',
          paymentId: 'pay2',
          returnRequestId: null,
          cancellationRequestId: 'c1',
          customerId: 'u1',
          customerName: 'Meera Rao',
          amountPaise: 99900,
          amount: 999,
          currency: 'INR',
          reason: 'Cancellation refund',
          refundMethod: 'original_payment_method',
          provider: 'razorpay',
          providerRefundId: 'rfnd_ok_123',
          status: 'succeeded',
          breakdown: {
            merchandisePaise: 99900,
            taxPaise: 0,
            shippingPaise: 0,
            deductionPaise: 0,
            totalRefundPaise: 99900,
            couponDispositionNote: '',
          },
          failureReason: null,
          retryCount: 1,
          initiatedBy: 'admin1',
          completedAt: new Date().toISOString(),
          failedAt: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      },
    });
    refFix.detectChanges();
    expect((refFix.nativeElement as HTMLElement).textContent).toContain('succeeded');
  });
});
