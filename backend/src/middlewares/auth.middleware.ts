import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import type { Permission } from '../authorization/constants/permissions';
import type { UserRole } from '../authorization/constants/roles';
import { permissionService } from '../authorization/services/permission.service';
import { getRequestCorrelationId } from '../authorization/utils/authorization.utils';
import { HTTP_STATUS } from '../constants/http-status.constants';
import { sessionRepository } from '../modules/auth/repositories/session.repository';
import { tokenService } from '../modules/auth/services/token.service';
import { AUTH_COOKIE_NAMES } from '../modules/auth/utils/cookie.util';
import { extractUserRoles, mapUserToPublicDto } from '../modules/users/models/user.model';
import { UserRepository } from '../modules/users/repositories/user.repository';
import type { PublicUserDto } from '../modules/users/types/user.types';
import { ApiError } from '../utils/api-error.util';

export interface AuthContext {
  readonly user: PublicUserDto;
  readonly sessionId: string;
  readonly role: UserRole;
  readonly roles: readonly UserRole[];
  readonly permissions: readonly Permission[];
  readonly emailVerified: boolean;
  readonly tokenId: string;
  readonly correlationId: string;
}

export interface AuthenticatedRequest extends Request {
  auth?: AuthContext;
}

const userRepository = new UserRepository();

function extractAccessToken(req: Request): string | null {
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const cookieToken = cookies?.[AUTH_COOKIE_NAMES.ACCESS_TOKEN];
  if (typeof cookieToken === 'string' && cookieToken.trim().length > 0) {
    return cookieToken.trim();
  }

  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer.length > 0) {
      return bearer;
    }
  }

  return null;
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const rawToken = extractAccessToken(req);
    if (!rawToken) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    }

    const payload = tokenService.verifyAccessToken(rawToken);
    if (!mongoose.isValidObjectId(payload.sub) || !mongoose.isValidObjectId(payload.sid)) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Invalid authentication session');
    }

    const [user, activeSession] = await Promise.all([
      userRepository.findById(payload.sub),
      sessionRepository.findActiveById(payload.sid),
    ]);

    if (!user || user.accountStatus !== 'active') {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Account is unavailable');
    }

    if (!activeSession || activeSession.customerId.toString() !== user._id.toString()) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication session has been revoked');
    }

    const currentAuthVersion = user.authorizationVersion ?? 1;
    if (payload.av !== currentAuthVersion) {
      throw new ApiError(
        HTTP_STATUS.UNAUTHORIZED,
        'Account privileges updated. Please sign in again.',
      );
    }

    if (user.passwordChangedAt) {
      const changedAtSec = Math.floor(user.passwordChangedAt.getTime() / 1000);
      if (payload.iat < changedAtSec - 1) {
        throw new ApiError(
          HTTP_STATUS.UNAUTHORIZED,
          'Credentials recently changed. Please sign in again.',
        );
      }
    }

    // Always resolve trusted roles & permissions from authoritative database state
    const roles = extractUserRoles(user);
    const primaryRole = permissionService.resolvePrimaryRole(roles);
    const permissions = permissionService.getPermissionsForRoles(roles);

    (req as AuthenticatedRequest).auth = {
      user: mapUserToPublicDto(user),
      sessionId: activeSession._id.toString(),
      role: primaryRole,
      roles,
      permissions,
      emailVerified: Boolean(user.emailVerified),
      tokenId: payload.jti,
      correlationId: getRequestCorrelationId(req),
    };

    next();
  } catch (error) {
    next(error);
  }
}

export async function optionalAuth(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const rawToken = extractAccessToken(req);
  if (!rawToken) {
    next();
    return;
  }

  await requireAuth(req, _res, (err?: unknown) => {
    // Public endpoints should stay accessible if an expired/stale token was sent
    if (err) {
      (req as AuthenticatedRequest).auth = undefined;
    }
    next();
  });
}

export function requireCustomerRole(req: Request, _res: Response, next: NextFunction): void {
  const authReq = req as AuthenticatedRequest;
  if (!authReq.auth || authReq.auth.roles.length === 0) {
    next(new ApiError(HTTP_STATUS.FORBIDDEN, 'Customer authorization required'));
    return;
  }
  next();
}

export function requireEmailVerified(req: Request, _res: Response, next: NextFunction): void {
  const authReq = req as AuthenticatedRequest;
  if (!authReq.auth) {
    next(new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required'));
    return;
  }
  if (!authReq.auth.emailVerified) {
    next(
      new ApiError(
        HTTP_STATUS.FORBIDDEN,
        'Email verification is required before completing this action',
        [{ field: 'emailVerified', message: 'EMAIL_VERIFICATION_REQUIRED' }],
      ),
    );
    return;
  }
  next();
}
