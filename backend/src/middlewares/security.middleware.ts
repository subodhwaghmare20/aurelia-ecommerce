import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import rateLimit, { type RateLimitRequestHandler } from 'express-rate-limit';
import { envConfig } from '../config/env.config';
import { HTTP_STATUS } from '../constants/http-status.constants';
import { securityDetectionService } from '../features/security/services/security-detection.service';
import { sessionRepository } from '../modules/auth/repositories/session.repository';
import { tokenService } from '../modules/auth/services/token.service';
import { AUTH_COOKIE_NAMES, extractRequestMeta } from '../modules/auth/utils/cookie.util';
import { ApiError } from '../utils/api-error.util';
import { sendErrorResponse } from '../utils/api-response.util';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

const FORBIDDEN_PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function hasUnsafeMongoKey(value: unknown, depth = 0): boolean {
  if (depth > 8 || value === null || typeof value !== 'object') {
    return false;
  }
  if (Array.isArray(value)) {
    return value.some((item) => hasUnsafeMongoKey(item, depth + 1));
  }
  for (const key of Object.getOwnPropertyNames(value)) {
    if (key.startsWith('$') || key.includes('.') || FORBIDDEN_PROTO_KEYS.has(key)) {
      return true;
    }
    const nested = (value as Record<string, unknown>)[key];
    if (hasUnsafeMongoKey(nested, depth + 1)) {
      return true;
    }
  }
  return false;
}

export function rejectNoSqlOperators(req: Request, _res: Response, next: NextFunction): void {
  if (hasUnsafeMongoKey(req.body) || hasUnsafeMongoKey(req.query)) {
    next(new ApiError(HTTP_STATUS.BAD_REQUEST, 'Request contains disallowed query operators'));
    return;
  }
  next();
}

export function requireJsonPayload(req: Request, _res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method)) {
    next();
    return;
  }
  const contentLength = req.headers['content-length'];
  if (!contentLength || contentLength === '0') {
    next();
    return;
  }
  const contentType = (req.headers['content-type'] ?? '').toLowerCase();
  if (contentType.includes('application/json')) {
    next();
    return;
  }
  // Allow multipart/form-data strictly for profile image, review media, admin catalog/promo media, and private support/return attachments
  if (
    contentType.includes('multipart/form-data') &&
    (req.originalUrl.endsWith('/profile-image') ||
      /\/reviews(\/[a-fA-F0-9]{24})?(\?.*)?$/.test(req.originalUrl) ||
      /\/admin\/products\/[a-fA-F0-9]{24}\/images(\/[a-zA-Z0-9_-]+)?(\?.*)?$/.test(
        req.originalUrl,
      ) ||
      /\/admin\/categories\/[a-fA-F0-9]{24}\/media(\?.*)?$/.test(req.originalUrl) ||
      /\/admin\/brands\/[a-fA-F0-9]{24}\/media(\?.*)?$/.test(req.originalUrl) ||
      /\/admin\/promotions\/[a-fA-F0-9]{24}\/banner(\?.*)?$/.test(req.originalUrl) ||
      /\/support\/tickets(\/[^/?]+\/messages)?(\?.*)?$/.test(req.originalUrl) ||
      /\/returns(\?.*)?$/.test(req.originalUrl) ||
      /\/admin\/returns\/[^/?]+\/inspection(\?.*)?$/.test(req.originalUrl))
  ) {
    next();
    return;
  }
  next(new ApiError(HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE, 'Content-Type must be application/json'));
}

export function verifyOriginHeader(req: Request, _res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method)) {
    next();
    return;
  }
  const originHeader = req.headers.origin;
  if (originHeader && !envConfig.frontendUrls.includes(originHeader)) {
    next(new ApiError(HTTP_STATUS.FORBIDDEN, 'Untrusted request origin'));
    return;
  }
  next();
}

export function verifyCsrf(req: Request, _res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method)) {
    next();
    return;
  }

  const cookies = req.cookies as Record<string, unknown> | undefined;
  const hasAuthCookie =
    typeof cookies?.[AUTH_COOKIE_NAMES.ACCESS_TOKEN] === 'string' ||
    typeof cookies?.[AUTH_COOKIE_NAMES.REFRESH_TOKEN] === 'string' ||
    typeof cookies?.[AUTH_COOKIE_NAMES.CSRF_TOKEN] === 'string';

  // Bearer-only API clients without cookies bypass cookie CSRF check; cookie-backed clients MUST pass double-submit
  if (!hasAuthCookie && typeof req.headers.authorization === 'string') {
    next();
    return;
  }

  const cookieCsrf = cookies?.[AUTH_COOKIE_NAMES.CSRF_TOKEN];
  const headerCsrf = req.headers['x-csrf-token'];

  if (
    typeof cookieCsrf !== 'string' ||
    typeof headerCsrf !== 'string' ||
    cookieCsrf.length === 0 ||
    !tokenService.isValidSignedCsrfToken(cookieCsrf)
  ) {
    const meta = extractRequestMeta(req);
    void sessionRepository.recordAuditEvent({
      eventType: 'csrf_rejected',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      outcome: 'blocked',
      reason: 'Missing or invalid CSRF cookie/header',
    });
    next(new ApiError(HTTP_STATUS.FORBIDDEN, 'CSRF token validation failed'));
    return;
  }

  const a = Buffer.from(cookieCsrf, 'utf8');
  const b = Buffer.from(headerCsrf, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    const meta = extractRequestMeta(req);
    void sessionRepository.recordAuditEvent({
      eventType: 'csrf_rejected',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      outcome: 'blocked',
      reason: 'CSRF cookie and header mismatch',
    });
    next(new ApiError(HTTP_STATUS.FORBIDDEN, 'CSRF token mismatch'));
    return;
  }

  next();
}

export interface AuthRateLimiters {
  readonly loginLimiter: RateLimitRequestHandler;
  readonly registerLimiter: RateLimitRequestHandler;
  readonly recoveryLimiter: RateLimitRequestHandler;
  readonly resendLimiter: RateLimitRequestHandler;
}

export function buildLimiter(
  windowMs: number,
  limit: number,
  message: string,
): RateLimitRequestHandler {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler(req, res) {
      const ipAddress = extractRequestMeta(req).ipAddress;
      void securityDetectionService.recordRateLimitHit({
        ipAddress,
        endpoint: req.originalUrl,
      });
      sendErrorResponse(res, message, HTTP_STATUS.TOO_MANY_REQUESTS, []);
    },
  });
}

export function createAuthRateLimiters(): AuthRateLimiters {
  return {
    loginLimiter: buildLimiter(
      15 * 60 * 1000,
      10,
      'Too many login attempts from this address. Please try again later.',
    ),
    registerLimiter: buildLimiter(
      60 * 60 * 1000,
      10,
      'Too many registration attempts. Please try again later.',
    ),
    recoveryLimiter: buildLimiter(
      15 * 60 * 1000,
      5,
      'Too many password recovery requests. Please wait before trying again.',
    ),
    resendLimiter: buildLimiter(
      15 * 60 * 1000,
      5,
      'Too many verification email requests. Please wait a few minutes.',
    ),
  };
}

export function createAdminProductRateLimiters() {
  return {
    productWriteLimiter: buildLimiter(
      15 * 60 * 1000,
      120,
      'Too many admin product catalog write requests. Please slow down.',
    ),
    productImageUploadLimiter: buildLimiter(
      15 * 60 * 1000,
      60,
      'Too many product image uploads from this session. Please wait before uploading again.',
    ),
  };
}

export function createCouponValidationRateLimiters() {
  return {
    couponValidationLimiter: buildLimiter(
      15 * 60 * 1000,
      30,
      'Too many coupon validation attempts. Please wait a few minutes before trying again.',
    ),
    adminPromotionWriteLimiter: buildLimiter(
      15 * 60 * 1000,
      120,
      'Too many promotion management requests. Please slow down.',
    ),
  };
}

export function createSupportAndReturnRateLimiters() {
  return {
    supportTicketWriteLimiter: buildLimiter(
      15 * 60 * 1000,
      40,
      'Too many support ticket submissions or replies. Please wait before trying again.',
    ),
    returnRequestWriteLimiter: buildLimiter(
      15 * 60 * 1000,
      30,
      'Too many return or cancellation requests. Please wait before trying again.',
    ),
    adminRefundWriteLimiter: buildLimiter(
      15 * 60 * 1000,
      60,
      'Too many refund processing requests. Please slow down.',
    ),
  };
}
