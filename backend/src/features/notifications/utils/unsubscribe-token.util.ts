import crypto from 'node:crypto';
import { envConfig } from '../../../config/env.config';

export interface UnsubscribeTokenPayload {
  readonly userId: string;
  readonly scope: 'marketing' | 'all_optional';
  readonly issuedAt: number;
  readonly expiresAt: number;
}

const TOKEN_TTL_MS = 90 * 24 * 60 * 60 * 1000;

function signRaw(dataB64: string): string {
  return crypto
    .createHmac('sha256', envConfig.notificationUnsubscribeSecret)
    .update(dataB64)
    .digest('base64url');
}

export function createSignedUnsubscribeToken(
  userId: string,
  scope: 'marketing' | 'all_optional' = 'marketing',
): string {
  const now = Date.now();
  const payload = {
    uid: userId,
    scope,
    iat: now,
    exp: now + TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = signRaw(encoded);
  return `${encoded}.${sig}`;
}

export function verifySignedUnsubscribeToken(rawToken: string): UnsubscribeTokenPayload | null {
  const trimmed = rawToken.trim();
  const parts = trimmed.split('.');
  if (parts.length !== 2) {
    return null;
  }
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) {
    return null;
  }

  const expectedSig = signRaw(encoded);
  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      uid?: string;
      scope?: string;
      iat?: number;
      exp?: number;
    };
    if (!decoded.uid || !decoded.exp || decoded.exp <= Date.now()) {
      return null;
    }
    const scope = decoded.scope === 'all_optional' ? 'all_optional' : 'marketing';
    return {
      userId: decoded.uid,
      scope,
      issuedAt: decoded.iat ?? 0,
      expiresAt: decoded.exp,
    };
  } catch {
    return null;
  }
}
