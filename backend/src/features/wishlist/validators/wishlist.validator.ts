import mongoose from 'mongoose';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';

export function parseAddWishlistBody(body: unknown): { readonly productId: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Request body must be a JSON object');
  }

  const rawProductId = (body as Record<string, unknown>)['productId'];
  if (typeof rawProductId !== 'string' || !mongoose.isValidObjectId(rawProductId.trim())) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'A valid productId is required', [
      { field: 'productId', message: 'Invalid MongoDB ObjectId format' },
    ]);
  }

  return { productId: rawProductId.trim() };
}

export function parseWishlistPaginationQuery(query: Record<string, unknown>): {
  readonly page: number;
  readonly limit: number;
} {
  const rawPage = query['page'];
  const rawLimit = query['limit'];
  const parsedPage = typeof rawPage === 'string' ? Number.parseInt(rawPage, 10) : 1;
  const parsedLimit = typeof rawLimit === 'string' ? Number.parseInt(rawLimit, 10) : 12;

  return {
    page: Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1,
    limit: Number.isFinite(parsedLimit) && parsedLimit >= 1 ? Math.min(50, parsedLimit) : 12,
  };
}
