import type { RequestHandler } from 'express';
import { requireAuth, requireEmailVerified } from '../../middlewares/auth.middleware';

export function requireAuthentication(): RequestHandler {
  return requireAuth;
}

export function requireVerifiedEmail(): RequestHandler {
  return requireEmailVerified;
}
