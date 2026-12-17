import { HTTP_STATUS } from '../constants/http-status.constants';
import { ApiError } from './api-error.util';

export interface PaginationParams {
  readonly page: number;
  readonly limit: number;
  readonly skip: number;
}

export interface PaginationMeta {
  readonly currentPage: number;
  readonly totalPages: number;
  readonly totalProducts: number;
  readonly limit: number;
  readonly hasNextPage: boolean;
  readonly hasPreviousPage: boolean;
}

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 12;
const MAX_LIMIT = 48;

export function parsePaginationParams(rawPage: unknown, rawLimit: unknown): PaginationParams {
  let page = DEFAULT_PAGE;
  let limit = DEFAULT_LIMIT;

  if (rawPage !== undefined && rawPage !== '') {
    const parsedPage = Number(rawPage);
    if (!Number.isInteger(parsedPage) || parsedPage < 1) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        'Query parameter "page" must be a positive integer.',
        [{ field: 'page', message: 'Must be an integer >= 1' }],
      );
    }
    page = parsedPage;
  }

  if (rawLimit !== undefined && rawLimit !== '') {
    const parsedLimit = Number(rawLimit);
    if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > MAX_LIMIT) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `Query parameter "limit" must be an integer between 1 and ${MAX_LIMIT}.`,
        [{ field: 'limit', message: `Must be an integer between 1 and ${MAX_LIMIT}` }],
      );
    }
    limit = parsedLimit;
  }

  return {
    page,
    limit,
    skip: (page - 1) * limit,
  };
}

export function buildPaginationMeta(
  page: number,
  limit: number,
  totalProducts: number,
): PaginationMeta {
  const totalPages = totalProducts === 0 ? 0 : Math.ceil(totalProducts / limit);

  return {
    currentPage: page,
    totalPages,
    totalProducts,
    limit,
    hasNextPage: totalPages > 0 && page < totalPages,
    hasPreviousPage: page > 1 && totalPages > 0,
  };
}
