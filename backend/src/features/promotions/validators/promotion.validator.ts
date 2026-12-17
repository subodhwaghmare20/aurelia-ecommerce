import mongoose from 'mongoose';
import { USER_ROLES, type UserRole } from '../../../authorization/constants/roles';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import { assertValidObjectId } from '../../../utils/object-id.util';
import { normalizeCouponCode } from '../models/coupon.model';
import type {
  CouponDiscountType,
  CouponStatus,
  PromotionCampaignStatus,
  PromotionDiscountMode,
  PromotionType,
} from '../types/promotion.types';

const VALID_DISCOUNT_TYPES: readonly CouponDiscountType[] = [
  'percentage',
  'fixed_amount',
  'free_shipping',
];
const VALID_STATUSES: readonly CouponStatus[] = ['active', 'paused', 'expired', 'archived'];
const VALID_PROMO_TYPES: readonly PromotionType[] = [
  'product_discount',
  'category_discount',
  'brand_discount',
  'cart_discount',
  'free_shipping',
  'buy_x_get_y',
];
const VALID_PROMO_MODES: readonly PromotionDiscountMode[] = [
  'percentage',
  'fixed_amount',
  'free_shipping',
  'buy_x_get_y',
];

function asRecord(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Request body must be a JSON object.');
  }
  return raw as Record<string, unknown>;
}

function parseObjectIdArray(raw: unknown, field: string): readonly string[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, `${field} must be an array of IDs.`);
  }
  if (raw.length > 200) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, `${field} cannot exceed 200 items.`);
  }
  return raw.map((val) => {
    if (typeof val !== 'string' || !mongoose.isValidObjectId(val.trim())) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, `Invalid ObjectId in ${field}.`);
    }
    return val.trim();
  });
}

function parseOptionalInt(raw: unknown, field: string, min = 0, max = 100_000_000): number | null {
  if (raw === undefined || raw === null || raw === '') return null;
  const num = Number(raw);
  if (!Number.isInteger(num) || num < min || num > max) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `${field} must be an integer between ${min} and ${max}.`,
    );
  }
  return num;
}

function parseDateValue(raw: unknown, field: string): Date {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) return raw;
  if (typeof raw === 'string' || typeof raw === 'number') {
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  throw new ApiError(HTTP_STATUS.BAD_REQUEST, `Invalid ${field} date value.`);
}

export function normalizeValidatedCode(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Coupon code is required.');
  }
  const normalized = normalizeCouponCode(raw);
  if (normalized.length < 3 || normalized.length > 40 || !/^[A-Z0-9_-]+$/.test(normalized)) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      'Coupon code must be 3–40 characters (letters, numbers, hyphens, underscores only).',
    );
  }
  return normalized;
}

export interface CreateCouponValidatedInput {
  readonly name: string;
  readonly code?: string;
  readonly autoGenerateCode: boolean;
  readonly bulkCount?: number;
  readonly codePrefix: string;
  readonly description: string;
  readonly discountType: CouponDiscountType;
  readonly discountValue: number;
  readonly discountValuePaise?: number;
  readonly maxDiscountPaise: number | null;
  readonly minCartAmountPaise: number;
  readonly minItemCount: number;
  readonly applicableProductIds: readonly string[];
  readonly applicableCategoryIds: readonly string[];
  readonly applicableBrandIds: readonly string[];
  readonly excludedProductIds: readonly string[];
  readonly excludedCategoryIds: readonly string[];
  readonly excludedBrandIds: readonly string[];
  readonly startsAt: Date;
  readonly expiresAt: Date;
  readonly totalUsageLimit: number | null;
  readonly perCustomerUsageLimit: number | null;
  readonly firstOrderOnly: boolean;
  readonly newCustomerOnly: boolean;
  readonly allowedCustomerIds: readonly string[];
  readonly allowedCustomerRoles: readonly UserRole[];
  readonly isStackable: boolean;
  readonly stackWithAutoCampaigns: boolean;
  readonly priority: number;
  readonly isPubliclyListed: boolean;
  readonly status: CouponStatus;
}

export function parseCreateCouponBody(raw: unknown): CreateCouponValidatedInput {
  const b = asRecord(raw);
  const name = typeof b['name'] === 'string' ? b['name'].trim() : '';
  if (name.length < 2 || name.length > 120) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Coupon name must be 2–120 characters.');
  }

  const autoGenerateCode = Boolean(b['autoGenerateCode']);
  const bulkCount = parseOptionalInt(b['bulkCount'], 'bulkCount', 1, 100) ?? undefined;
  const code =
    b['code'] !== undefined && b['code'] !== '' ? normalizeValidatedCode(b['code']) : undefined;
  if (!autoGenerateCode && !bulkCount && !code) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      'Coupon code is required unless autoGenerateCode or bulkCount is enabled.',
    );
  }

  const codePrefix =
    typeof b['codePrefix'] === 'string' && b['codePrefix'].trim()
      ? b['codePrefix'].trim().toUpperCase().slice(0, 12)
      : 'PROMO';

  const discountType = b['discountType'] as CouponDiscountType;
  if (!VALID_DISCOUNT_TYPES.includes(discountType)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid discountType.');
  }

  const discountValue = Number(b['discountValue'] ?? 0);
  const discountValuePaise =
    b['discountValuePaise'] !== undefined
      ? (parseOptionalInt(b['discountValuePaise'], 'discountValuePaise', 0) ?? 0)
      : undefined;

  if (
    discountType === 'percentage' &&
    (!Number.isFinite(discountValue) || discountValue <= 0 || discountValue > 100)
  ) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      'Percentage discount must be greater than 0 and at most 100.',
    );
  }

  if (discountType === 'fixed_amount') {
    const effective = discountValuePaise ?? Math.round(discountValue * 100);
    if (!Number.isInteger(effective) || effective <= 0) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Fixed discount amount must be positive.');
    }
  }

  const startsAt = parseDateValue(b['startsAt'], 'startsAt');
  const expiresAt = parseDateValue(b['expiresAt'], 'expiresAt');
  if (expiresAt.getTime() <= startsAt.getTime()) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      'Expiration date must be strictly after start date.',
    );
  }

  const status = (b['status'] as CouponStatus) ?? 'active';
  if (!VALID_STATUSES.includes(status)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid coupon status.');
  }

  const allowedRolesRaw = Array.isArray(b['allowedCustomerRoles']) ? b['allowedCustomerRoles'] : [];
  const allowedCustomerRoles = allowedRolesRaw.filter(
    (r): r is UserRole => typeof r === 'string' && (USER_ROLES as readonly string[]).includes(r),
  );

  return {
    name,
    code,
    autoGenerateCode,
    bulkCount,
    codePrefix,
    description: typeof b['description'] === 'string' ? b['description'].trim().slice(0, 500) : '',
    discountType,
    discountValue: Number.isFinite(discountValue) ? discountValue : 0,
    discountValuePaise,
    maxDiscountPaise: parseOptionalInt(b['maxDiscountPaise'], 'maxDiscountPaise', 0),
    minCartAmountPaise: parseOptionalInt(b['minCartAmountPaise'], 'minCartAmountPaise', 0) ?? 0,
    minItemCount: parseOptionalInt(b['minItemCount'], 'minItemCount', 0, 500) ?? 0,
    applicableProductIds: parseObjectIdArray(b['applicableProductIds'], 'applicableProductIds'),
    applicableCategoryIds: parseObjectIdArray(b['applicableCategoryIds'], 'applicableCategoryIds'),
    applicableBrandIds: parseObjectIdArray(b['applicableBrandIds'], 'applicableBrandIds'),
    excludedProductIds: parseObjectIdArray(b['excludedProductIds'], 'excludedProductIds'),
    excludedCategoryIds: parseObjectIdArray(b['excludedCategoryIds'], 'excludedCategoryIds'),
    excludedBrandIds: parseObjectIdArray(b['excludedBrandIds'], 'excludedBrandIds'),
    startsAt,
    expiresAt,
    totalUsageLimit: parseOptionalInt(b['totalUsageLimit'], 'totalUsageLimit', 1, 1_000_000),
    perCustomerUsageLimit: parseOptionalInt(
      b['perCustomerUsageLimit'],
      'perCustomerUsageLimit',
      1,
      1000,
    ),
    firstOrderOnly: Boolean(b['firstOrderOnly']),
    newCustomerOnly: Boolean(b['newCustomerOnly']),
    allowedCustomerIds: parseObjectIdArray(b['allowedCustomerIds'], 'allowedCustomerIds'),
    allowedCustomerRoles,
    isStackable: Boolean(b['isStackable']),
    stackWithAutoCampaigns: b['stackWithAutoCampaigns'] !== false,
    priority: parseOptionalInt(b['priority'], 'priority', 0, 10000) ?? 100,
    isPubliclyListed: Boolean(b['isPubliclyListed']),
    status,
  };
}

export function parseUpdateCouponBody(raw: unknown): Record<string, unknown> {
  const b = asRecord(raw);
  const out: Record<string, unknown> = {};
  if (typeof b['name'] === 'string') out['name'] = b['name'].trim();
  if (typeof b['code'] === 'string') out['code'] = normalizeValidatedCode(b['code']);
  if (typeof b['description'] === 'string') {
    out['description'] = b['description'].trim().slice(0, 500);
  }
  if (b['discountType'] !== undefined) {
    if (!VALID_DISCOUNT_TYPES.includes(b['discountType'] as CouponDiscountType)) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid discountType.');
    }
    out['discountType'] = b['discountType'];
  }
  if (b['discountValue'] !== undefined) out['discountValue'] = Number(b['discountValue']);
  if (b['discountValuePaise'] !== undefined) {
    out['discountValuePaise'] = parseOptionalInt(b['discountValuePaise'], 'discountValuePaise', 0);
  }
  if (b['maxDiscountPaise'] !== undefined) {
    out['maxDiscountPaise'] = parseOptionalInt(b['maxDiscountPaise'], 'maxDiscountPaise', 0);
  }
  if (b['minCartAmountPaise'] !== undefined) {
    out['minCartAmountPaise'] =
      parseOptionalInt(b['minCartAmountPaise'], 'minCartAmountPaise', 0) ?? 0;
  }
  if (b['minItemCount'] !== undefined) {
    out['minItemCount'] = parseOptionalInt(b['minItemCount'], 'minItemCount', 0, 500) ?? 0;
  }
  for (const field of [
    'applicableProductIds',
    'applicableCategoryIds',
    'applicableBrandIds',
    'excludedProductIds',
    'excludedCategoryIds',
    'excludedBrandIds',
    'allowedCustomerIds',
  ]) {
    if (b[field] !== undefined) out[field] = parseObjectIdArray(b[field], field);
  }
  if (b['startsAt'] !== undefined) out['startsAt'] = parseDateValue(b['startsAt'], 'startsAt');
  if (b['expiresAt'] !== undefined) out['expiresAt'] = parseDateValue(b['expiresAt'], 'expiresAt');
  if (b['totalUsageLimit'] !== undefined) {
    out['totalUsageLimit'] = parseOptionalInt(
      b['totalUsageLimit'],
      'totalUsageLimit',
      1,
      1_000_000,
    );
  }
  if (b['perCustomerUsageLimit'] !== undefined) {
    out['perCustomerUsageLimit'] = parseOptionalInt(
      b['perCustomerUsageLimit'],
      'perCustomerUsageLimit',
      1,
      1000,
    );
  }
  for (const boolField of [
    'firstOrderOnly',
    'newCustomerOnly',
    'isStackable',
    'stackWithAutoCampaigns',
    'isPubliclyListed',
  ]) {
    if (b[boolField] !== undefined) out[boolField] = Boolean(b[boolField]);
  }
  if (b['priority'] !== undefined) {
    out['priority'] = parseOptionalInt(b['priority'], 'priority', 0, 10000) ?? 100;
  }
  if (b['status'] !== undefined) {
    if (!VALID_STATUSES.includes(b['status'] as CouponStatus)) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid status.');
    }
    out['status'] = b['status'];
  }
  return out;
}

export function parseStatusUpdateBody(raw: unknown): {
  readonly status: CouponStatus & PromotionCampaignStatus;
} {
  const b = asRecord(raw);
  const status = b['status'] as CouponStatus & PromotionCampaignStatus;
  if (!VALID_STATUSES.includes(status)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid status value.');
  }
  return { status };
}

export function parseCreatePromotionBody(raw: unknown): Record<string, unknown> {
  const b = asRecord(raw);
  const name = typeof b['name'] === 'string' ? b['name'].trim() : '';
  if (name.length < 2 || name.length > 140) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Campaign name must be 2–140 characters.');
  }
  const promotionType = b['promotionType'] as PromotionType;
  if (!VALID_PROMO_TYPES.includes(promotionType)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid promotionType.');
  }
  const discountMode = b['discountMode'] as PromotionDiscountMode;
  if (!VALID_PROMO_MODES.includes(discountMode)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid discountMode.');
  }

  const startsAt = parseDateValue(b['startsAt'], 'startsAt');
  const expiresAt = parseDateValue(b['expiresAt'], 'expiresAt');
  if (expiresAt.getTime() <= startsAt.getTime()) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'End date must be strictly after start date.');
  }

  const discountValue = Number(b['discountValue'] ?? 0);
  const discountValuePaise =
    b['discountValuePaise'] !== undefined
      ? (parseOptionalInt(b['discountValuePaise'], 'discountValuePaise', 0) ?? 0)
      : undefined;

  if (
    discountMode === 'percentage' &&
    (!Number.isFinite(discountValue) || discountValue <= 0 || discountValue > 100)
  ) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Percentage discount must be between 1 and 100.');
  }
  if (discountMode === 'fixed_amount') {
    const effective = discountValuePaise ?? Math.round(discountValue * 100);
    if (!Number.isInteger(effective) || effective <= 0) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Fixed discount amount must be positive.');
    }
  }

  const buyQuantity = parseOptionalInt(b['buyQuantity'], 'buyQuantity', 1, 100);
  const getQuantity = parseOptionalInt(b['getQuantity'], 'getQuantity', 1, 100);
  const getDiscountPercent =
    b['getDiscountPercent'] !== undefined && b['getDiscountPercent'] !== null
      ? Number(b['getDiscountPercent'])
      : null;

  if (discountMode === 'buy_x_get_y' || promotionType === 'buy_x_get_y') {
    if (
      !buyQuantity ||
      !getQuantity ||
      !getDiscountPercent ||
      getDiscountPercent < 1 ||
      getDiscountPercent > 100
    ) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        'Buy X Get Y campaigns require buyQuantity, getQuantity, and getDiscountPercent (1–100).',
      );
    }
  }

  const displayRaw = (
    b['displayConfig'] && typeof b['displayConfig'] === 'object' ? b['displayConfig'] : {}
  ) as Record<string, unknown>;

  return {
    name,
    slug: typeof b['slug'] === 'string' ? b['slug'].trim().toLowerCase() : undefined,
    description: typeof b['description'] === 'string' ? b['description'].trim().slice(0, 600) : '',
    promotionType,
    discountMode,
    discountValue,
    discountValuePaise,
    maxDiscountPaise: parseOptionalInt(b['maxDiscountPaise'], 'maxDiscountPaise', 0),
    buyQuantity,
    getQuantity,
    getDiscountPercent,
    maxFreeQuantity: parseOptionalInt(b['maxFreeQuantity'], 'maxFreeQuantity', 1, 100),
    minPurchasePaise: parseOptionalInt(b['minPurchasePaise'], 'minPurchasePaise', 0) ?? 0,
    minQuantity: parseOptionalInt(b['minQuantity'], 'minQuantity', 0, 500) ?? 0,
    applicableProductIds: parseObjectIdArray(b['applicableProductIds'], 'applicableProductIds'),
    applicableCategoryIds: parseObjectIdArray(b['applicableCategoryIds'], 'applicableCategoryIds'),
    applicableBrandIds: parseObjectIdArray(b['applicableBrandIds'], 'applicableBrandIds'),
    excludedProductIds: parseObjectIdArray(b['excludedProductIds'], 'excludedProductIds'),
    excludedCategoryIds: parseObjectIdArray(b['excludedCategoryIds'], 'excludedCategoryIds'),
    excludedBrandIds: parseObjectIdArray(b['excludedBrandIds'], 'excludedBrandIds'),
    startsAt,
    expiresAt,
    priority: parseOptionalInt(b['priority'], 'priority', 0, 10000) ?? 100,
    stackable: b['stackable'] !== false,
    status: VALID_STATUSES.includes(b['status'] as PromotionCampaignStatus)
      ? b['status']
      : 'active',
    totalUsageLimit: parseOptionalInt(b['totalUsageLimit'], 'totalUsageLimit', 1, 1_000_000),
    perCustomerUsageLimit: parseOptionalInt(
      b['perCustomerUsageLimit'],
      'perCustomerUsageLimit',
      1,
      1000,
    ),
    firstOrderOnly: Boolean(b['firstOrderOnly']),
    newCustomerOnly: Boolean(b['newCustomerOnly']),
    displayConfig: {
      badgeText:
        typeof displayRaw['badgeText'] === 'string'
          ? displayRaw['badgeText'].trim().slice(0, 60)
          : null,
      highlightOnHomepage: Boolean(displayRaw['highlightOnHomepage']),
      showOnProductPage: displayRaw['showOnProductPage'] !== false,
      ctaLabel:
        typeof displayRaw['ctaLabel'] === 'string'
          ? displayRaw['ctaLabel'].trim().slice(0, 60)
          : null,
      ctaUrl:
        typeof displayRaw['ctaUrl'] === 'string' ? displayRaw['ctaUrl'].trim().slice(0, 300) : null,
    },
  };
}

export function parseUpdatePromotionBody(raw: unknown): Record<string, unknown> {
  const b = asRecord(raw);
  const out: Record<string, unknown> = {};
  if (typeof b['name'] === 'string') out['name'] = b['name'].trim();
  if (typeof b['description'] === 'string') {
    out['description'] = b['description'].trim().slice(0, 600);
  }
  if (b['promotionType'] !== undefined) {
    if (!VALID_PROMO_TYPES.includes(b['promotionType'] as PromotionType)) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid promotionType.');
    }
    out['promotionType'] = b['promotionType'];
  }
  if (b['discountMode'] !== undefined) {
    if (!VALID_PROMO_MODES.includes(b['discountMode'] as PromotionDiscountMode)) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid discountMode.');
    }
    out['discountMode'] = b['discountMode'];
  }
  if (b['discountValue'] !== undefined) out['discountValue'] = Number(b['discountValue']);
  if (b['discountValuePaise'] !== undefined) {
    out['discountValuePaise'] = parseOptionalInt(b['discountValuePaise'], 'discountValuePaise', 0);
  }
  if (b['maxDiscountPaise'] !== undefined) {
    out['maxDiscountPaise'] = parseOptionalInt(b['maxDiscountPaise'], 'maxDiscountPaise', 0);
  }
  if (b['buyQuantity'] !== undefined) {
    out['buyQuantity'] = parseOptionalInt(b['buyQuantity'], 'buyQuantity', 1, 100);
  }
  if (b['getQuantity'] !== undefined) {
    out['getQuantity'] = parseOptionalInt(b['getQuantity'], 'getQuantity', 1, 100);
  }
  if (b['getDiscountPercent'] !== undefined) {
    out['getDiscountPercent'] =
      b['getDiscountPercent'] === null ? null : Number(b['getDiscountPercent']);
  }
  if (b['maxFreeQuantity'] !== undefined) {
    out['maxFreeQuantity'] = parseOptionalInt(b['maxFreeQuantity'], 'maxFreeQuantity', 1, 100);
  }
  if (b['minPurchasePaise'] !== undefined) {
    out['minPurchasePaise'] = parseOptionalInt(b['minPurchasePaise'], 'minPurchasePaise', 0) ?? 0;
  }
  if (b['minQuantity'] !== undefined) {
    out['minQuantity'] = parseOptionalInt(b['minQuantity'], 'minQuantity', 0, 500) ?? 0;
  }
  for (const field of [
    'applicableProductIds',
    'applicableCategoryIds',
    'applicableBrandIds',
    'excludedProductIds',
    'excludedCategoryIds',
    'excludedBrandIds',
  ]) {
    if (b[field] !== undefined) out[field] = parseObjectIdArray(b[field], field);
  }
  if (b['startsAt'] !== undefined) out['startsAt'] = parseDateValue(b['startsAt'], 'startsAt');
  if (b['expiresAt'] !== undefined) out['expiresAt'] = parseDateValue(b['expiresAt'], 'expiresAt');
  if (b['priority'] !== undefined) {
    out['priority'] = parseOptionalInt(b['priority'], 'priority', 0, 10000) ?? 100;
  }
  if (b['stackable'] !== undefined) out['stackable'] = Boolean(b['stackable']);
  if (b['status'] !== undefined) {
    if (!VALID_STATUSES.includes(b['status'] as PromotionCampaignStatus)) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid status.');
    }
    out['status'] = b['status'];
  }
  if (b['totalUsageLimit'] !== undefined) {
    out['totalUsageLimit'] = parseOptionalInt(
      b['totalUsageLimit'],
      'totalUsageLimit',
      1,
      1_000_000,
    );
  }
  if (b['perCustomerUsageLimit'] !== undefined) {
    out['perCustomerUsageLimit'] = parseOptionalInt(
      b['perCustomerUsageLimit'],
      'perCustomerUsageLimit',
      1,
      1000,
    );
  }
  if (b['firstOrderOnly'] !== undefined) out['firstOrderOnly'] = Boolean(b['firstOrderOnly']);
  if (b['newCustomerOnly'] !== undefined) out['newCustomerOnly'] = Boolean(b['newCustomerOnly']);
  if (b['displayConfig'] !== undefined) out['displayConfig'] = b['displayConfig'];
  return out;
}

export function parseCouponCodeBody(raw: unknown): {
  readonly code: string;
  readonly checkoutSessionId?: string;
} {
  const b = asRecord(raw);
  const code = normalizeValidatedCode(b['code']);
  let checkoutSessionId: string | undefined;
  if (typeof b['checkoutSessionId'] === 'string' && b['checkoutSessionId'].trim()) {
    checkoutSessionId = assertValidObjectId(
      b['checkoutSessionId'].trim(),
      'checkoutSession',
    ).toString();
  }
  return { code, checkoutSessionId };
}

export function parseObjectIdParam(raw: unknown, label: string): string {
  if (typeof raw !== 'string') {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, `Invalid ${label} identifier.`);
  }
  return assertValidObjectId(raw, label).toString();
}

export function parseCouponListQuery(query: Record<string, unknown>) {
  const search = typeof query['search'] === 'string' ? query['search'].trim() : '';
  const status = typeof query['status'] === 'string' ? query['status'].trim() : '';
  const discountType =
    typeof query['discountType'] === 'string' ? query['discountType'].trim() : '';
  const sort = typeof query['sort'] === 'string' ? query['sort'].trim() : 'newest';
  const page = Math.max(1, Number(query['page'] ?? 1) || 1);
  const limit = Math.min(100, Math.max(1, Number(query['limit'] ?? 20) || 20));
  return { search, status, discountType, sort, page, limit };
}
