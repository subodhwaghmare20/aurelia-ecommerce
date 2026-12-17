import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { API_CONFIG } from '../../core/config/api.config';
import type { PublicUser } from '../../core/models/auth.model';
import { AuthService } from '../../core/services/auth.service';
import { AdminNotificationsPage } from '../admin/notifications/pages/admin-notifications/admin-notifications';
import { NotificationBellComponent } from './components/notification-bell/notification-bell';
import { NotificationInboxPage } from './pages/notification-inbox/notification-inbox';
import { UnsubscribePage } from './pages/unsubscribe/unsubscribe';
import { NotificationCenterService } from './services/notification-center.service';

function makeUser(role: 'customer' | 'admin' = 'customer'): PublicUser {
  return {
    id: role === 'admin' ? 'adm-1' : 'cust-1',
    firstName: 'Asha',
    lastName: 'Nair',
    email: 'asha@example.com',
    mobileNumber: '+919876543210',
    profileImage: '',
    profileImageMeta: null,
    dateOfBirth: null,
    gender: null,
    role,
    roles: [role],
    permissions:
      role === 'admin'
        ? [
            'dashboard:read',
            'notifications:read',
            'notifications:manage',
            'notifications:retry',
            'notification_templates:manage',
          ]
        : ['profile:read:own', 'profile:update:own'],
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
    lastLoginAt: null,
    passwordChangedAt: null,
    activatedAt: null,
    lastActivityAt: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
}

describe('Module 21 Frontend Notification System Suite', () => {
  let httpMock: HttpTestingController;
  let authService: AuthService;
  let centerService: NotificationCenterService;
  let baseUrl: string;

  beforeEach(async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [
        NotificationBellComponent,
        NotificationInboxPage,
        UnsubscribePage,
        AdminNotificationsPage,
      ],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              queryParamMap: convertToParamMap({ token: 'signed.unsub.token' }),
            },
          },
        },
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
    centerService = TestBed.inject(NotificationCenterService);
    baseUrl = TestBed.inject(API_CONFIG).baseUrl;
    centerService.resetSession();
  });

  afterEach(() => {
    centerService.resetSession();
    httpMock.verify();
  });

  it('renders unread count badge on NotificationBellComponent and marks all read cleanly', () => {
    authService.setAuthenticatedUser(makeUser('customer'));
    centerService.initializeForUser('cust-1');
    const fixture = TestBed.createComponent(NotificationBellComponent);
    fixture.detectChanges();

    const unreadReq = httpMock.expectOne(`${baseUrl}/notifications/unread-count`);
    unreadReq.flush({ success: true, message: 'ok', data: { unreadCount: 3 } });
    fixture.detectChanges();

    const badge = fixture.nativeElement.querySelector('[data-testid="notification-unread-badge"]');
    expect(badge?.textContent?.trim()).toBe('3');

    const trigger = fixture.nativeElement.querySelector(
      '.notif-bell__trigger',
    ) as HTMLButtonElement;
    trigger.click();
    fixture.detectChanges();

    const listReq = httpMock.expectOne(`${baseUrl}/notifications?page=1&limit=8`);
    listReq.flush({
      success: true,
      message: 'ok',
      data: {
        items: [
          {
            id: 'notif-1',
            eventType: 'order.confirmed',
            category: 'orders',
            title: 'Order ORD-100 confirmed',
            message: 'Confirmed for dispatch',
            description: null,
            entityType: 'order',
            entityId: 'ord-100',
            actionUrl: '/account/orders',
            priority: 'high',
            isRead: false,
            readAt: null,
            createdAt: new Date().toISOString(),
          },
        ],
        unreadCount: 3,
        pagination: {
          page: 1,
          limit: 8,
          totalItems: 1,
          totalPages: 1,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      },
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Order ORD-100 confirmed');

    const markAllBtn = fixture.nativeElement.querySelector(
      '.notif-bell__mark-all',
    ) as HTMLButtonElement;
    markAllBtn.click();
    const markAllReq = httpMock.expectOne(`${baseUrl}/notifications/read-all`);
    expect(markAllReq.request.method).toBe('PATCH');
    markAllReq.flush({ success: true, message: 'ok', data: { modifiedCount: 3 } });
    fixture.detectChanges();
    expect(centerService.unreadCount()).toBe(0);
  });

  it('loads NotificationInboxPage and processes UnsubscribePage token submission', () => {
    const inboxFixture = TestBed.createComponent(NotificationInboxPage);
    inboxFixture.detectChanges();

    httpMock.expectOne(`${baseUrl}/notifications?page=1&limit=15`).flush({
      success: true,
      message: 'ok',
      data: {
        items: [],
        unreadCount: 0,
        pagination: {
          page: 1,
          limit: 15,
          totalItems: 0,
          totalPages: 1,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      },
    });
    inboxFixture.detectChanges();
    expect(inboxFixture.nativeElement.textContent).toContain('No notifications match this filter');

    const unsubFixture = TestBed.createComponent(UnsubscribePage);
    unsubFixture.detectChanges();
    const unsubReq = httpMock.expectOne(`${baseUrl}/notifications/unsubscribe`);
    expect(unsubReq.request.method).toBe('POST');
    expect((unsubReq.request.body as { token: string }).token).toBe('signed.unsub.token');
    unsubReq.flush({
      success: true,
      message: 'ok',
      data: { unsubscribed: true, scope: 'marketing' },
    });
    unsubFixture.detectChanges();
    expect(unsubFixture.nativeElement.textContent).toContain(
      'unsubscribed from promotional emails',
    );
  });

  it('loads AdminNotificationsPage stats, deliveries, and retries failed deliveries', () => {
    authService.setAuthenticatedUser(makeUser('admin'));
    const fixture = TestBed.createComponent(AdminNotificationsPage);
    fixture.detectChanges();

    httpMock.expectOne(`${baseUrl}/admin/notifications/stats`).flush({
      success: true,
      message: 'ok',
      data: {
        totalDeliveries: 5,
        sentCount: 3,
        deliveredCount: 1,
        failedCount: 1,
        queuedCount: 0,
        suppressedCount: 0,
        cancelledCount: 0,
        outboxPendingCount: 0,
        outboxDeadLetterCount: 0,
        suppressionListCount: 0,
        activeEmailProvider: 'dev',
        emailProviderConfigured: true,
      },
    });

    httpMock.expectOne(`${baseUrl}/admin/notification-deliveries?page=1&limit=20`).flush({
      success: true,
      message: 'ok',
      data: {
        items: [
          {
            id: 'del-fail-1',
            outboxEventId: null,
            eventKey: 'order.created',
            category: 'orders',
            recipientUserId: 'cust-1',
            recipientEmail: 'asha@example.com',
            channel: 'email',
            messageClass: 'transactional',
            templateKey: 'order.created',
            deliveryProvider: 'resend',
            status: 'failed',
            retryCount: 1,
            maxRetries: 5,
            nextRetryAt: null,
            providerMessageId: null,
            failureReason: 'Transient network error',
            sentAt: null,
            deliveredAt: null,
            openedAt: null,
            cancelledAt: null,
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
          hasPreviousPage: false,
        },
      },
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('order.created');
    expect(fixture.nativeElement.textContent).toContain('Retry');

    const buttons = Array.from(
      fixture.nativeElement.querySelectorAll('button'),
    ) as HTMLButtonElement[];
    const retryBtn = buttons.find((b) => b.textContent?.trim() === 'Retry');
    expect(retryBtn).toBeTruthy();
    retryBtn!.click();

    const retryReq = httpMock.expectOne(
      `${baseUrl}/admin/notification-deliveries/del-fail-1/retry`,
    );
    expect(retryReq.request.method).toBe('POST');
    retryReq.flush({
      success: true,
      message: 'ok',
      data: {
        delivery: {
          id: 'del-fail-1',
          outboxEventId: null,
          eventKey: 'order.created',
          category: 'orders',
          recipientUserId: 'cust-1',
          recipientEmail: 'asha@example.com',
          channel: 'email',
          messageClass: 'transactional',
          templateKey: 'order.created',
          deliveryProvider: 'resend',
          status: 'sent',
          retryCount: 2,
          maxRetries: 5,
          nextRetryAt: null,
          providerMessageId: 're_12345',
          failureReason: null,
          sentAt: new Date().toISOString(),
          deliveredAt: null,
          openedAt: null,
          cancelledAt: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      },
    });
    httpMock.expectOne(`${baseUrl}/admin/notifications/stats`).flush({
      success: true,
      message: 'ok',
      data: {
        totalDeliveries: 5,
        sentCount: 4,
        deliveredCount: 1,
        failedCount: 0,
        queuedCount: 0,
        suppressedCount: 0,
        cancelledCount: 0,
        outboxPendingCount: 0,
        outboxDeadLetterCount: 0,
        suppressionListCount: 0,
        activeEmailProvider: 'dev',
        emailProviderConfigured: true,
      },
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('re_12345');
  });
});
