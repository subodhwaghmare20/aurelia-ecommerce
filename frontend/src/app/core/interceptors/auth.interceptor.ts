import { HttpErrorResponse, type HttpInterceptorFn } from '@angular/common/http';
import { inject, REQUEST } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, switchMap, throwError } from 'rxjs';
import { API_CONFIG } from '../config/api.config';
import { AUTH_RETRY_ATTEMPTED, AuthService, SKIP_AUTH_REFRESH } from '../services/auth.service';
import { PlatformService } from '../services/platform.service';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const IDEMPOTENT_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function isAuthLifecycleUrl(url: string): boolean {
  return (
    url.includes('/auth/login') ||
    url.includes('/auth/register') ||
    url.includes('/auth/refresh') ||
    url.includes('/auth/logout') ||
    url.includes('/auth/forgot-password') ||
    url.includes('/auth/reset-password') ||
    url.includes('/auth/verify-email') ||
    url.includes('/auth/resend-verification') ||
    url.includes('/auth/csrf')
  );
}

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const apiConfig = inject(API_CONFIG);
  const authService = inject(AuthService);
  const platformService = inject(PlatformService);
  const router = inject(Router);
  const incomingRequest = inject(REQUEST, { optional: true });

  if (!req.url.startsWith(apiConfig.baseUrl)) {
    return next(req);
  }

  let headers = req.headers;
  if (platformService.isServer && req.withCredentials && !headers.has('cookie')) {
    const serverCookieHeader = incomingRequest?.headers.get('cookie');
    if (serverCookieHeader) {
      headers = headers.set('cookie', serverCookieHeader);
    }
  }
  if (MUTATING_METHODS.has(req.method.toUpperCase()) && !headers.has('X-CSRF-Token')) {
    const csrfToken = authService.getCsrfToken();
    if (csrfToken) {
      headers = headers.set('X-CSRF-Token', csrfToken);
    }
  }

  const credentialedReq = req.clone({
    withCredentials: true,
    headers,
  });

  return next(credentialedReq).pipe(
    catchError((error: unknown) => {
      if (!(error instanceof HttpErrorResponse) || error.status !== 401) {
        return throwError(() => error);
      }

      if (
        credentialedReq.context.get(SKIP_AUTH_REFRESH) ||
        credentialedReq.context.get(AUTH_RETRY_ATTEMPTED) ||
        isAuthLifecycleUrl(credentialedReq.url) ||
        !platformService.isBrowser
      ) {
        return throwError(() => error);
      }

      // Only refresh if caller had an active user/session or CSRF cookie
      if (!authService.isAuthenticated() && !authService.getCsrfToken()) {
        return throwError(() => error);
      }

      return authService
        .refreshAccessToken()
        .pipe(
          catchError((refreshErr) => {
            authService.clearClientAuthState();
            if (platformService.isBrowser && !isAuthLifecycleUrl(router.url)) {
              const currentUrl = router.url;
              if (
                currentUrl.startsWith('/account') ||
                currentUrl.startsWith('/settings') ||
                currentUrl.startsWith('/admin')
              ) {
                void router.navigate(['/login'], { queryParams: { returnUrl: currentUrl } });
              }
            }
            return throwError(() => refreshErr);
          }),
        )
        .pipe(
          switchMap(() => {
            // Security requirement: do not blindly retry non-idempotent mutations after 401 refresh
            if (!IDEMPOTENT_METHODS.has(credentialedReq.method.toUpperCase())) {
              return throwError(() => error);
            }

            const retryContext = credentialedReq.context.set(AUTH_RETRY_ATTEMPTED, true);
            return next(credentialedReq.clone({ context: retryContext }));
          }),
        );
    }),
  );
};
