import crypto from 'node:crypto';
import { envConfig } from '../../../config/env.config';

const SEPARATOR = '.';

function signId(rawId: string): string {
  return crypto
    .createHmac('sha256', envConfig.jwtRefreshSecret)
    .update(`guest_cart:${rawId}`)
    .digest('base64url');
}

export function issueSignedGuestCartToken(): string {
  const randomId = crypto.randomBytes(24).toString('base64url');
  const sig = signId(randomId);
  return `${randomId}${SEPARATOR}${sig}`;
}

export function verifySignedGuestCartToken(rawToken: string | undefined): string | null {
  if (typeof rawToken !== 'string' || rawToken.length < 20 || rawToken.length > 256) {
    return null;
  }
  const idx = rawToken.indexOf(SEPARATOR);
  if (idx <= 0 || idx === rawToken.length - 1) {
    return null;
  }

  const rawId = rawToken.slice(0, idx);
  const providedSig = rawToken.slice(idx + 1);
  const expectedSig = signId(rawId);

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  return rawToken;
}

export function hashGuestCartToken(verifiedToken: string): string {
  return crypto
    .createHmac('sha256', envConfig.jwtRefreshSecret)
    .update(`guest_cart_hash:${verifiedToken}`)
    .digest('hex');
}
