import mongoose from 'mongoose';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';

const FORBIDDEN_PAYMENT_FIELDS = new Set([
  'amount',
  'amountMinor',
  'status',
  'verificationStatus',
  'user',
  'userId',
  'paidAt',
  'refund',
  'refundedAmountMinor',
  'cardNumber',
  'cvv',
  'upiPin',
]);

function assertSafeBody(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid request payload');
  }
  const obj = raw as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (FORBIDDEN_PAYMENT_FIELDS.has(key)) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `Client-supplied field "${key}" is not allowed in payment requests`,
      );
    }
  }
  return obj;
}

function readRequiredString(obj: Record<string, unknown>, key: string, maxLen = 160): string {
  const val = obj[key];
  if (typeof val !== 'string' || val.trim().length === 0) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, `Field "${key}" is required`);
  }
  const trimmed = val.trim();
  if (trimmed.length > maxLen) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, `Field "${key}" exceeds maximum length`);
  }
  return trimmed;
}

export function parsePaymentIdParam(raw: unknown): string {
  if (typeof raw !== 'string' || !mongoose.isValidObjectId(raw.trim())) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid payment identifier');
  }
  return raw.trim();
}

export function parseInitiatePaymentBody(raw: unknown): {
  readonly checkoutSessionId: string;
  readonly currency: string;
} {
  const body = assertSafeBody(raw);
  const checkoutSessionId = readRequiredString(body, 'checkoutSessionId', 64);
  if (!mongoose.isValidObjectId(checkoutSessionId)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid checkoutSessionId');
  }

  const rawCurrency =
    body['currency'] === undefined ? 'INR' : readRequiredString(body, 'currency', 8).toUpperCase();
  if (rawCurrency !== 'INR') {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `Unsupported currency "${rawCurrency}". Currently supported currency is INR.`,
      [{ field: 'currency', message: 'UNSUPPORTED_CURRENCY' }],
    );
  }

  return { checkoutSessionId, currency: rawCurrency };
}

export function parseVerifyPaymentBody(raw: unknown): {
  readonly paymentId: string;
  readonly providerOrderId: string;
  readonly providerPaymentId: string;
  readonly signature: string;
} {
  const body = assertSafeBody(raw);
  const paymentId = readRequiredString(body, 'paymentId', 64);
  if (!mongoose.isValidObjectId(paymentId)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid paymentId');
  }

  const providerOrderId = readRequiredString(body, 'providerOrderId', 120);
  const providerPaymentId = readRequiredString(body, 'providerPaymentId', 120);
  const signature = readRequiredString(body, 'signature', 256);

  return {
    paymentId,
    providerOrderId,
    providerPaymentId,
    signature,
  };
}

export function parseFailureNoticeBody(raw: unknown): {
  readonly reason: string | null;
  readonly code: string | null;
} {
  if (raw === undefined || raw === null) {
    return { reason: null, code: null };
  }
  const body = assertSafeBody(raw);
  const reason =
    typeof body['reason'] === 'string' && body['reason'].trim().length > 0
      ? body['reason'].trim().slice(0, 240)
      : null;
  const code =
    typeof body['code'] === 'string' && body['code'].trim().length > 0
      ? body['code'].trim().slice(0, 64)
      : null;
  return { reason, code };
}
