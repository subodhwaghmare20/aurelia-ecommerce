import { envConfig } from '../../../config/env.config';

const SENSITIVE_KEY_PATTERN =
  /(password|passcode|hash|secret|token|cookie|authorization|cvv|cvc|pin|cardnumber|pan|signature|apikey|webhook|credential|privatekey)/i;
const FORBIDDEN_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_DEPTH = 6;
const MAX_ARRAY_ITEMS = 40;
const MAX_STRING_LEN = 400;

export function maskEmailAddress(email: string): string {
  const normalized = email.trim().toLowerCase();
  const [local = '', domain = ''] = normalized.split('@');
  if (!domain) {
    return '***';
  }
  const prefix = local.slice(0, Math.min(2, local.length));
  return `${prefix}***@${domain}`;
}

export function maskPhoneNumber(phone: string): string {
  const digits = phone.replace(/[^\d+]/g, '');
  if (digits.length <= 4) {
    return '****';
  }
  return `***${digits.slice(-4)}`;
}

export function redactSensitiveData(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) {
    return value;
  }

  if (typeof value === 'boolean' || typeof value === 'number') {
    return value;
  }

  if (typeof value === 'string') {
    if (value.startsWith('Bearer ') || value.startsWith('Basic ')) {
      return '[REDACTED]';
    }
    return value.length > MAX_STRING_LEN ? `${value.slice(0, MAX_STRING_LEN)}...` : value;
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (depth >= MAX_DEPTH) {
    return '[TRUNCATED]';
  }

  if (Array.isArray(value)) {
    return value.slice(0, MAX_ARRAY_ITEMS).map((item) => redactSensitiveData(item, depth + 1));
  }

  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      if (FORBIDDEN_OBJECT_KEYS.has(key)) {
        continue;
      }
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        out[key] = '[REDACTED]';
        continue;
      }
      if (key.toLowerCase() === 'email' && typeof nested === 'string') {
        out[key] = maskEmailAddress(nested);
        continue;
      }
      if (
        (key.toLowerCase() === 'mobilenumber' ||
          key.toLowerCase() === 'mobile' ||
          key.toLowerCase() === 'phone') &&
        typeof nested === 'string'
      ) {
        out[key] = maskPhoneNumber(nested);
        continue;
      }
      out[key] = redactSensitiveData(nested, depth + 1);
    }
    return out;
  }

  return '[UNSUPPORTED]';
}

export function stripPrototypePollutionKeys<T>(input: T, depth = 0): T {
  if (depth > 8 || input === null || typeof input !== 'object') {
    return input;
  }
  if (Array.isArray(input)) {
    const mapped: unknown[] = (input as unknown[]).map((entry) =>
      stripPrototypePollutionKeys(entry, depth + 1),
    );
    return mapped as unknown as T;
  }
  const clean: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(input as Record<string, unknown>)) {
    if (FORBIDDEN_OBJECT_KEYS.has(key)) {
      continue;
    }
    clean[key] = stripPrototypePollutionKeys(val, depth + 1);
  }
  return clean as T;
}

export function sanitizeRedirectUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return null;
  }
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 500) {
    return null;
  }

  // Reject protocol-relative //evil.com and control chars
  if (trimmed.startsWith('//') || /[\r\n\0]/.test(trimmed)) {
    return null;
  }

  if (trimmed.startsWith('/')) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    const origin = `${parsed.protocol}//${parsed.host}`;
    if (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      envConfig.frontendUrls.includes(origin)
    ) {
      return parsed.toString();
    }
  } catch {
    return null;
  }

  return null;
}
