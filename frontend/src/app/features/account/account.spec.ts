import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { API_CONFIG } from '../../core/config/api.config';
import type { PublicUser } from '../../core/models/auth.model';
import { AuthService } from '../../core/services/auth.service';
import { AccountOverviewPage } from './pages/account-overview/account-overview';
import { AccountNotificationsPage } from './pages/notifications/notifications';
import { AccountPreferencesPage } from './pages/preferences/preferences';
import { AccountProfilePage } from './pages/profile/profile';
import { AccountSecurityPage } from './pages/security/security';

function makeCustomer(overrides: Partial<PublicUser> = {}): PublicUser {
  return {
    id: 'cust-801',
    firstName: 'Meera',
    lastName: 'Rao',
    email: 'meera@example.com',
    mobileNumber: '+919876543210',
    profileImage: '',
    profileImageMeta: null,
    dateOfBirth: '1996-08-14',
    gender: 'female',
    role: 'customer',
    roles: ['customer'],
    permissions: ['profile:read:own', 'profile:update:own', 'orders:read:own'],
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
    lastLoginAt: '2026-12-06T03:00:00.000Z',
    passwordChangedAt: null,
    activatedAt: '2026-12-01T00:00:00.000Z',
    lastActivityAt: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-06T03:00:00.000Z',
    ...overrides,
  };
}

describe('Module 08 Customer Dashboard & Profile Suite', () => {
  let httpMock: HttpTestingController;
  let authService: AuthService;
  let baseUrl: string;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        AccountOverviewPage,
        AccountProfilePage,
        AccountSecurityPage,
        AccountPreferencesPage,
        AccountNotificationsPage,
      ],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
    baseUrl = TestBed.inject(API_CONFIG).baseUrl;
    authService.setAuthenticatedUser(makeCustomer());
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('loads AccountOverviewPage with backend customer profile, unfabricated stat placeholders, and working mobile sidebar drawer', () => {
    const fixture = TestBed.createComponent(AccountOverviewPage);
    httpMock
      .match(`${baseUrl}/users/me/recently-viewed?limit=30`)
      .forEach((req) =>
        req.flush({ success: true, message: 'ok', data: { items: [], totalCount: 0 } }),
      );

    fixture.detectChanges();

    httpMock.expectOne(`${baseUrl}/users/me`).flush({
      success: true,
      message: 'ok',
      data: {
        user: makeCustomer(),
        accountSummary: {
          totalOrders: null,
          pendingOrders: null,
          completedOrders: null,
          wishlistItems: null,
          modulesEnabled: { orders: false, wishlist: false },
          profileCompletion: { percentage: 83, missingFields: ['Profile photo'] },
        },
      },
    });

    httpMock
      .match(`${baseUrl}/users/me/recently-viewed?limit=30`)
      .forEach((req) =>
        req.flush({ success: true, message: 'ok', data: { items: [], totalCount: 0 } }),
      );

    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.textContent).toContain('Welcome back, Meera Rao');
    expect(compiled.textContent).toContain('83%');
    expect(compiled.textContent).toContain('Not Yet Active');
    expect(compiled.textContent).toContain('My Profile');
    expect(compiled.textContent).not.toContain('Roles Management');

    const menuToggle = compiled.querySelector(
      'button[aria-label="Open account navigation menu"]',
    ) as HTMLButtonElement;
    menuToggle.click();
    httpMock
      .match(`${baseUrl}/users/me/recently-viewed?limit=30`)
      .forEach((req) =>
        req.flush({ success: true, message: 'ok', data: { items: [], totalCount: 0 } }),
      );

    fixture.detectChanges();
    expect(compiled.querySelector('.acct-drawer')).toBeTruthy();

    const closeBtn = compiled.querySelector(
      'button[aria-label="Close account navigation menu"]',
    ) as HTMLButtonElement;
    closeBtn.click();
    httpMock
      .match(`${baseUrl}/users/me/recently-viewed?limit=30`)
      .forEach((req) =>
        req.flush({ success: true, message: 'ok', data: { items: [], totalCount: 0 } }),
      );

    fixture.detectChanges();
    expect(compiled.querySelector('.acct-drawer')).toBeFalsy();
  });

  it('displays profile data, prevents invalid submission, saves updates, and previews selected images cleanly', () => {
    const fixture = TestBed.createComponent(AccountProfilePage);
    httpMock
      .match(`${baseUrl}/users/me/recently-viewed?limit=30`)
      .forEach((req) =>
        req.flush({ success: true, message: 'ok', data: { items: [], totalCount: 0 } }),
      );

    fixture.detectChanges();

    httpMock.expectOne(`${baseUrl}/users/me`).flush({
      success: true,
      message: 'ok',
      data: { user: makeCustomer() },
    });

    httpMock
      .match(`${baseUrl}/users/me/recently-viewed?limit=30`)
      .forEach((req) =>
        req.flush({ success: true, message: 'ok', data: { items: [], totalCount: 0 } }),
      );

    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;

    const firstNameInput = compiled.querySelector('#prof-first-name') as HTMLInputElement;
    expect(firstNameInput.value).toBe('Meera');

    // Invalid empty first name disables submit button
    firstNameInput.value = '';
    firstNameInput.dispatchEvent(new Event('input'));
    firstNameInput.dispatchEvent(new Event('blur'));
    httpMock
      .match(`${baseUrl}/users/me/recently-viewed?limit=30`)
      .forEach((req) =>
        req.flush({ success: true, message: 'ok', data: { items: [], totalCount: 0 } }),
      );

    fixture.detectChanges();

    const saveBtn = compiled.querySelector(
      'app-profile-form button[type="submit"]',
    ) as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(true);

    // Valid name change enables submit & updates backend
    firstNameInput.value = 'Meera Kumari';
    firstNameInput.dispatchEvent(new Event('input'));
    httpMock
      .match(`${baseUrl}/users/me/recently-viewed?limit=30`)
      .forEach((req) =>
        req.flush({ success: true, message: 'ok', data: { items: [], totalCount: 0 } }),
      );

    fixture.detectChanges();
    expect(saveBtn.disabled).toBe(false);
    saveBtn.click();

    const patchReq = httpMock.expectOne(`${baseUrl}/users/me`);
    expect(patchReq.request.method).toBe('PATCH');
    expect(patchReq.request.body).toEqual({ firstName: 'Meera Kumari' });
    patchReq.flush({
      success: true,
      message: 'Customer profile updated successfully',
      data: {
        user: makeCustomer({ firstName: 'Meera Kumari' }),
        emailVerificationDispatched: false,
      },
    });
    httpMock
      .match(`${baseUrl}/users/me/recently-viewed?limit=30`)
      .forEach((req) =>
        req.flush({ success: true, message: 'ok', data: { items: [], totalCount: 0 } }),
      );

    fixture.detectChanges();
    expect(compiled.textContent).toContain('Customer profile updated successfully');

    // Image client validation rejects unsupported SVG & accepts PNG selection
    const fileInput = compiled.querySelector('input[type="file"]') as HTMLInputElement;
    const badFile = new File(['<svg></svg>'], 'bad.svg', { type: 'image/svg+xml' });
    Object.defineProperty(fileInput, 'files', { value: [badFile], configurable: true });
    fileInput.dispatchEvent(new Event('change'));
    httpMock
      .match(`${baseUrl}/users/me/recently-viewed?limit=30`)
      .forEach((req) =>
        req.flush({ success: true, message: 'ok', data: { items: [], totalCount: 0 } }),
      );

    fixture.detectChanges();
    expect(compiled.textContent).toContain('Unsupported file type');

    const goodFile = new File([new Uint8Array([137, 80, 78, 71])], 'avatar.png', {
      type: 'image/png',
    });
    Object.defineProperty(fileInput, 'files', { value: [goodFile], configurable: true });
    fileInput.dispatchEvent(new Event('change'));
    httpMock
      .match(`${baseUrl}/users/me/recently-viewed?limit=30`)
      .forEach((req) =>
        req.flush({ success: true, message: 'ok', data: { items: [], totalCount: 0 } }),
      );

    fixture.detectChanges();
    expect(compiled.textContent).toContain('Upload Photo');
  });

  it('loads and saves AccountPreferencesPage, AccountNotificationsPage, and AccountSecurityPage', () => {
    // 1. Preferences
    const prefFixture = TestBed.createComponent(AccountPreferencesPage);
    prefFixture.detectChanges();

    httpMock.expectOne(`${baseUrl}/users/me/preferences`).flush({
      success: true,
      message: 'ok',
      data: {
        preferences: makeCustomer().preferences,
        supportedOptions: {
          languages: [
            { code: 'en', label: 'English' },
            { code: 'hi', label: 'Hindi' },
          ],
          currencies: [{ code: 'INR', label: 'Indian Rupee (INR)' }],
          themes: ['system', 'light', 'dark'],
        },
      },
    });
    prefFixture.detectChanges();

    const marketingSwitch = prefFixture.nativeElement.querySelector(
      '#pref-marketing-consent',
    ) as HTMLButtonElement;
    marketingSwitch.click();
    prefFixture.detectChanges();
    (prefFixture.nativeElement.querySelector('button[type="submit"]') as HTMLButtonElement).click();

    const savePrefReq = httpMock.expectOne(`${baseUrl}/users/me/preferences`);
    expect(savePrefReq.request.method).toBe('PATCH');
    expect((savePrefReq.request.body as { marketingEmails: boolean }).marketingEmails).toBe(true);
    savePrefReq.flush({
      success: true,
      message: 'ok',
      data: {
        preferences: { ...makeCustomer().preferences, marketingEmails: true },
        user: makeCustomer(),
      },
    });

    // 2. Notifications
    const notifFixture = TestBed.createComponent(AccountNotificationsPage);
    notifFixture.detectChanges();

    httpMock.expectOne(`${baseUrl}/users/me/notifications/preferences`).flush({
      success: true,
      message: 'ok',
      data: { notificationPreferences: makeCustomer().notificationPreferences },
    });
    notifFixture.detectChanges();

    (notifFixture.nativeElement.querySelector('#notif-promo-sms') as HTMLButtonElement).click();
    notifFixture.detectChanges();
    (
      notifFixture.nativeElement.querySelector('.acct-card > div > button') as HTMLButtonElement
    ).click();

    const saveNotifReq = httpMock.expectOne(`${baseUrl}/users/me/notifications/preferences`);
    expect(saveNotifReq.request.method).toBe('PATCH');
    expect((saveNotifReq.request.body as { promotionalSms: boolean }).promotionalSms).toBe(true);
    saveNotifReq.flush({
      success: true,
      message: 'ok',
      data: {
        notificationPreferences: makeCustomer().notificationPreferences,
        user: makeCustomer(),
      },
    });

    // 3. Security page
    const secFixture = TestBed.createComponent(AccountSecurityPage);
    secFixture.detectChanges();

    httpMock.expectOne(`${baseUrl}/users/me/security`).flush({
      success: true,
      message: 'ok',
      data: {
        emailVerified: true,
        mobileVerified: false,
        lastLoginAt: '2026-12-06T03:00:00.000Z',
        passwordChangedAt: null,
        sessions: [
          {
            id: 's1',
            tokenFamilyId: 'f1',
            deviceLabel: 'Google Chrome',
            userAgent: 'Mozilla/5.0',
            ipAddress: '127.0.0.1',
            createdAt: '2026-12-06T03:00:00.000Z',
            lastUsedAt: '2026-12-06T03:05:00.000Z',
            expiresAt: '2026-12-13T03:00:00.000Z',
            isCurrent: true,
          },
        ],
        recentActivity: [
          {
            id: 'a1',
            eventType: 'login_success',
            outcome: 'success',
            reason: '',
            ipAddress: '127.0.0.1',
            createdAt: '2026-12-06T03:00:00.000Z',
          },
        ],
      },
    });
    secFixture.detectChanges();
    expect(secFixture.nativeElement.textContent).toContain('Google Chrome');
    expect(secFixture.nativeElement.textContent).toContain('login_success');
  });
});
