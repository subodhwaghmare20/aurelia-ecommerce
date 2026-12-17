import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import { REFUND_STATUSES, type RefundStatus } from '../types/refund.types';

export function validateInitiateRefundPayload(body: Record<string, unknown>): {
  readonly orderId: string;
  readonly returnRequestId: string | null;
  readonly cancellationRequestId: string | null;
  readonly amountPaise: number | null;
  readonly reason: string;
  readonly idempotencyKey: string | null;
} {
  const orderId = typeof body['orderId'] === 'string' ? body['orderId'].trim() : '';
  if (!orderId) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'orderId is required');
  }
  const returnRequestId =
    typeof body['returnRequestId'] === 'string' && body['returnRequestId'].trim()
      ? body['returnRequestId'].trim()
      : null;
  const cancellationRequestId =
    typeof body['cancellationRequestId'] === 'string' && body['cancellationRequestId'].trim()
      ? body['cancellationRequestId'].trim()
      : null;

  let amountPaise: number | null = null;
  if (
    body['amountPaise'] !== undefined &&
    body['amountPaise'] !== null &&
    body['amountPaise'] !== ''
  ) {
    const num = Number(body['amountPaise']);
    if (!Number.isInteger(num) || num <= 0) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'amountPaise must be a positive integer');
    }
    amountPaise = num;
  } else if (body['amount'] !== undefined && body['amount'] !== null && body['amount'] !== '') {
    const numRupees = Number(body['amount']);
    if (!Number.isFinite(numRupees) || numRupees <= 0) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'amount must be greater than zero');
    }
    amountPaise = Math.round(numRupees * 100);
  }

  const reason = typeof body['reason'] === 'string' ? body['reason'].trim() : '';
  if (reason.length < 3 || reason.length > 500) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      'Refund reason must be between 3 and 500 characters',
    );
  }

  const idempotencyKey =
    typeof body['idempotencyKey'] === 'string' && body['idempotencyKey'].trim()
      ? body['idempotencyKey'].trim().slice(0, 120)
      : null;

  return {
    orderId,
    returnRequestId,
    cancellationRequestId,
    amountPaise,
    reason,
    idempotencyKey,
  };
}

export function validateRefundListQuery(query: Record<string, unknown>) {
  const pageRaw = typeof query['page'] === 'string' ? Number.parseInt(query['page'], 10) : 1;
  const limitRaw = typeof query['limit'] === 'string' ? Number.parseInt(query['limit'], 10) : 15;
  const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? pageRaw : 1;
  const limit = Number.isFinite(limitRaw) && limitRaw >= 1 && limitRaw <= 50 ? limitRaw : 15;
  const status =
    typeof query['status'] === 'string' &&
    REFUND_STATUSES.includes(query['status'].trim() as RefundStatus)
      ? (query['status'].trim() as RefundStatus)
      : undefined;
  const search =
    typeof query['search'] === 'string' ? query['search'].trim().slice(0, 80) : undefined;
  return { page, limit, status, search: search || undefined };
}
