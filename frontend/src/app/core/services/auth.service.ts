import { DOCUMENT } from '@angular/common';
import { HttpClient, HttpContext, HttpContextToken, HttpHeaders } from '@angular/common/http';
import { computed, inject, Injectable, REQUEST, signal } from '@angular/core';
import { Router } from '@angular/router';
import {
  catchError,
  finalize,
  map,
  of,
  shareReplay,
  switchMap,
  tap,
  throwError,
  type Observable,
} from 'rxjs';
import { API_CONFIG } from '../config/api.config';
import type { ApiSuccessResponse } from '../models/api-response.model';
import type {
  AuthSessionData,
  ChangePasswordRequest,
  ForgotPasswordRequest,
  LoginRequest,
  PublicUser,
  RegisterRequest,
  RegisterResponseData,
  ResendVerificationRequest,
  ResetPasswordRequest,
  UserSession,
  VerifyEmailRequest,
} from '../models/auth.model';
import { PlatformService } from './platform.service';

export const SKIP_AUTH_REFRESH = new HttpContextToken<boolean>(() => false);
export const AUTH_RETRY_ATTEMPTED = new HttpContextToken<boolean>(() => false);

const CSRF_COOKIE_NAME = 'aurelia_csrf';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly apiConfig = inject(API_CONFIG);
  private readonly platformService = inject(PlatformService);
  private readonly document = inject(DOCUMENT);
  private readonly router = inject(Router);
  private readonly incomingRequest = inject(REQUEST, { optional: true });

  private readonly authBaseUrl = `${this.apiConfig.baseUrl}/auth`;
  private readonly usersBaseUrl = `${this.apiConfig.baseUrl}/users`;

  private readonly currentUserSignal = signal<PublicUser | null>(null);
  private readonly initializedSignal = signal<boolean>(false);
  private readonly loadingSignal = signal<boolean>(false);

  private csrfTokenMemory: string | null = null;
  private initInFlight$: Observable<PublicUser | null> | null = null;
  private refreshInFlight$: Observable<PublicUser> | null = null;

  public readonly user = this.currentUserSignal.asReadonly();
  public readonly isInitialized = this.initializedSignal.asReadonly();
  public readonly isLoading = this.loadingSignal.asReadonly();
  public readonly isAuthenticated = computed(() => this.currentUserSignal() !== null);
  public readonly isEmailVerified = computed(
    () => this.currentUserSignal()?.emailVerified ?? false,
  );

  public getCsrfToken(): string | null {
    if (this.csrfTokenMemory) {
      return this.csrfTokenMemory;
    }
    if (!this.platformService.isBrowser) {
      return null;
    }
    const cookieStr = this.document.cookie ?? '';
    const match = cookieStr
      .split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${CSRF_COOKIE_NAME}=`));
    if (!match) {
      return null;
    }
    const rawValue = match.slice(CSRF_COOKIE_NAME.length + 1);
    try {
      return decodeURIComponent(rawValue);
    } catch {
      return rawValue;
    }
  }

  public initializeSession(): Observable<PublicUser | null> {
    if (this.initializedSignal()) {
      return of(this.currentUserSignal());
    }
    if (this.initInFlight$) {
      return this.initInFlight$;
    }

    if (this.platformService.isServer) {
      const serverCookieHeader = this.incomingRequest?.headers.get('cookie') ?? '';
      if (!serverCookieHeader.includes('aurelia_access_token=')) {
        this.currentUserSignal.set(null);
        this.initializedSignal.set(true);
        return of(null);
      }

      const headers = new HttpHeaders({ cookie: serverCookieHeader });
      const context = new HttpContext().set(SKIP_AUTH_REFRESH, true);
      const request$ = this.http
        .get<ApiSuccessResponse<{ user: PublicUser }>>(`${this.usersBaseUrl}/me`, {
          headers,
          context,
        })
        .pipe(
          map((res) => res.data.user),
          tap((user) => {
            this.currentUserSignal.set(user);
          }),
          catchError(() => {
            this.currentUserSignal.set(null);
            return of(null);
          }),
          finalize(() => {
            this.initializedSignal.set(true);
            this.initInFlight$ = null;
          }),
          shareReplay(1),
        );

      this.initInFlight$ = request$;
      return request$;
    }

    const context = new HttpContext().set(SKIP_AUTH_REFRESH, true);
    const hasCsrfHint = this.getCsrfToken() !== null;

    const browserInit$ = this.http
      .get<ApiSuccessResponse<{ user: PublicUser }>>(`${this.usersBaseUrl}/me`, {
        withCredentials: true,
        context,
      })
      .pipe(
        map((res) => res.data.user),
        catchError(() => {
          if (!hasCsrfHint) {
            return of(null);
          }
          return this.refreshAccessToken().pipe(catchError(() => of(null)));
        }),
        tap((user) => {
          this.currentUserSignal.set(user);
        }),
        finalize(() => {
          this.initializedSignal.set(true);
          this.initInFlight$ = null;
        }),
        shareReplay(1),
      );

    this.initInFlight$ = browserInit$;
    return browserInit$;
  }

  public ensureCsrfToken(): Observable<string> {
    const existing = this.getCsrfToken();
    if (existing) {
      return of(existing);
    }
    return this.http
      .get<ApiSuccessResponse<{ csrfToken: string }>>(`${this.authBaseUrl}/csrf`, {
        withCredentials: true,
        context: new HttpContext().set(SKIP_AUTH_REFRESH, true),
      })
      .pipe(
        map((res) => res.data.csrfToken),
        tap((token) => {
          this.csrfTokenMemory = token;
        }),
      );
  }

  public register(payload: RegisterRequest): Observable<ApiSuccessResponse<RegisterResponseData>> {
    this.loadingSignal.set(true);
    return this.http
      .post<ApiSuccessResponse<RegisterResponseData>>(`${this.authBaseUrl}/register`, payload, {
        withCredentials: true,
        context: new HttpContext().set(SKIP_AUTH_REFRESH, true),
      })
      .pipe(
        tap((res) => {
          if (res.data.csrfToken) {
            this.csrfTokenMemory = res.data.csrfToken;
          }
        }),
        finalize(() => this.loadingSignal.set(false)),
      );
  }

  public login(payload: LoginRequest): Observable<ApiSuccessResponse<AuthSessionData>> {
    this.loadingSignal.set(true);
    return this.http
      .post<ApiSuccessResponse<AuthSessionData>>(`${this.authBaseUrl}/login`, payload, {
        withCredentials: true,
        context: new HttpContext().set(SKIP_AUTH_REFRESH, true),
      })
      .pipe(
        tap((res) => {
          this.currentUserSignal.set(res.data.user);
          this.initializedSignal.set(true);
          if (res.data.csrfToken) {
            this.csrfTokenMemory = res.data.csrfToken;
          }
        }),
        finalize(() => this.loadingSignal.set(false)),
      );
  }

  public refreshAccessToken(): Observable<PublicUser> {
    if (this.refreshInFlight$) {
      return this.refreshInFlight$;
    }

    const request$ = this.ensureCsrfToken().pipe(
      switchMap((csrfToken) => {
        const headers = csrfToken ? new HttpHeaders({ 'X-CSRF-Token': csrfToken }) : undefined;
        return this.http.post<ApiSuccessResponse<AuthSessionData>>(
          `${this.authBaseUrl}/refresh`,
          {},
          {
            withCredentials: true,
            headers,
            context: new HttpContext().set(SKIP_AUTH_REFRESH, true),
          },
        );
      }),
      map((res) => {
        this.currentUserSignal.set(res.data.user);
        this.initializedSignal.set(true);
        if (res.data.csrfToken) {
          this.csrfTokenMemory = res.data.csrfToken;
        }
        return res.data.user;
      }),
      catchError((err) => {
        this.clearClientAuthState();
        return throwError(() => err);
      }),
      finalize(() => {
        this.refreshInFlight$ = null;
      }),
      shareReplay(1),
    );

    this.refreshInFlight$ = request$;
    return request$;
  }

  public fetchCurrentUser(): Observable<PublicUser> {
    return this.http
      .get<ApiSuccessResponse<{ user: PublicUser }>>(`${this.usersBaseUrl}/me`, {
        withCredentials: true,
      })
      .pipe(
        map((res) => res.data.user),
        tap((user) => {
          this.currentUserSignal.set(user);
          this.initializedSignal.set(true);
        }),
      );
  }

  public logout(redirectToLogin = false): Observable<void> {
    return this.ensureCsrfToken().pipe(
      catchError(() => of('')),
      switchMap((csrfToken) => {
        const headers = csrfToken ? new HttpHeaders({ 'X-CSRF-Token': csrfToken }) : undefined;
        return this.http.post<ApiSuccessResponse<{ loggedOut: boolean }>>(
          `${this.authBaseUrl}/logout`,
          {},
          {
            withCredentials: true,
            headers,
            context: new HttpContext().set(SKIP_AUTH_REFRESH, true),
          },
        );
      }),
      catchError(() => of(null)),
      map(() => undefined),
      tap(() => {
        this.clearClientAuthState();
        if (redirectToLogin && this.platformService.isBrowser) {
          void this.router.navigate(['/login']);
        }
      }),
    );
  }

  public logoutAll(): Observable<void> {
    return this.ensureCsrfToken().pipe(
      switchMap((csrfToken) =>
        this.http.post<ApiSuccessResponse<{ loggedOutAll: boolean }>>(
          `${this.authBaseUrl}/logout-all`,
          {},
          {
            withCredentials: true,
            headers: new HttpHeaders({ 'X-CSRF-Token': csrfToken }),
            context: new HttpContext().set(SKIP_AUTH_REFRESH, true),
          },
        ),
      ),
      map(() => undefined),
      tap(() => {
        this.clearClientAuthState();
        if (this.platformService.isBrowser) {
          void this.router.navigate(['/login']);
        }
      }),
    );
  }

  public verifyEmail(
    payload: VerifyEmailRequest,
  ): Observable<ApiSuccessResponse<{ user: PublicUser }>> {
    return this.http
      .post<ApiSuccessResponse<{ user: PublicUser }>>(`${this.authBaseUrl}/verify-email`, payload, {
        withCredentials: true,
        context: new HttpContext().set(SKIP_AUTH_REFRESH, true),
      })
      .pipe(
        tap((res) => {
          if (this.currentUserSignal()?.id === res.data.user.id) {
            this.currentUserSignal.set(res.data.user);
          }
        }),
      );
  }

  public resendVerification(
    payload: ResendVerificationRequest,
  ): Observable<ApiSuccessResponse<{ accepted: boolean }>> {
    return this.http.post<ApiSuccessResponse<{ accepted: boolean }>>(
      `${this.authBaseUrl}/resend-verification`,
      payload,
      {
        withCredentials: true,
        context: new HttpContext().set(SKIP_AUTH_REFRESH, true),
      },
    );
  }

  public forgotPassword(
    payload: ForgotPasswordRequest,
  ): Observable<ApiSuccessResponse<{ requested: boolean }>> {
    return this.http.post<ApiSuccessResponse<{ requested: boolean }>>(
      `${this.authBaseUrl}/forgot-password`,
      payload,
      {
        withCredentials: true,
        context: new HttpContext().set(SKIP_AUTH_REFRESH, true),
      },
    );
  }

  public resetPassword(
    payload: ResetPasswordRequest,
  ): Observable<ApiSuccessResponse<{ reset: boolean }>> {
    return this.http
      .post<ApiSuccessResponse<{ reset: boolean }>>(`${this.authBaseUrl}/reset-password`, payload, {
        withCredentials: true,
        context: new HttpContext().set(SKIP_AUTH_REFRESH, true),
      })
      .pipe(tap(() => this.clearClientAuthState()));
  }

  public changePassword(
    payload: ChangePasswordRequest,
  ): Observable<ApiSuccessResponse<{ changed: boolean }>> {
    return this.http.post<ApiSuccessResponse<{ changed: boolean }>>(
      `${this.authBaseUrl}/change-password`,
      payload,
      { withCredentials: true },
    );
  }

  public listSessions(): Observable<readonly UserSession[]> {
    return this.http
      .get<ApiSuccessResponse<{ sessions: readonly UserSession[] }>>(
        `${this.usersBaseUrl}/me/sessions`,
        {
          withCredentials: true,
        },
      )
      .pipe(map((res) => res.data.sessions));
  }

  public revokeSession(sessionId: string): Observable<void> {
    return this.http
      .delete<ApiSuccessResponse<{ revoked: boolean }>>(
        `${this.usersBaseUrl}/me/sessions/${encodeURIComponent(sessionId)}`,
        { withCredentials: true },
      )
      .pipe(map(() => undefined));
  }

  public setAuthenticatedUser(user: PublicUser): void {
    this.currentUserSignal.set(user);
    this.initializedSignal.set(true);
  }

  public clearClientAuthState(): void {
    this.currentUserSignal.set(null);
    this.csrfTokenMemory = null;
    this.initializedSignal.set(true);
  }
}
