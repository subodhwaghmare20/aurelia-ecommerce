import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import { parsePaginationParams } from '../../../utils/pagination.util';
import type {
  ProductAvailability,
  ProductListQuery,
  ProductSortOption,
} from '../types/product.types';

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

const VALID_AVAILABILITY_OPTIONS: readonly ProductAvailability[] = [
  'in_stock',
  'limited_stock',
  'out_of_stock',
];

function asSingleString(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  return undefined;
}

function parseOptionalPrice(rawValue: unknown, fieldName: string): number | undefined {
  const raw = asSingleString(rawValue);
  if (raw === undefined) {
    return undefined;
  }

  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `Query parameter "${fieldName}" must be a non-negative number.`,
      [{ field: fieldName, message: 'Must be a number >= 0' }],
    );
  }
  return parsed;
}

function parseOptionalBoolean(rawValue: unknown, fieldName: string): boolean | undefined {
  const raw = asSingleString(rawValue);
  if (raw === undefined) {
    return undefined;
  }

  if (raw === 'true') {
    return true;
  }
  if (raw === 'false') {
    return false;
  }

  throw new ApiError(
    HTTP_STATUS.BAD_REQUEST,
    `Query parameter "${fieldName}" must be "true" or "false".`,
    [{ field: fieldName, message: 'Expected boolean string ("true" or "false")' }],
  );
}

function extractAttributeFilters(rawQuery: Record<string, unknown>): Record<string, string> {
  const attributes: Record<string, string> = {};

  for (const [key, value] of Object.entries(rawQuery)) {
    if (key.startsWith('attr_')) {
      const attrKey = key.slice(5).trim().toLowerCase();
      const attrVal = asSingleString(value);
      if (attrKey && attrVal) {
        attributes[attrKey] = attrVal;
      }
    }
  }

  return attributes;
}

export function parseProductListQuery(rawQuery: Record<string, unknown>): ProductListQuery {
  const pagination = parsePaginationParams(rawQuery['page'], rawQuery['limit']);

  const rawSort = asSingleString(rawQuery['sort']) ?? 'popularity';
  if (!VALID_SORT_OPTIONS.includes(rawSort as ProductSortOption)) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `Invalid sort option "${rawSort}". Allowed values: ${VALID_SORT_OPTIONS.join(', ')}.`,
      [{ field: 'sort', message: `Must be one of: ${VALID_SORT_OPTIONS.join(', ')}` }],
    );
  }

  const minPrice = parseOptionalPrice(rawQuery['minPrice'], 'minPrice');
  const maxPrice = parseOptionalPrice(rawQuery['maxPrice'], 'maxPrice');

  if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      'Minimum price cannot be greater than maximum price.',
      [{ field: 'minPrice', message: 'minPrice must be <= maxPrice' }],
    );
  }

  const rawAvailability = asSingleString(rawQuery['availability']);
  if (
    rawAvailability !== undefined &&
    !VALID_AVAILABILITY_OPTIONS.includes(rawAvailability as ProductAvailability)
  ) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `Invalid availability "${rawAvailability}". Allowed values: ${VALID_AVAILABILITY_OPTIONS.join(', ')}.`,
      [{ field: 'availability', message: 'Invalid availability filter' }],
    );
  }

  const featured = parseOptionalBoolean(rawQuery['featured'], 'featured');
  const discount = parseOptionalBoolean(rawQuery['discount'], 'discount');
  const search = asSingleString(rawQuery['search']);

  if (search && search.length > 120) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Search query cannot exceed 120 characters.', [
      { field: 'search', message: 'Maximum 120 characters allowed' },
    ]);
  }

  return {
    page: pagination.page,
    limit: pagination.limit,
    skip: pagination.skip,
    sort: rawSort as ProductSortOption,
    category: asSingleString(rawQuery['category']),
    subcategory: asSingleString(rawQuery['subcategory']),
    brand: asSingleString(rawQuery['brand']),
    minPrice,
    maxPrice,
    availability: rawAvailability as ProductAvailability | undefined,
    featured,
    discount,
    search,
    attributes: extractAttributeFilters(rawQuery),
  };
}

export function parseSectionLimit(rawLimit: unknown, defaultLimit = 8): number {
  const pagination = parsePaginationParams(1, rawLimit ?? defaultLimit);
  return pagination.limit;
}
