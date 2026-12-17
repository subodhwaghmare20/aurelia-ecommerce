import mongoose from 'mongoose';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';

export const MAX_COMPARE_PRODUCTS = 4;

export function parseCompareProductsBody(body: unknown): {
  readonly productIds: readonly string[];
} {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Request body must be a JSON object');
  }

  const rawIds = (body as Record<string, unknown>)['productIds'];
  if (!Array.isArray(rawIds) || rawIds.length === 0) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'productIds must be a non-empty array', [
      { field: 'productIds', message: 'Provide at least 1 product ID to compare' },
    ]);
  }

  if (rawIds.length > MAX_COMPARE_PRODUCTS) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `Cannot compare more than ${MAX_COMPARE_PRODUCTS} products at once`,
      [{ field: 'productIds', message: `Maximum ${MAX_COMPARE_PRODUCTS} products allowed` }],
    );
  }

  const normalized: string[] = [];
  const seen = new Set<string>();

  for (const rawId of rawIds) {
    if (typeof rawId !== 'string' || !mongoose.isValidObjectId(rawId.trim())) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'All productIds must be valid ObjectIds', [
        { field: 'productIds', message: 'Invalid MongoDB ObjectId format' },
      ]);
    }
    const id = rawId.trim();
    if (seen.has(id)) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        'Duplicate product IDs are not allowed in comparison',
        [{ field: 'productIds', message: 'Remove duplicate product IDs' }],
      );
    }
    seen.add(id);
    normalized.push(id);
  }

  return { productIds: normalized };
}
