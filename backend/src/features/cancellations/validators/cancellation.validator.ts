import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import {
  CANCELLATION_REQUEST_STATUSES,
  type CancellationRequestStatus,
} from '../types/cancellation.types';

export function validateCreateCancellationRequestPayload(body: Record<string, unknown>): {
  readonly reason: string;
  readonly items: ReadonlyArray<{ readonly orderItemId: string; readonly quantity: number }> | null;
} {
  const reason = typeof body['reason'] === 'string' ? body['reason'].trim() : '';
  if (reason.length < 3 || reason.length > 1000) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      'Cancellation reason must be between 3 and 1000 characters',
    );
  }

  if (body['items'] === undefined || body['items'] === null) {
    return { reason, items: null };
  }

  if (!Array.isArray(body['items']) || body['items'].length === 0) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      'When specifying partial cancellation items, at least one item must be provided',
    );
  }

  const items = body['items'].map((entry, idx) => {
    if (!entry || typeof entry !== 'object') {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, `items[${idx}] is invalid`);
    }
    const obj = entry as Record<string, unknown>;
    const orderItemId = typeof obj['orderItemId'] === 'string' ? obj['orderItemId'].trim() : '';
    const qty = Number(obj['quantity']);
    if (!orderItemId || !Number.isInteger(qty) || qty < 1 || qty > 100) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `items[${idx}] must have a valid orderItemId and quantity >= 1`,
      );
    }
    return { orderItemId, quantity: qty };
  });

  return { reason, items };
}

export function validateCancellationDecisionPayload(
  body: Record<string, unknown>,
  requireReason: boolean,
): { readonly reason: string } {
  const reason =
    typeof body['reason'] === 'string'
      ? body['reason'].trim()
      : typeof body['decisionReason'] === 'string'
        ? body['decisionReason'].trim()
        : '';
  if (requireReason && reason.length < 3) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Decision reason must be at least 3 characters');
  }
  return { reason: reason.slice(0, 1000) };
}

export function validateCancellationListQuery(query: Record<string, unknown>) {
  const pageRaw = typeof query['page'] === 'string' ? Number.parseInt(query['page'], 10) : 1;
  const limitRaw = typeof query['limit'] === 'string' ? Number.parseInt(query['limit'], 10) : 15;
  const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? pageRaw : 1;
  const limit = Number.isFinite(limitRaw) && limitRaw >= 1 && limitRaw <= 50 ? limitRaw : 15;
  const status =
    typeof query['status'] === 'string' &&
    CANCELLATION_REQUEST_STATUSES.includes(query['status'].trim() as CancellationRequestStatus)
      ? (query['status'].trim() as CancellationRequestStatus)
      : undefined;
  const search =
    typeof query['search'] === 'string' ? query['search'].trim().slice(0, 80) : undefined;
  return { page, limit, status, search: search || undefined };
}
