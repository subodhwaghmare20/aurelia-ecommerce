import type { NextFunction, Request, Response } from 'express';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { requireAuth, type AuthenticatedRequest } from '../../../middlewares/auth.middleware';
import { verifyCsrf } from '../../../middlewares/security.middleware';
import { tokenService } from '../../../modules/auth/services/token.service';
import { AUTH_COOKIE_NAMES, setCsrfCookie } from '../../../modules/auth/utils/cookie.util';
import { ApiError } from '../../../utils/api-error.util';
import { CART_RULES } from '../config/cart-rules.config';
import type { CartActorContext } from '../services/cart.service';
import { verifySignedGuestCartToken } from '../utils/guest-cart-token.util';

export interface CartRequest extends AuthenticatedRequest {
  cartActor?: CartActorContext;
}

function hasAccessCredential(req: Request): boolean {
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const cookieToken = cookies?.[AUTH_COOKIE_NAMES.ACCESS_TOKEN];
  if (typeof cookieToken === 'string' && cookieToken.trim().length > 0) {
    return true;
  }
  const authHeader = req.headers.authorization;
  return typeof authHeader === 'string' && authHeader.startsWith('Bearer ');
}

export async function resolveOptionalCartActor(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const rawGuestCookie = cookies?.[CART_RULES.GUEST_CART_COOKIE_NAME];
  const verifiedGuestToken = verifySignedGuestCartToken(
    typeof rawGuestCookie === 'string' ? rawGuestCookie : undefined,
  );

  if (hasAccessCredential(req)) {
    await requireAuth(req, res, (err?: unknown) => {
      if (err) {
        next(err);
        return;
      }

      const authReq = req as CartRequest;
      if (!authReq.auth?.permissions.includes('cart:manage:own')) {
        next(
          new ApiError(
            HTTP_STATUS.FORBIDDEN,
            'Your account role does not permit shopping cart management',
          ),
        );
        return;
      }

      authReq.cartActor = {
        userId: authReq.auth.user.id,
        verifiedGuestToken,
      };
      next();
    });
    return;
  }

  (req as CartRequest).cartActor = {
    userId: null,
    verifiedGuestToken,
  };
  next();
}

export function ensureCartCsrfCookie(req: Request, res: Response, next: NextFunction): void {
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const existingCsrf = cookies?.[AUTH_COOKIE_NAMES.CSRF_TOKEN];
  if (typeof existingCsrf !== 'string' || !tokenService.isValidSignedCsrfToken(existingCsrf)) {
    setCsrfCookie(res, tokenService.generateCsrfToken(), CART_RULES.GUEST_CART_TTL_MS);
  }
  next();
}

export function verifyCartMutationCsrf(req: Request, res: Response, next: NextFunction): void {
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const hasAuthOrCsrfCookie =
    typeof cookies?.[AUTH_COOKIE_NAMES.ACCESS_TOKEN] === 'string' ||
    typeof cookies?.[AUTH_COOKIE_NAMES.REFRESH_TOKEN] === 'string' ||
    typeof cookies?.[AUTH_COOKIE_NAMES.CSRF_TOKEN] === 'string';

  if (hasAuthOrCsrfCookie) {
    verifyCsrf(req, res, next);
    return;
  }

  // First-ever guest request without prior CSRF cookie: issue signed CSRF cookie for subsequent calls
  setCsrfCookie(res, tokenService.generateCsrfToken(), CART_RULES.GUEST_CART_TTL_MS);
  next();
}
