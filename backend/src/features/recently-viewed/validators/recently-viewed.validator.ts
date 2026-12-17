import mongoose from 'mongoose';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';

export const MAX_RECENTLY_VIEWED_HISTORY = 30;
const MAX_MERGE_BATCH_SIZE = 50;

export interface MergeHistoryEntry {
  readonly productId: string;
  readonly viewedAt: Date;
}

export function parseTrackRecentlyViewedBody(body: unknown): { readonly productId: string } {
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

export function parseRecentlyViewedQuery(query: Record<string, unknown>): {
  readonly limit: number;
  readonly excludeProductId: string | null;
} {
  const rawLimit = query['limit'];
  const rawExclude = query['excludeProductId'];

  const parsedLimit = typeof rawLimit === 'string' ? Number.parseInt(rawLimit, 10) : 20;
  const limit =
    Number.isFinite(parsedLimit) && parsedLimit >= 1
      ? Math.min(MAX_RECENTLY_VIEWED_HISTORY, parsedLimit)
      : 20;

  let excludeProductId: string | null = null;
  if (typeof rawExclude === 'string' && rawExclude.trim().length > 0) {
    if (!mongoose.isValidObjectId(rawExclude.trim())) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid excludeProductId format');
    }
    excludeProductId = rawExclude.trim();
  }

  return { limit, excludeProductId };
}

export function parseMergeRecentlyViewedBody(body: unknown): readonly MergeHistoryEntry[] {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Request body must be a JSON object');
  }

  const obj = body as Record<string, unknown>;
  const rawItems = Array.isArray(obj['items']) ? obj['items'] : null;

  if (!rawItems) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'items array is required for history merge');
  }

  if (rawItems.length > MAX_MERGE_BATCH_SIZE) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `Cannot merge more than ${MAX_MERGE_BATCH_SIZE} history items at once`,
    );
  }

  const deduped = new Map<string, Date>();
  const nowMs = Date.now();

  for (const rawEntry of rawItems) {
    if (!rawEntry || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Each merge entry must be an object');
    }
    const entryObj = rawEntry as Record<string, unknown>;
    const rawProductId = entryObj['productId'];

    if (typeof rawProductId !== 'string' || !mongoose.isValidObjectId(rawProductId.trim())) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'All productId values must be valid ObjectIds');
    }
    const pid = rawProductId.trim();

    let viewedAt = new Date(nowMs);
    if (typeof entryObj['viewedAt'] === 'string' && entryObj['viewedAt'].trim().length > 0) {
      const parsed = new Date(entryObj['viewedAt']);
      if (Number.isNaN(parsed.getTime()) || parsed.getTime() > nowMs + 60_000) {
        throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid viewedAt timestamp in merge payload');
      }
      viewedAt = parsed;
    }

    const existing = deduped.get(pid);
    if (!existing || viewedAt.getTime() > existing.getTime()) {
      deduped.set(pid, viewedAt);
    }
  }

  return Array.from(deduped.entries()).map(([productId, viewedAt]) => ({ productId, viewedAt }));
}
