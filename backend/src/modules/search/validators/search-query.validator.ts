import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import { parsePaginationParams } from '../../../utils/pagination.util';
import type { ProductAvailability, ProductSortOption } from '../../products/types/product.types';
import type { SearchAnalyticsInput, SearchQueryInput } from '../types/search.types';

const VALID_SORT_OPTIONS: readonly ProductSortOption[] = [
  'relevance',
  'price_asc',
  'price_desc',
  'newest',
  'oldest',
  'rating',
  'popularity',
  'discount',
  'best_selling',
];

const VALID_AVAILABILITY: readonly ProductAvailability[] = [
  'in_stock',
  'limited_stock',
  'out_of_stock',
];

function asTrimmedString(value: unknown): string {
  if (typeof value === 'string') {
    return value.replace(/\s+/g, ' ').trim();
  }
  return '';
}

function parseCommaList(value: unknown): readonly string[] {
  const raw = asTrimmedString(value);
  if (!raw) {
    return [];
  }
  return Array.from(
    new Set(
      raw
        .split(',')
        .map((item) => item.trim().toLowerCase())
        .filter((item) => item.length > 0),
    ),
  );
}

function parseOptionalNonNegativeNumber(raw: unknown, field: string): number | undefined {
  const str = asTrimmedString(raw);
  if (!str) {
    return undefined;
  }
  const num = Number(str);
  if (!Number.isFinite(num) || num < 0) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `Query parameter "${field}" must be a non-negative number.`,
      [{ field, message: 'Must be a number >= 0' }],
    );
  }
  return num;
}

function parseOptionalIntRange(
  raw: unknown,
  field: string,
  min: number,
  max: number,
): number | undefined {
  const str = asTrimmedString(raw);
  if (!str) {
    return undefined;
  }
  const num = Number(str);
  if (!Number.isFinite(num) || num < min || num > max) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `Query parameter "${field}" must be between ${min} and ${max}.`,
      [{ field, message: `Must be between ${min} and ${max}` }],
    );
  }
  return num;
}

function extractAttributes(rawQuery: Record<string, unknown>): Readonly<Record<string, string>> {
  const attributes: Record<string, string> = {};
  for (const [key, value] of Object.entries(rawQuery)) {
    if (key.startsWith('attr_')) {
      const attrKey = key.slice(5).trim().toLowerCase();
      const attrVal = asTrimmedString(value);
      if (attrKey && attrVal) {
        attributes[attrKey] = attrVal;
      }
    }
  }
  return attributes;
}

export function parseSearchQuery(rawQuery: Record<string, unknown>): SearchQueryInput {
  const rawQ = asTrimmedString(rawQuery['q'] ?? rawQuery['search']);
  if (rawQ.length > 120) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Search query cannot exceed 120 characters.', [
      { field: 'q', message: 'Maximum 120 characters allowed' },
    ]);
  }

  const pagination = parsePaginationParams(rawQuery['page'], rawQuery['limit']);

  const defaultSort: ProductSortOption = rawQ ? 'relevance' : 'popularity';
  const rawSort = asTrimmedString(rawQuery['sort']) || defaultSort;
  if (!VALID_SORT_OPTIONS.includes(rawSort as ProductSortOption)) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `Invalid sort option "${rawSort}". Allowed: ${VALID_SORT_OPTIONS.join(', ')}.`,
      [{ field: 'sort', message: 'Unsupported sort parameter' }],
    );
  }

  const minPrice = parseOptionalNonNegativeNumber(rawQuery['minPrice'], 'minPrice');
  const maxPrice = parseOptionalNonNegativeNumber(rawQuery['maxPrice'], 'maxPrice');
  if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      'Minimum price cannot be greater than maximum price.',
      [{ field: 'minPrice', message: 'minPrice must be <= maxPrice' }],
    );
  }

  const minRating = parseOptionalIntRange(rawQuery['rating'], 'rating', 1, 5);
  let minDiscount = parseOptionalIntRange(rawQuery['minDiscount'], 'minDiscount', 1, 99);
  if (minDiscount === undefined && asTrimmedString(rawQuery['discount']) === 'true') {
    minDiscount = 1;
  }

  const rawAvailability = asTrimmedString(rawQuery['availability']);
  if (rawAvailability && !VALID_AVAILABILITY.includes(rawAvailability as ProductAvailability)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, `Invalid availability "${rawAvailability}".`, [
      { field: 'availability', message: 'Invalid availability value' },
    ]);
  }

  const includeOutOfStock =
    asTrimmedString(rawQuery['includeOutOfStock']) === 'true' || rawAvailability === 'out_of_stock';

  const rawFeatured = asTrimmedString(rawQuery['featured']);
  const featured = rawFeatured === 'true' ? true : rawFeatured === 'false' ? false : undefined;

  return {
    q: rawQ,
    page: pagination.page,
    limit: pagination.limit,
    skip: pagination.skip,
    sort: rawSort as ProductSortOption,
    categories: parseCommaList(rawQuery['category']),
    brands: parseCommaList(rawQuery['brand']),
    minPrice,
    maxPrice,
    minRating,
    minDiscount,
    availability: rawAvailability ? (rawAvailability as ProductAvailability) : undefined,
    includeOutOfStock,
    featured,
    attributes: extractAttributes(rawQuery),
  };
}

export function parseSuggestionsQuery(rawQuery: Record<string, unknown>): string {
  const q = asTrimmedString(rawQuery['q']);
  if (q.length > 120) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Search query cannot exceed 120 characters.', [
      { field: 'q', message: 'Maximum 120 characters allowed' },
    ]);
  }
  return q;
}

export function parseSearchAnalyticsBody(body: unknown): SearchAnalyticsInput {
  if (typeof body !== 'object' || body === null) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid analytics payload.');
  }

  const payload = body as Record<string, unknown>;
  const eventType = payload['eventType'] === 'click' ? 'click' : 'search';
  const query = asTrimmedString(payload['query']).slice(0, 120);
  const resultCount =
    typeof payload['resultCount'] === 'number' && payload['resultCount'] >= 0
      ? Math.floor(payload['resultCount'])
      : 0;

  const filterKeys = Array.isArray(payload['filterKeys'])
    ? payload['filterKeys']
        .filter((k): k is string => typeof k === 'string')
        .map((k) => k.trim())
        .slice(0, 20)
    : [];

  const clickedProductSlug =
    typeof payload['clickedProductSlug'] === 'string'
      ? payload['clickedProductSlug'].trim().slice(0, 160)
      : undefined;

  return {
    eventType,
    query,
    resultCount,
    filterKeys,
    clickedProductSlug,
  };
}
