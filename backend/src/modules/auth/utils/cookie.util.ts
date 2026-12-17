import type { Request, Response } from 'express';
import { envConfig } from '../../../config/env.config';
import type { RequestContextMeta } from '../types/auth.types';

export const AUTH_COOKIE_NAMES = {
  ACCESS_TOKEN: 'aurelia_access_token',
  REFRESH_TOKEN: 'aurelia_refresh_token',
  CSRF_TOKEN: 'aurelia_csrf',
} as const;

export function setAccessTokenCookie(res: Response, accessToken: string): void {
  res.cookie(AUTH_COOKIE_NAMES.ACCESS_TOKEN, accessToken, {
    httpOnly: true,
    secure: envConfig.cookieSecure,
    sameSite: envConfig.cookieSameSite,
    ...(envConfig.cookieDomain ? { domain: envConfig.cookieDomain } : {}),
    path: '/',
    maxAge: envConfig.jwtAccessExpiryMs,
  });
}

export function setAuthCookies(
  res: Response,
  input: {
    readonly accessToken: string;
    readonly refreshToken: string;
    readonly refreshMaxAgeMs: number;
    readonly csrfToken: string;
  },
): void {
  setAccessTokenCookie(res, input.accessToken);

  res.cookie(AUTH_COOKIE_NAMES.REFRESH_TOKEN, input.refreshToken, {
    httpOnly: true,
    secure: envConfig.cookieSecure,
    sameSite: envConfig.cookieSameSite,
    ...(envConfig.cookieDomain ? { domain: envConfig.cookieDomain } : {}),
    path: `/api/${envConfig.apiVersion}/auth`,
    maxAge: input.refreshMaxAgeMs,
  });

  setCsrfCookie(res, input.csrfToken, input.refreshMaxAgeMs);
}

export function setCsrfCookie(
  res: Response,
  csrfToken: string,
  maxAgeMs = envConfig.jwtRefreshExpiryMs,
): void {
  res.cookie(AUTH_COOKIE_NAMES.CSRF_TOKEN, csrfToken, {
    httpOnly: false,
    secure: envConfig.cookieSecure,
    sameSite: envConfig.cookieSameSite,
    ...(envConfig.cookieDomain ? { domain: envConfig.cookieDomain } : {}),
    path: '/',
    maxAge: maxAgeMs,
  });
  res.setHeader('X-CSRF-Token', csrfToken);
}

export function clearAuthCookies(res: Response): void {
  res.clearCookie(AUTH_COOKIE_NAMES.ACCESS_TOKEN, {
    httpOnly: true,
    secure: envConfig.cookieSecure,
    sameSite: envConfig.cookieSameSite,
    ...(envConfig.cookieDomain ? { domain: envConfig.cookieDomain } : {}),
    path: '/',
  });

  res.clearCookie(AUTH_COOKIE_NAMES.REFRESH_TOKEN, {
    httpOnly: true,
    secure: envConfig.cookieSecure,
    sameSite: envConfig.cookieSameSite,
    ...(envConfig.cookieDomain ? { domain: envConfig.cookieDomain } : {}),
    path: `/api/${envConfig.apiVersion}/auth`,
  });
}

export function extractRequestMeta(req: Request): RequestContextMeta {
  const forwardedFor = req.headers['x-forwarded-for'];
  const rawIp =
    (typeof forwardedFor === 'string' ? forwardedFor.split(',')[0]?.trim() : undefined) ||
    req.ip ||
    req.socket.remoteAddress ||
    'Unknown';

  const userAgent = (req.headers['user-agent'] ?? 'Unknown').slice(0, 512);
  let deviceLabel = 'Web Browser';
  if (/mobile|android|iphone/i.test(userAgent)) {
    deviceLabel = 'Mobile Browser';
  } else if (/edg\//i.test(userAgent)) {
    deviceLabel = 'Microsoft Edge';
  } else if (/chrome\//i.test(userAgent)) {
    deviceLabel = 'Google Chrome';
  } else if (/firefox\//i.test(userAgent)) {
    deviceLabel = 'Mozilla Firefox';
  } else if (/safari\//i.test(userAgent)) {
    deviceLabel = 'Apple Safari';
  }

  return {
    ipAddress: rawIp,
    userAgent,
    deviceLabel,
  };
}
