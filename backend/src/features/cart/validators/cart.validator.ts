import mongoose from 'mongoose';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import { CART_RULES } from '../config/cart-rules.config';

const FORBIDDEN_CLIENT_FIELDS = new Set([
  'price',
  'sellingPrice',
  'originalPrice',
  'discount',
  'discountPercentage',
  'tax',
  'shipping',
  'total',
  'subtotal',
  'totalPayable',
  'user',
  'userId',
  'guestCartToken',
  'guestCartTokenHash',
]);

export interface AddCartItemInput {
  readonly productId: string;
  readonly variantId: string | null;
  readonly quantity: number;
}

export interface UpdateCartItemInput {
  readonly quantity: number;
}

function assertNoForbiddenFields(body: Record<string, unknown>): void {
  for (const key of Object.keys(body)) {
    if (FORBIDDEN_CLIENT_FIELDS.has(key)) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `Client-supplied financial or ownership field "${key}" is not allowed`,
      );
    }
  }
}

export function normalizeVariantId(raw: unknown): string | null {
  if (raw === undefined || raw === null) {
    return null;
  }
  if (typeof raw !== 'string') {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'variantId must be a string when provided');
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (trimmed.length > 80) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'variantId exceeds maximum length');
  }
  return trimmed.toUpperCase();
}

export function parseAddCartItemBody(rawBody: unknown): AddCartItemInput {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid request payload');
  }

  const body = rawBody as Record<string, unknown>;
  assertNoForbiddenFields(body);

  const productId = body['productId'];
  if (typeof productId !== 'string' || !mongoose.isValidObjectId(productId.trim())) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'A valid productId is required');
  }

  const rawQuantity = body['quantity'] === undefined ? 1 : body['quantity'];
  if (
    typeof rawQuantity !== 'number' ||
    !Number.isInteger(rawQuantity) ||
    rawQuantity < 1 ||
    rawQuantity > CART_RULES.MAX_QUANTITY_PER_ITEM
  ) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `Quantity must be an integer between 1 and ${CART_RULES.MAX_QUANTITY_PER_ITEM}`,
    );
  }

  const variantId = normalizeVariantId(body['variantId']);

  return {
    productId: productId.trim(),
    variantId,
    quantity: rawQuantity,
  };
}

export function parseUpdateCartItemBody(rawBody: unknown): UpdateCartItemInput {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid request payload');
  }

  const body = rawBody as Record<string, unknown>;
  assertNoForbiddenFields(body);

  const rawQuantity = body['quantity'];
  if (
    typeof rawQuantity !== 'number' ||
    !Number.isInteger(rawQuantity) ||
    rawQuantity < 1 ||
    rawQuantity > CART_RULES.MAX_QUANTITY_PER_ITEM
  ) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `Quantity must be an integer between 1 and ${CART_RULES.MAX_QUANTITY_PER_ITEM}`,
    );
  }

  return { quantity: rawQuantity };
}

export function parseCartItemIdParam(rawParam: unknown): string {
  if (typeof rawParam !== 'string' || !mongoose.isValidObjectId(rawParam.trim())) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'A valid cart item identifier is required');
  }
  return rawParam.trim();
}
