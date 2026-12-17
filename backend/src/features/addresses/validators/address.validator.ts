import mongoose from 'mongoose';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import {
  isValidMobileNumber,
  normalizeMobileNumber,
} from '../../../modules/users/validators/user.validator';
import type { ApiErrorDetail } from '../../../types/api-response.types';
import { ApiError } from '../../../utils/api-error.util';
import type { AddressType, CreateOrUpdateAddressInput } from '../types/address.types';

export const ADDRESS_RULES = {
  MAX_SAVED_ADDRESSES: 15,
} as const;

export interface CountryPostalRule {
  readonly code: string;
  readonly name: string;
  readonly pattern: RegExp;
  readonly example: string;
}

export const COUNTRY_ADDRESS_RULES: Readonly<Record<string, CountryPostalRule>> = {
  IN: {
    code: 'IN',
    name: 'India',
    pattern: /^[1-9][0-9]{5}$/,
    example: '560001',
  },
  US: {
    code: 'US',
    name: 'United States',
    pattern: /^\d{5}(-\d{4})?$/,
    example: '94107',
  },
  GB: {
    code: 'GB',
    name: 'United Kingdom',
    pattern: /^[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}$/i,
    example: 'SW1A 1AA',
  },
  CA: {
    code: 'CA',
    name: 'Canada',
    pattern: /^[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z]\s?\d[ABCEGHJ-NPRSTV-Z]\d$/i,
    example: 'M5V 2T6',
  },
  AU: {
    code: 'AU',
    name: 'Australia',
    pattern: /^\d{4}$/,
    example: '2000',
  },
  SG: {
    code: 'SG',
    name: 'Singapore',
    pattern: /^\d{6}$/,
    example: '018956',
  },
  AE: {
    code: 'AE',
    name: 'United Arab Emirates',
    pattern: /^[A-Z0-9\-\s]{3,12}$/i,
    example: '00000',
  },
};

const GENERAL_INTERNATIONAL_POSTAL = /^[A-Z0-9][A-Z0-9\-\s]{1,10}[A-Z0-9]$/i;

const ALLOWED_ADDRESS_FIELDS = new Set([
  'fullName',
  'mobile',
  'alternateMobile',
  'addressLine1',
  'addressLine2',
  'landmark',
  'city',
  'state',
  'postalCode',
  'country',
  'addressType',
  'isDefault',
]);

const ALLOWED_ADDRESS_TYPES = new Set<AddressType>(['home', 'work', 'other']);

function readTrimmedString(obj: Record<string, unknown>, key: string): string {
  const val = obj[key];
  return typeof val === 'string' ? val.trim() : '';
}

function validateLength(
  errors: ApiErrorDetail[],
  field: string,
  value: string,
  label: string,
  min: number,
  max: number,
): void {
  if (value.length < min) {
    errors.push({ field, message: `${label} must be at least ${min} characters` });
  } else if (value.length > max) {
    errors.push({ field, message: `${label} cannot exceed ${max} characters` });
  }
}

export function validatePostalCodeForCountry(
  postalCode: string,
  countryCode: string,
): string | null {
  const normalizedCountry = countryCode.trim().toUpperCase();
  const normalizedCode = postalCode.trim().toUpperCase();
  const rule = COUNTRY_ADDRESS_RULES[normalizedCountry];

  if (rule) {
    if (!rule.pattern.test(normalizedCode)) {
      return `Postal code for ${rule.name} (${normalizedCountry}) must match format such as "${rule.example}"`;
    }
    return null;
  }

  if (!GENERAL_INTERNATIONAL_POSTAL.test(normalizedCode)) {
    return 'Postal code must be 3 to 12 alphanumeric characters';
  }

  return null;
}

export function parseAddressPayload(
  rawBody: unknown,
  mode: 'create' | 'update',
): Partial<CreateOrUpdateAddressInput> {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid address payload');
  }

  const body = rawBody as Record<string, unknown>;
  for (const key of Object.keys(body)) {
    if (!ALLOWED_ADDRESS_FIELDS.has(key)) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `Field "${key}" is not allowed in address payload`,
      );
    }
  }

  const errors: ApiErrorDetail[] = [];
  const result: Record<string, unknown> = {};

  if (mode === 'create' || 'fullName' in body) {
    const fullName = readTrimmedString(body, 'fullName');
    validateLength(errors, 'fullName', fullName, 'Full name', 2, 100);
    result['fullName'] = fullName;
  }

  if (mode === 'create' || 'mobile' in body) {
    const mobile = normalizeMobileNumber(readTrimmedString(body, 'mobile'));
    if (!isValidMobileNumber(mobile)) {
      errors.push({ field: 'mobile', message: 'Enter a valid mobile number (e.g. +919876543210)' });
    }
    result['mobile'] = mobile;
  }

  if ('alternateMobile' in body) {
    const rawAlt = readTrimmedString(body, 'alternateMobile');
    if (rawAlt.length === 0) {
      result['alternateMobile'] = null;
    } else {
      const normalizedAlt = normalizeMobileNumber(rawAlt);
      if (!isValidMobileNumber(normalizedAlt)) {
        errors.push({ field: 'alternateMobile', message: 'Alternate mobile number is invalid' });
      }
      result['alternateMobile'] = normalizedAlt;
    }
  } else if (mode === 'create') {
    result['alternateMobile'] = null;
  }

  if (mode === 'create' || 'addressLine1' in body) {
    const addressLine1 = readTrimmedString(body, 'addressLine1');
    validateLength(errors, 'addressLine1', addressLine1, 'House / Building details', 2, 150);
    result['addressLine1'] = addressLine1;
  }

  if (mode === 'create' || 'addressLine2' in body) {
    const addressLine2 = readTrimmedString(body, 'addressLine2');
    validateLength(errors, 'addressLine2', addressLine2, 'Street / Locality', 2, 150);
    result['addressLine2'] = addressLine2;
  }

  if ('landmark' in body) {
    const rawLandmark = readTrimmedString(body, 'landmark');
    if (rawLandmark.length > 150) {
      errors.push({ field: 'landmark', message: 'Landmark cannot exceed 150 characters' });
    }
    result['landmark'] = rawLandmark.length > 0 ? rawLandmark : null;
  } else if (mode === 'create') {
    result['landmark'] = null;
  }

  if (mode === 'create' || 'city' in body) {
    const city = readTrimmedString(body, 'city');
    validateLength(errors, 'city', city, 'City', 2, 100);
    result['city'] = city;
  }

  if (mode === 'create' || 'state' in body) {
    const state = readTrimmedString(body, 'state');
    validateLength(errors, 'state', state, 'State / Province', 2, 100);
    result['state'] = state;
  }

  let effectiveCountry = 'IN';
  if (mode === 'create' || 'country' in body) {
    const countryRaw = readTrimmedString(body, 'country').toUpperCase() || 'IN';
    if (!/^[A-Z]{2}$/.test(countryRaw)) {
      errors.push({ field: 'country', message: 'Country must be a valid 2-letter ISO code' });
    } else {
      effectiveCountry = countryRaw;
    }
    result['country'] = effectiveCountry;
  }

  if (mode === 'create' || 'postalCode' in body) {
    const postalCode = readTrimmedString(body, 'postalCode').toUpperCase();
    if (postalCode.length === 0) {
      errors.push({ field: 'postalCode', message: 'Postal code is required' });
    } else if (!('country' in body) && mode === 'update') {
      // Country not passed in partial update; validate basic bounds here, full cross-field rechecked in service
      if (!GENERAL_INTERNATIONAL_POSTAL.test(postalCode) && !/^[1-9][0-9]{5}$/.test(postalCode)) {
        errors.push({ field: 'postalCode', message: 'Postal code format is invalid' });
      }
    } else {
      const postalErr = validatePostalCodeForCountry(postalCode, effectiveCountry);
      if (postalErr) {
        errors.push({ field: 'postalCode', message: postalErr });
      }
    }
    result['postalCode'] = postalCode;
  }

  if (mode === 'create' || 'addressType' in body) {
    const addressTypeRaw = (readTrimmedString(body, 'addressType').toLowerCase() ||
      'home') as AddressType;
    if (!ALLOWED_ADDRESS_TYPES.has(addressTypeRaw)) {
      errors.push({ field: 'addressType', message: 'Address type must be home, work, or other' });
    }
    result['addressType'] = addressTypeRaw;
  }

  if ('isDefault' in body) {
    if (typeof body['isDefault'] !== 'boolean') {
      errors.push({ field: 'isDefault', message: 'isDefault must be a boolean' });
    } else {
      result['isDefault'] = body['isDefault'];
    }
  } else if (mode === 'create') {
    result['isDefault'] = false;
  }

  if (mode === 'update' && Object.keys(result).length === 0) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'No valid address update fields were supplied');
  }

  if (errors.length > 0) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Address validation failed', errors);
  }

  return result;
}

export function parseAddressIdParam(raw: unknown): string {
  if (typeof raw !== 'string' || !mongoose.isValidObjectId(raw.trim())) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid address identifier');
  }
  return raw.trim();
}
