import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
  UrlTree,
  type ActivatedRouteSnapshot,
  type RouterStateSnapshot,
} from '@angular/router';
import { firstValueFrom, Observable } from 'rxjs';
import { API_CONFIG } from '../../core/config/api.config';
import { authGuard, emailVerifiedGuard, guestGuard } from '../../core/guards/auth.guard';
import { authInterceptor } from '../../core/interceptors/auth.interceptor';
import type { PublicUser } from '../../core/models/auth.model';
import { AuthService } from '../../core/services/auth.service';
import { LoginPage } from './pages/login/login';
import { RegisterPage } from './pages/register/register';
import { ResetPasswordPage } from './pages/reset-password/reset-password';
import { VerifyEmailPage } from './pages/verify-email/verify-email';

function createMockUser(overrides: Partial<PublicUser> = {}): PublicUser {
  return {
    id: 'user1',
    firstName: 'Aarav',
    lastName: 'Sharma',
    email: 'aarav@example.com',
    mobileNumber: '+919876543210',
    profileImage: '',
    dateOfBirth: null,
    gender: null,
    role: 'customer',
    accountStatus: 'active',
    emailVerified: true,
    mobileVerified: false,
    preferences: {
      preferredLanguage: 'en',
      preferredCurrency: 'INR',
      marketingEmails: false,
      notifications: {
        orderUpdates: true,
        promotions: false,
        securityAlerts: true,
      },
    },
    lastLoginAt: null,
    passwordChangedAt: null,
    activatedAt: null,
    lastActivityAt: null,
    createdAt: '2026-12-06T00:00:00.000Z',
    updatedAt: '2026-12-06T00:00:00.000Z',
    ...overrides,
  };
}

describe('Module 06 Auth Frontend Suite', () => {
  let httpMock: HttpTestingController;
  let authService: AuthService;
  let router: Router;
  let baseUrl: string;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LoginPage, RegisterPage, ResetPasswordPage, VerifyEmailPage],
      providers: [
        provideRouter([
          { path: 'login', component: LoginPage },
          { path: 'register', component: RegisterPage },
          { path: 'reset-password', component: ResetPasswordPage },
          { path: 'verify-email', component: VerifyEmailPage },
        ]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              queryParamMap: convertToParamMap({ token: 'sample-verification-token-123456' }),
            },
          },
        },
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
    baseUrl = TestBed.inject(API_CONFIG).baseUrl;
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('validates LoginPage form, submits credentials without browser storage, and toggles password visibility', () => {
    const fixture = TestBed.createComponent(LoginPage);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;

    const submitBtn = compiled.querySelector('button[type="submit"]') as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(true);

    const idInput = compiled.querySelector('#login-identifier') as HTMLInputElement;
    const pwdInput = compiled.querySelector('#login-password') as HTMLInputElement;
    const toggleBtn = compiled.querySelector('.pwd-wrap__toggle') as HTMLButtonElement;

    expect(pwdInput.type).toBe('password');
    toggleBtn.click();
    fixture.detectChanges();
    expect(pwdInput.type).toBe('text');

    idInput.value = 'aarav@example.com';
    idInput.dispatchEvent(new Event('input'));
    pwdInput.value = 'Str0ng!Pass123';
    pwdInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(submitBtn.disabled).toBe(false);
    submitBtn.click();

    const req = httpMock.expectOne(`${baseUrl}/auth/login`);
    expect(req.request.withCredentials).toBe(true);
    req.flush({
      success: true,
      message: 'Signed in',
      data: {
        user: createMockUser(),
        requiresEmailVerification: false,
        csrfToken: 'csrf-token-val',
      },
    });

    expect(authService.isAuthenticated()).toBe(true);
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });

  it('shows password strength meter & mismatch validation on RegisterPage and displays confirmation screen', () => {
    const fixture = TestBed.createComponent(RegisterPage);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;

    const setVal = (selector: string, val: string) => {
      const el = compiled.querySelector(selector) as HTMLInputElement;
      el.value = val;
      el.dispatchEvent(new Event('input'));
      el.dispatchEvent(new Event('blur'));
    };

    setVal('#reg-first-name', 'Aarav');
    setVal('#reg-last-name', 'Sharma');
    setVal('#reg-email', 'aarav@example.com');
    setVal('#reg-mobile', '+919876543210');
    setVal('#reg-password', 'Str0ng!Pass2026');
    setVal('#reg-confirm-password', 'Different!2026');
    fixture.detectChanges();

    expect(compiled.querySelector('.pwd-strength__label')?.textContent).toContain('Strong');
    expect(compiled.textContent).toContain('Passwords do not match');

    setVal('#reg-confirm-password', 'Str0ng!Pass2026');
    const terms = compiled.querySelector('input[type="checkbox"]') as HTMLInputElement;
    terms.click();
    fixture.detectChanges();

    const submitBtn = compiled.querySelector('button[type="submit"]') as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(false);
    submitBtn.click();

    const regReq = httpMock.expectOne(`${baseUrl}/auth/register`);
    regReq.flush({
      success: true,
      message: 'Account created',
      data: {
        user: createMockUser({ emailVerified: false }),
        verificationEmailSent: true,
        csrfToken: 'csrf-1',
      },
    });
    fixture.detectChanges();
    expect(compiled.textContent).toContain('Account created!');
  });

  it('coordinates concurrent 401 responses into a single refresh call and retries idempotent GET only', async () => {
    const http = TestBed.inject(HttpClient);
    // Simulate signed-in user
    authService.login({ identifier: 'a@b.com', password: 'x', rememberMe: false }).subscribe();
    httpMock.expectOne(`${baseUrl}/auth/login`).flush({
      success: true,
      message: 'ok',
      data: { user: createMockUser(), requiresEmailVerification: false, csrfToken: 'c1' },
    });

    const results: unknown[] = [];
    const errors: unknown[] = [];

    http.get(`${baseUrl}/users/me`).subscribe({ next: (v) => results.push(v) });
    http.get(`${baseUrl}/users/me/sessions`).subscribe({ next: (v) => results.push(v) });
    http.post(`${baseUrl}/users/me/unsafe-test`, { a: 1 }).subscribe({
      error: (e: unknown) => errors.push(e),
    });

    // All three fail with 401
    httpMock
      .expectOne(`${baseUrl}/users/me`)
      .flush({ message: 'expired' }, { status: 401, statusText: 'Unauthorized' });
    httpMock
      .expectOne(`${baseUrl}/users/me/sessions`)
      .flush({ message: 'expired' }, { status: 401, statusText: 'Unauthorized' });
    httpMock
      .expectOne(`${baseUrl}/users/me/unsafe-test`)
      .flush({ message: 'expired' }, { status: 401, statusText: 'Unauthorized' });

    // Exactly ONE refresh call should fire!
    const refreshReq = httpMock.expectOne(`${baseUrl}/auth/refresh`);
    expect(refreshReq.request.headers.get('X-CSRF-Token')).toBe('c1');
    refreshReq.flush({
      success: true,
      message: 'refreshed',
      data: { user: createMockUser(), requiresEmailVerification: false, csrfToken: 'c2' },
    });

    // Only the two idempotent GETs retry; the unsafe POST does NOT auto-retry
    httpMock
      .expectOne(`${baseUrl}/users/me`)
      .flush({ success: true, data: { user: createMockUser() } });
    httpMock
      .expectOne(`${baseUrl}/users/me/sessions`)
      .flush({ success: true, data: { sessions: [] } });
    httpMock.expectNone(`${baseUrl}/users/me/unsafe-test`);

    expect(results.length).toBe(2);
    expect(errors.length).toBe(1);
    let loggedOut = false;
    authService.logout(false).subscribe(() => {
      loggedOut = true;
    });
    httpMock
      .expectOne(`${baseUrl}/auth/logout`)
      .flush({ success: true, data: { loggedOut: true } });
    expect(loggedOut).toBe(true);
    expect(authService.isAuthenticated()).toBe(false);
  });

  it('enforces authGuard, guestGuard, and emailVerifiedGuard decisions properly', async () => {
    // Initialize anonymous session
    const initPromise = firstValueFrom(authService.initializeSession());
    httpMock
      .expectOne(`${baseUrl}/users/me`)
      .flush({ message: 'unauth' }, { status: 401, statusText: 'Unauthorized' });
    await initPromise;

    const routeSnap = {} as ActivatedRouteSnapshot;
    const stateSnap = { url: '/account/security' } as RouterStateSnapshot;

    const anonAuthRes = await firstValueFrom(
      TestBed.runInInjectionContext(() => authGuard(routeSnap, stateSnap)) as Observable<
        boolean | UrlTree
      >,
    );
    expect(anonAuthRes instanceof UrlTree).toBe(true);
    expect(router.serializeUrl(anonAuthRes as UrlTree)).toBe(
      '/login?returnUrl=%2Faccount%2Fsecurity',
    );

    const anonGuestRes = await firstValueFrom(
      TestBed.runInInjectionContext(() => guestGuard(routeSnap, stateSnap)) as Observable<
        boolean | UrlTree
      >,
    );
    expect(anonGuestRes).toBe(true);

    // Log in as unverified user
    authService.login({ identifier: 'a@b.com', password: 'x', rememberMe: false }).subscribe();
    httpMock.expectOne(`${baseUrl}/auth/login`).flush({
      success: true,
      message: 'ok',
      data: {
        user: createMockUser({ emailVerified: false }),
        requiresEmailVerification: true,
        csrfToken: 'c3',
      },
    });

    const verifiedGuardRes = await firstValueFrom(
      TestBed.runInInjectionContext(() => emailVerifiedGuard(routeSnap, stateSnap)) as Observable<
        boolean | UrlTree
      >,
    );
    expect(verifiedGuardRes instanceof UrlTree).toBe(true);
    expect(router.serializeUrl(verifiedGuardRes as UrlTree)).toContain('/verify-email');

    const loggedInGuestRes = await firstValueFrom(
      TestBed.runInInjectionContext(() => guestGuard(routeSnap, stateSnap)) as Observable<
        boolean | UrlTree
      >,
    );
    expect(loggedInGuestRes instanceof UrlTree).toBe(true);
    expect(router.serializeUrl(loggedInGuestRes as UrlTree)).toBe('/');
  });
});
