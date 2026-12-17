import mongoose from 'mongoose';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import { parsePaginationParams } from '../../../utils/pagination.util';
import type { OrderFulfillmentStatus } from '../types/order.types';

const VALID_STATUSES: ReadonlySet<OrderFulfillmentStatus> = new Set([
  'pending_confirmation',
  'confirmed',
  'processing',
  'packed',
  'shipped',
  'out_for_delivery',
  'delivered',
  'cancellation_requested',
  'cancelled',
  'return_requested',
  'returned',
]);

const FORBIDDEN_ORDER_FIELDS = new Set([
  'user',
  'userId',
  'customerId',
  'orderNumber',
  'status',
  'fulfillmentStatus',
  'paymentStatus',
  'paymentSnapshot',
  'pricing',
  'grandTotal',
  'grandTotalPaise',
  'subtotal',
  'subtotalPaise',
  'taxAmount',
  'taxAmountPaise',
  'shippingCharges',
  'shippingChargesPaise',
  'items',
]);

function assertSafeBody(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid request payload');
  }
  const obj = raw as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (FORBIDDEN_ORDER_FIELDS.has(key)) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `Client-supplied field "${key}" is not allowed in order requests`,
        [{ field: key, message: 'FORBIDDEN_CLIENT_FIELD' }],
      );
    }
  }
  return obj;
}

export function parsePlaceOrderBody(raw: unknown): {
  readonly checkoutSessionId: string;
  readonly paymentId?: string;
  readonly idempotencyKey?: string;
} {
  const body = assertSafeBody(raw);

  const rawSessionId = body['checkoutSessionId'];
  if (typeof rawSessionId !== 'string' || !mongoose.isValidObjectId(rawSessionId.trim())) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Valid checkoutSessionId is required', [
      { field: 'checkoutSessionId', message: 'INVALID_CHECKOUT_SESSION_ID' },
    ]);
  }

  let paymentId: string | undefined;
  if (body['paymentId'] !== undefined && body['paymentId'] !== null && body['paymentId'] !== '') {
    if (
      typeof body['paymentId'] !== 'string' ||
      !mongoose.isValidObjectId(body['paymentId'].trim())
    ) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Valid paymentId is required', [
        { field: 'paymentId', message: 'INVALID_PAYMENT_ID' },
      ]);
    }
    paymentId = body['paymentId'].trim();
  }

  let idempotencyKey: string | undefined;
  if (body['idempotencyKey'] !== undefined && body['idempotencyKey'] !== null) {
    if (
      typeof body['idempotencyKey'] !== 'string' ||
      body['idempotencyKey'].trim().length < 8 ||
      body['idempotencyKey'].trim().length > 128
    ) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        'idempotencyKey must be between 8 and 128 characters',
      );
    }
    idempotencyKey = body['idempotencyKey'].trim();
  }

  return {
    checkoutSessionId: rawSessionId.trim(),
    paymentId,
    idempotencyKey,
  };
}

export function parseCancelOrderBody(raw: unknown): { readonly reason: string } {
  const body = assertSafeBody(raw);
  const rawReason = body['reason'];
  if (typeof rawReason !== 'string' || rawReason.trim().length < 3) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      'Please provide a brief cancellation reason (minimum 3 characters)',
      [{ field: 'reason', message: 'CANCELLATION_REASON_REQUIRED' }],
    );
  }
  const trimmed = rawReason.trim();
  if (trimmed.length > 300) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Cancellation reason cannot exceed 300 characters');
  }
  return { reason: trimmed };
}

export function parseListOrdersQuery(query: Record<string, unknown>): {
  readonly page: number;
  readonly limit: number;
  readonly status?: OrderFulfillmentStatus;
  readonly search?: string;
  readonly dateFrom?: string;
  readonly dateTo?: string;
  readonly sort: 'newest' | 'oldest';
} {
  const { page, limit } = parsePaginationParams(
    typeof query['page'] === 'string' ? query['page'] : undefined,
    typeof query['limit'] === 'string' ? query['limit'] : undefined,
  );

  let status: OrderFulfillmentStatus | undefined;
  if (typeof query['status'] === 'string' && query['status'].trim().length > 0) {
    const clean = query['status'].trim() as OrderFulfillmentStatus;
    if (!VALID_STATUSES.has(clean)) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid order status filter');
    }
    status = clean;
  }

  const search =
    typeof query['search'] === 'string' && query['search'].trim().length > 0
      ? query['search'].trim().slice(0, 60)
      : undefined;

  const dateFrom =
    typeof query['dateFrom'] === 'string' && query['dateFrom'].trim().length > 0
      ? query['dateFrom'].trim()
      : undefined;

  const dateTo =
    typeof query['dateTo'] === 'string' && query['dateTo'].trim().length > 0
      ? query['dateTo'].trim()
      : undefined;

  const rawSort = typeof query['sort'] === 'string' ? query['sort'].trim().toLowerCase() : 'newest';
  const sort: 'newest' | 'oldest' = rawSort === 'oldest' ? 'oldest' : 'newest';

  return {
    page,
    limit: Math.min(50, limit),
    status,
    search,
    dateFrom,
    dateTo,
    sort,
  };
}
