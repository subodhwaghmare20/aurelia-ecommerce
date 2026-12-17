import mongoose from 'mongoose';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import type { ShippingMethodCode } from '../types/checkout.types';

const FORBIDDEN_CHECKOUT_FIELDS = new Set([
  'price',
  'subtotal',
  'total',
  'totalPayable',
  'shippingCharge',
  'tax',
  'discount',
  'user',
  'userId',
  'status',
  'paid',
  'orderId',
]);

function assertSafeBodyObject(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid request payload');
  }
  const obj = raw as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (FORBIDDEN_CHECKOUT_FIELDS.has(key)) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `Client-supplied field "${key}" cannot be submitted to checkout endpoints`,
      );
    }
  }
  return obj;
}

export function parseSessionIdParam(raw: unknown): string {
  if (typeof raw !== 'string' || !mongoose.isValidObjectId(raw.trim())) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid checkout session identifier');
  }
  return raw.trim();
}

export function parseSelectAddressBody(raw: unknown): { readonly addressId: string } {
  const body = assertSafeBodyObject(raw);
  const addressId = body['addressId'];
  if (typeof addressId !== 'string' || !mongoose.isValidObjectId(addressId.trim())) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'A valid delivery addressId is required');
  }
  return { addressId: addressId.trim() };
}

export function parseSelectShippingBody(raw: unknown): {
  readonly shippingMethod: ShippingMethodCode;
} {
  const body = assertSafeBodyObject(raw);
  const rawMethod = body['shippingMethod'];
  if (rawMethod !== 'standard' && rawMethod !== 'express') {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Unsupported shippingMethod specified');
  }
  return { shippingMethod: rawMethod };
}

export function parseCreateSessionBody(raw: unknown): { readonly addressId: string | null } {
  if (raw === undefined || raw === null) {
    return { addressId: null };
  }
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid request payload');
  }
  const body = assertSafeBodyObject(raw);
  const addressId = body['addressId'];
  if (addressId === undefined || addressId === null || addressId === '') {
    return { addressId: null };
  }
  if (typeof addressId !== 'string' || !mongoose.isValidObjectId(addressId.trim())) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid addressId supplied');
  }
  return { addressId: addressId.trim() };
}
