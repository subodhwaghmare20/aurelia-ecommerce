import crypto from 'node:crypto';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { isValidUserRole, type UserRole } from '../../../authorization/constants/roles';
import { envConfig } from '../../../config/env.config';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import type { AccessTokenPayload } from '../types/auth.types';

export interface IssueAccessTokenInput {
  readonly userId: string;
  readonly sessionId: string;
  readonly role: UserRole;
  readonly roles: readonly UserRole[];
  readonly authorizationVersion: number;
  readonly emailVerified: boolean;
}

export class TokenService {
  public signAccessToken(input: IssueAccessTokenInput): string {
    const options: SignOptions = {
      algorithm: 'HS256',
      expiresIn: envConfig.jwtAccessExpiry as SignOptions['expiresIn'],
      issuer: envConfig.jwtIssuer,
      audience: envConfig.jwtAudience,
      subject: input.userId,
      jwtid: crypto.randomUUID(),
    };

    return jwt.sign(
      {
        sid: input.sessionId,
        role: input.role,
        roles: input.roles,
        av: input.authorizationVersion,
        ev: input.emailVerified,
      },
      envConfig.jwtAccessSecret,
      options,
    );
  }

  public verifyAccessToken(token: string): AccessTokenPayload {
    try {
      const decoded = jwt.verify(token, envConfig.jwtAccessSecret, {
        algorithms: ['HS256'],
        issuer: envConfig.jwtIssuer,
        audience: envConfig.jwtAudience,
      });

      if (!decoded || typeof decoded === 'string') {
        throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Invalid access token payload');
      }

      const payload = decoded as Partial<AccessTokenPayload>;
      const validRoles =
        Array.isArray(payload.roles) &&
        payload.roles.length > 0 &&
        payload.roles.every((r) => isValidUserRole(r));

      if (
        !payload.sub ||
        !payload.jti ||
        !payload.sid ||
        !isValidUserRole(payload.role) ||
        !validRoles ||
        typeof payload.av !== 'number'
      ) {
        throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Invalid access token claims');
      }

      return payload as AccessTokenPayload;
    } catch (error) {
      if (error instanceof ApiError) {
        throw error;
      }
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Invalid or expired access token');
    }
  }

  public generateOpaqueToken(): string {
    return crypto.randomBytes(32).toString('base64url');
  }

  public hashOpaqueToken(rawToken: string): string {
    return crypto.createHmac('sha256', envConfig.jwtRefreshSecret).update(rawToken).digest('hex');
  }

  public generateFamilyId(): string {
    return crypto.randomUUID();
  }

  public generateCsrfToken(): string {
    const nonce = crypto.randomBytes(24).toString('hex');
    const sig = crypto
      .createHmac('sha256', envConfig.jwtRefreshSecret)
      .update(nonce)
      .digest('hex')
      .slice(0, 32);
    return `${nonce}.${sig}`;
  }

  public isValidSignedCsrfToken(token: string): boolean {
    const parts = token.split('.');
    if (parts.length !== 2) {
      return false;
    }
    const [nonce, sig] = parts;
    if (!nonce || !sig || nonce.length !== 48 || sig.length !== 32) {
      return false;
    }
    const expectedSig = crypto
      .createHmac('sha256', envConfig.jwtRefreshSecret)
      .update(nonce)
      .digest('hex')
      .slice(0, 32);

    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
}

export const tokenService = new TokenService();
