import mongoose from 'mongoose';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import type {
  ProductAvailability,
  ProductCondition,
  ProductImageAsset,
  ProductPublicationStatus,
  ProductSpecification,
  ProductStatus,
  ProductType,
  ProductVariant,
} from '../../../modules/products/types/product.types';
import { ApiError } from '../../../utils/api-error.util';
import {
  PRODUCT_ADMIN_ALLOWED_AVAILABILITIES,
  PRODUCT_ADMIN_ALLOWED_CONDITIONS,
  PRODUCT_ADMIN_ALLOWED_PUBLICATION_STATUSES,
  PRODUCT_ADMIN_ALLOWED_SHIPPING_CLASSES,
  PRODUCT_ADMIN_ALLOWED_STATUSES,
  PRODUCT_ADMIN_ALLOWED_TYPES,
  PRODUCT_ADMIN_MAX_BULK_IDS,
  PRODUCT_ADMIN_MAX_SPECIFICATIONS,
  PRODUCT_ADMIN_MAX_VARIANTS,
  PRODUCT_ADMIN_REPLACEMENT_MAX_WINDOW_DAYS,
  PRODUCT_ADMIN_RETURN_MAX_WINDOW_DAYS,
  PRODUCT_ADMIN_SUPPORTED_CURRENCIES,
} from '../config/product-admin-rules.config';
import type {
  AdminProductListQuery,
  AdminProductSortOption,
  AdminProductStatusAction,
  AdminProductWritePayload,
  BulkProductActionInput,
  DuplicateProductInput,
} from '../types/admin-product.types';

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SKU_REGEX = /^[A-Z0-9][A-Z0-9_-]{1,63}$/;
const ALLOWED_SORTS: readonly AdminProductSortOption[] = [
  'newest',
  'oldest',
  'price_asc',
  'price_desc',
  'name_asc',
  'name_desc',
];

function asRecord(input: unknown, field = 'body'): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, `Invalid ${field} payload.`);
  }
  return input as Record<string, unknown>;
}

function asOptionalText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') {
    return '';
  }
  return value.trim().slice(0, maxLen);
}

function requireText(value: unknown, field: string, minLen: number, maxLen: number): string {
  if (typeof value !== 'string') {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, `${field} is required.`, [
      { field, message: `${field} must be a non-empty string` },
    ]);
  }
  const trimmed = value.trim();
  if (trimmed.length < minLen || trimmed.length > maxLen) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `${field} must be between ${minLen} and ${maxLen} characters.`,
      [{ field, message: `Length must be ${minLen}-${maxLen} characters` }],
    );
  }
  return trimmed;
}

function asBoolean(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'string') {
    if (value.toLowerCase() === 'true') return true;
    if (value.toLowerCase() === 'false') return false;
  }
  return fallback;
}

function asFiniteNumber(
  value: unknown,
  field: string,
  min: number,
  max: number,
  fallback?: number,
): number {
  if (value === undefined || value === null || value === '') {
    if (fallback !== undefined) {
      return fallback;
    }
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, `${field} is required.`, [
      { field, message: 'Must be a valid number' },
    ]);
  }
  const num = Number(value);
  if (!Number.isFinite(num) || num < min || num > max) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `${field} must be a valid number between ${min} and ${max}.`,
      [{ field, message: `Expected range ${min}..${max}` }],
    );
  }
  return Math.round(num * 100) / 100;
}

function requireObjectId(value: unknown, field: string): string {
  if (typeof value !== 'string' || !mongoose.isValidObjectId(value.trim())) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, `Invalid identifier for ${field}.`, [
      { field, message: 'Must be a valid MongoDB ObjectId' },
    ]);
  }
  return value.trim();
}

export function slugifyProductName(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

function normalizeStringArray(value: unknown, maxItems = 25, maxLen = 120): readonly string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim().slice(0, maxLen);
    if (trimmed.length > 0 && !seen.has(trimmed.toLowerCase())) {
      seen.add(trimmed.toLowerCase());
      result.push(trimmed);
      if (result.length >= maxItems) break;
    }
  }
  return result;
}

/**
 * Computes consistent pricing values in integer paise without floating-point drift.
 */
export function computeAuthoritativePricing(input: {
  readonly originalPrice: number;
  readonly sellingPrice?: number;
  readonly discountType: 'percentage' | 'fixed' | 'none';
  readonly discountValue: number;
  readonly minimumSellingPrice?: number;
}): {
  readonly originalPrice: number;
  readonly sellingPrice: number;
  readonly discountPercentage: number;
  readonly discountType: 'percentage' | 'fixed' | 'none';
  readonly discountValue: number;
} {
  const mrpPaise = Math.round(input.originalPrice * 100);
  if (mrpPaise <= 0) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'MRP / originalPrice must be greater than zero.', [
      { field: 'pricing.originalPrice', message: 'MRP must be > 0' },
    ]);
  }

  let sellingPaise: number;
  if (input.discountType === 'percentage') {
    if (input.discountValue < 0 || input.discountValue > 99) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Percentage discount must be 0–99%.', [
        { field: 'pricing.discountValue', message: 'Expected 0–99%' },
      ]);
    }
    if (input.sellingPrice !== undefined) {
      sellingPaise = Math.round(input.sellingPrice * 100);
    } else {
      sellingPaise = Math.round(mrpPaise * (1 - input.discountValue / 100));
    }
  } else if (input.discountType === 'fixed') {
    const discPaise = Math.round(input.discountValue * 100);
    if (discPaise < 0 || discPaise >= mrpPaise) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        'Fixed discount must be >= 0 and less than MRP.',
        [{ field: 'pricing.discountValue', message: 'Discount cannot meet or exceed MRP' }],
      );
    }
    sellingPaise =
      input.sellingPrice !== undefined
        ? Math.round(input.sellingPrice * 100)
        : mrpPaise - discPaise;
  } else {
    sellingPaise =
      input.sellingPrice !== undefined ? Math.round(input.sellingPrice * 100) : mrpPaise;
  }

  if (sellingPaise <= 0) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Selling price must be greater than zero.', [
      { field: 'pricing.sellingPrice', message: 'Selling price must be > 0' },
    ]);
  }
  if (sellingPaise > mrpPaise) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      'Selling price cannot exceed MRP (originalPrice).',
      [{ field: 'pricing.sellingPrice', message: 'Selling price must be <= originalPrice' }],
    );
  }
  if (input.minimumSellingPrice !== undefined) {
    const minPaise = Math.round(input.minimumSellingPrice * 100);
    if (minPaise > sellingPaise) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        'Selling price cannot be lower than configured minimumSellingPrice.',
        [
          {
            field: 'pricing.sellingPrice',
            message: 'Must be >= minimumSellingPrice',
          },
        ],
      );
    }
  }

  const discountPercentage = Math.round(((mrpPaise - sellingPaise) / mrpPaise) * 100);
  return {
    originalPrice: mrpPaise / 100,
    sellingPrice: sellingPaise / 100,
    discountPercentage,
    discountType: input.discountType,
    discountValue: input.discountValue,
  };
}

function parseSpecifications(raw: unknown): readonly ProductSpecification[] {
  if (raw === undefined || raw === null) {
    return [];
  }
  if (!Array.isArray(raw)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Specifications must be an array.', [
      { field: 'specifications', message: 'Expected an array' },
    ]);
  }
  if (raw.length > PRODUCT_ADMIN_MAX_SPECIFICATIONS) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `Specifications cannot exceed ${PRODUCT_ADMIN_MAX_SPECIFICATIONS} rows.`,
    );
  }

  const specs: ProductSpecification[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const item = asRecord(raw[i], `specifications[${i}]`);
    const label = requireText(item['label'], `specifications[${i}].label`, 1, 80);
    const value = requireText(item['value'], `specifications[${i}].value`, 1, 200);
    const keyRaw = asOptionalText(item['key'], 64) || slugifyProductName(label) || `spec-${i + 1}`;
    const group = asOptionalText(item['group'], 60) || 'General';
    specs.push({ key: keyRaw, label, value, group });
  }
  return specs;
}

function parseVariants(
  raw: unknown,
  parentMrp: number,
  parentProductId = 'NEW',
): readonly ProductVariant[] {
  if (raw === undefined || raw === null) {
    return [];
  }
  if (!Array.isArray(raw)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Variants must be an array.');
  }
  if (raw.length > PRODUCT_ADMIN_MAX_VARIANTS) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `Variants cannot exceed ${PRODUCT_ADMIN_MAX_VARIANTS} entries.`,
    );
  }

  const seenSkus = new Set<string>();
  const seenAttributeSignatures = new Set<string>();
  const variants: ProductVariant[] = [];

  for (let i = 0; i < raw.length; i += 1) {
    const item = asRecord(raw[i], `variants[${i}]`);
    const variantSku = requireText(
      item['variantSku'],
      `variants[${i}].variantSku`,
      2,
      64,
    ).toUpperCase();
    if (!SKU_REGEX.test(variantSku)) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `Variant SKU "${variantSku}" has invalid format.`,
        [{ field: `variants[${i}].variantSku`, message: 'Alphanumeric, underscore, hyphen only' }],
      );
    }
    if (seenSkus.has(variantSku)) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `Duplicate variant SKU "${variantSku}" within product variants.`,
        [{ field: `variants[${i}].variantSku`, message: 'Variant SKU must be unique' }],
      );
    }
    seenSkus.add(variantSku);

    const attrsRaw = asRecord(item['attributes'] ?? {}, `variants[${i}].attributes`);
    const cleanAttrs: Record<string, string> = {};
    for (const [k, v] of Object.entries(attrsRaw)) {
      const cleanK = k.trim().slice(0, 40);
      const cleanV = typeof v === 'string' ? v.trim().slice(0, 80) : '';
      if (cleanK && cleanV) {
        cleanAttrs[cleanK] = cleanV;
      }
    }
    const attrKeys = Object.keys(cleanAttrs).sort();
    if (attrKeys.length === 0) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `Variant "${variantSku}" must specify at least one non-empty attribute.`,
        [{ field: `variants[${i}].attributes`, message: 'At least one attribute is required' }],
      );
    }
    const attrSignature = attrKeys
      .map((k) => `${k.toLowerCase()}=${(cleanAttrs[k] ?? '').toLowerCase()}`)
      .join('|');
    if (seenAttributeSignatures.has(attrSignature)) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `Duplicate variant attribute combination detected for "${variantSku}".`,
        [{ field: `variants[${i}].attributes`, message: 'Combination already exists' }],
      );
    }
    seenAttributeSignatures.add(attrSignature);

    let priceOverride: number | null = null;
    if (
      item['priceOverride'] !== undefined &&
      item['priceOverride'] !== null &&
      item['priceOverride'] !== ''
    ) {
      priceOverride = asFiniteNumber(
        item['priceOverride'],
        `variants[${i}].priceOverride`,
        1,
        10_000_000,
      );
    }
    let mrpOverride: number | null = null;
    if (
      item['mrpOverride'] !== undefined &&
      item['mrpOverride'] !== null &&
      item['mrpOverride'] !== ''
    ) {
      mrpOverride = asFiniteNumber(
        item['mrpOverride'],
        `variants[${i}].mrpOverride`,
        1,
        10_000_000,
      );
    }
    const effectiveMrp = mrpOverride ?? parentMrp;
    if (priceOverride !== null && priceOverride > effectiveMrp) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `Variant "${variantSku}" selling price override cannot exceed effective MRP.`,
        [{ field: `variants[${i}].priceOverride`, message: 'Must be <= MRP' }],
      );
    }

    const stockQuantity = Math.floor(
      asFiniteNumber(item['stockQuantity'], `variants[${i}].stockQuantity`, 0, 1_000_000, 0),
    );
    const availabilityRaw = asOptionalText(item['availability'], 24) as ProductAvailability;
    const availability: ProductAvailability = PRODUCT_ADMIN_ALLOWED_AVAILABILITIES.includes(
      availabilityRaw,
    )
      ? stockQuantity === 0
        ? 'out_of_stock'
        : availabilityRaw
      : stockQuantity === 0
        ? 'out_of_stock'
        : 'in_stock';

    variants.push({
      variantName:
        asOptionalText(item['variantName'], 120) || Object.values(cleanAttrs).join(' / '),
      variantSku,
      attributes: cleanAttrs,
      priceOverride,
      mrpOverride,
      images: [],
      inventoryId:
        asOptionalText(item['inventoryId'], 64) || `INV-${parentProductId}-${variantSku}`,
      stockQuantity,
      availability,
      isActive: asBoolean(item['isActive'], true),
    });
  }

  return variants;
}

export function parseAdminProductWritePayload(
  rawBody: unknown,
  options: { readonly allowCostPrice: boolean; readonly isCreate: boolean },
): AdminProductWritePayload {
  const body = asRecord(rawBody);

  const name = requireText(body['name'], 'name', 2, 200);
  const rawSlug = asOptionalText(body['slug'], 140);
  const slug = (rawSlug ? rawSlug.toLowerCase() : slugifyProductName(name)).trim();
  if (!SLUG_REGEX.test(slug)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid product slug format.', [
      { field: 'slug', message: 'Lowercase letters, numbers, and hyphens only' },
    ]);
  }

  const sku = requireText(body['sku'], 'sku', 2, 64).toUpperCase();
  if (!SKU_REGEX.test(sku)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid product SKU format.', [
      { field: 'sku', message: 'Must use A-Z, 0-9, underscore or hyphen only' },
    ]);
  }

  const shortDescription = requireText(body['shortDescription'], 'shortDescription', 10, 400);
  const fullDescription = requireText(body['fullDescription'], 'fullDescription', 20, 5000);

  const productTypeRaw = asOptionalText(body['productType'], 20) || 'physical';
  if (!PRODUCT_ADMIN_ALLOWED_TYPES.includes(productTypeRaw as ProductType)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid productType.');
  }
  const productType = productTypeRaw as ProductType;

  const categoryId = requireObjectId(body['categoryId'] ?? body['category'], 'categoryId');
  const rawSub = body['subcategoryId'] ?? body['subcategory'];
  const subcategoryId = rawSub ? requireObjectId(rawSub, 'subcategoryId') : null;
  const brandId = requireObjectId(body['brandId'] ?? body['brand'], 'brandId');

  const manufacturerRaw = asRecord(body['manufacturer'] ?? {}, 'manufacturer');
  const pricingRaw = asRecord(body['pricing'], 'pricing');
  const originalPrice = asFiniteNumber(
    pricingRaw['originalPrice'],
    'pricing.originalPrice',
    1,
    10_000_000,
  );
  const sellingPriceRaw =
    pricingRaw['sellingPrice'] !== undefined && pricingRaw['sellingPrice'] !== ''
      ? asFiniteNumber(pricingRaw['sellingPrice'], 'pricing.sellingPrice', 1, 10_000_000)
      : undefined;

  const discountTypeRaw = asOptionalText(pricingRaw['discountType'], 20) || 'none';
  const discountType: 'percentage' | 'fixed' | 'none' =
    discountTypeRaw === 'percentage' || discountTypeRaw === 'fixed' ? discountTypeRaw : 'none';
  const discountValue = asFiniteNumber(
    pricingRaw['discountValue'],
    'pricing.discountValue',
    0,
    10_000_000,
    0,
  );

  const costPrice =
    options.allowCostPrice &&
    pricingRaw['costPrice'] !== undefined &&
    pricingRaw['costPrice'] !== null &&
    pricingRaw['costPrice'] !== ''
      ? asFiniteNumber(pricingRaw['costPrice'], 'pricing.costPrice', 0, 10_000_000)
      : undefined;
  const minimumSellingPrice =
    options.allowCostPrice &&
    pricingRaw['minimumSellingPrice'] !== undefined &&
    pricingRaw['minimumSellingPrice'] !== null &&
    pricingRaw['minimumSellingPrice'] !== ''
      ? asFiniteNumber(
          pricingRaw['minimumSellingPrice'],
          'pricing.minimumSellingPrice',
          0,
          10_000_000,
        )
      : undefined;

  const resolvedPrice = computeAuthoritativePricing({
    originalPrice,
    sellingPrice: sellingPriceRaw,
    discountType,
    discountValue,
    minimumSellingPrice,
  });

  const currencyRaw = (asOptionalText(pricingRaw['currency'], 6) || 'INR').toUpperCase();
  if (!(PRODUCT_ADMIN_SUPPORTED_CURRENCIES as readonly string[]).includes(currencyRaw)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, `Unsupported currency "${currencyRaw}".`, [
      {
        field: 'pricing.currency',
        message: `Supported currencies: ${PRODUCT_ADMIN_SUPPORTED_CURRENCIES.join(', ')}`,
      },
    ]);
  }

  const taxPercentage = asFiniteNumber(
    pricingRaw['taxPercentage'],
    'pricing.taxPercentage',
    0,
    50,
    18,
  );
  const taxInclusive = asBoolean(pricingRaw['taxInclusive'], true);

  const stockCount =
    body['stockCount'] !== undefined && body['stockCount'] !== ''
      ? Math.floor(asFiniteNumber(body['stockCount'], 'stockCount', 0, 1_000_000, 0))
      : options.isCreate
        ? 0
        : undefined;

  const availRaw = asOptionalText(body['availability'], 24) as ProductAvailability;
  const availability: ProductAvailability | undefined =
    PRODUCT_ADMIN_ALLOWED_AVAILABILITIES.includes(availRaw)
      ? availRaw
      : stockCount !== undefined
        ? stockCount === 0
          ? 'out_of_stock'
          : stockCount <= 5
            ? 'limited_stock'
            : 'in_stock'
        : undefined;

  const dimensionsRaw = asRecord(body['dimensions'] ?? {}, 'dimensions');
  const shippingRaw = asRecord(body['shippingInfo'] ?? {}, 'shippingInfo');
  const shippingClassRaw = asOptionalText(shippingRaw['shippingClass'], 20) || 'standard';
  const shippingClass = (PRODUCT_ADMIN_ALLOWED_SHIPPING_CLASSES as readonly string[]).includes(
    shippingClassRaw,
  )
    ? (shippingClassRaw as 'standard' | 'express' | 'heavy' | 'digital')
    : 'standard';

  const returnRaw = asRecord(body['returnPolicy'] ?? {}, 'returnPolicy');
  const returnEligible = asBoolean(returnRaw['returnEligible'], true);
  const returnWindowDays = returnEligible
    ? Math.floor(
        asFiniteNumber(
          returnRaw['returnWindowDays'],
          'returnPolicy.returnWindowDays',
          0,
          PRODUCT_ADMIN_RETURN_MAX_WINDOW_DAYS,
          14,
        ),
      )
    : 0;
  const replacementEligible = asBoolean(returnRaw['replacementEligible'], true);
  const replacementWindowDays = replacementEligible
    ? Math.floor(
        asFiniteNumber(
          returnRaw['replacementWindowDays'],
          'returnPolicy.replacementWindowDays',
          0,
          PRODUCT_ADMIN_REPLACEMENT_MAX_WINDOW_DAYS,
          7,
        ),
      )
    : 0;

  const conditionRaw = asOptionalText(body['condition'], 20) || 'new';
  const condition: ProductCondition = PRODUCT_ADMIN_ALLOWED_CONDITIONS.includes(
    conditionRaw as ProductCondition,
  )
    ? (conditionRaw as ProductCondition)
    : 'new';

  const statusRaw = asOptionalText(body['status'], 24) || 'draft';
  if (!PRODUCT_ADMIN_ALLOWED_STATUSES.includes(statusRaw as ProductStatus)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, `Invalid product status "${statusRaw}".`);
  }
  const pubRaw = asOptionalText(body['publicationStatus'], 24) || 'unpublished';
  if (!PRODUCT_ADMIN_ALLOWED_PUBLICATION_STATUSES.includes(pubRaw as ProductPublicationStatus)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, `Invalid publicationStatus "${pubRaw}".`);
  }

  const seoRaw = asRecord(body['seo'] ?? {}, 'seo');
  const seoTitle = asOptionalText(seoRaw['title'], 160) || `${name} | Buy Online`;
  const seoDescription = asOptionalText(seoRaw['description'], 320) || shortDescription;
  const seoCanonical = asOptionalText(seoRaw['canonicalUrl'], 260);
  const seoOgImage = asOptionalText(seoRaw['ogImage'], 300);

  let mainImage: ProductImageAsset | undefined;
  if (body['mainImage'] && typeof body['mainImage'] === 'object') {
    const imgObj = asRecord(body['mainImage'], 'mainImage');
    const url = asOptionalText(imgObj['url'], 400);
    if (url) {
      mainImage = {
        id: asOptionalText(imgObj['id'], 64) || 'img-primary',
        url,
        publicId: asOptionalText(imgObj['publicId'], 120) || 'img-primary',
        alt: asOptionalText(imgObj['alt'], 180) || name,
        caption: asOptionalText(imgObj['caption'], 200),
        storageKey: asOptionalText(imgObj['storageKey'], 220) || undefined,
        storageProvider:
          imgObj['storageProvider'] === 's3' || imgObj['storageProvider'] === 'cloudinary'
            ? imgObj['storageProvider']
            : 'local-dev',
        width: Math.max(1, Number(imgObj['width'] ?? 800) || 800),
        height: Math.max(1, Number(imgObj['height'] ?? 800) || 800),
        order: 0,
      };
    }
  }

  return {
    name,
    slug,
    sku,
    shortDescription,
    fullDescription,
    productType,
    categoryId,
    subcategoryId,
    brandId,
    modelNumber: asOptionalText(body['modelNumber'], 80),
    barcode: asOptionalText(body['barcode'], 80),
    countryOfOrigin: asOptionalText(body['countryOfOrigin'], 80) || 'India',
    manufacturer: {
      name: asOptionalText(manufacturerRaw['name'], 120),
      contactDetails: asOptionalText(manufacturerRaw['contactDetails'], 240),
    },
    packageContents: normalizeStringArray(body['packageContents'], 30, 120),
    tags: normalizeStringArray(body['tags'], 30, 60),
    searchKeywords: normalizeStringArray(body['searchKeywords'], 30, 80),
    pricing: {
      originalPrice: resolvedPrice.originalPrice,
      sellingPrice: resolvedPrice.sellingPrice,
      discountType: resolvedPrice.discountType,
      discountValue: resolvedPrice.discountValue,
      taxPercentage,
      taxInclusive,
      currency: currencyRaw,
      ...(costPrice !== undefined ? { costPrice } : {}),
      ...(minimumSellingPrice !== undefined ? { minimumSellingPrice } : {}),
    },
    stockCount,
    availability,
    specifications: parseSpecifications(body['specifications']),
    variants: parseVariants(body['variants'], resolvedPrice.originalPrice),
    dimensions: {
      lengthCm:
        dimensionsRaw['lengthCm'] !== undefined && dimensionsRaw['lengthCm'] !== ''
          ? asFiniteNumber(dimensionsRaw['lengthCm'], 'dimensions.lengthCm', 0, 1000)
          : undefined,
      widthCm:
        dimensionsRaw['widthCm'] !== undefined && dimensionsRaw['widthCm'] !== ''
          ? asFiniteNumber(dimensionsRaw['widthCm'], 'dimensions.widthCm', 0, 1000)
          : undefined,
      heightCm:
        dimensionsRaw['heightCm'] !== undefined && dimensionsRaw['heightCm'] !== ''
          ? asFiniteNumber(dimensionsRaw['heightCm'], 'dimensions.heightCm', 0, 1000)
          : undefined,
      weightGrams:
        dimensionsRaw['weightGrams'] !== undefined && dimensionsRaw['weightGrams'] !== ''
          ? asFiniteNumber(dimensionsRaw['weightGrams'], 'dimensions.weightGrams', 0, 500_000)
          : undefined,
    },
    shippingInfo: {
      freeShippingEligible: asBoolean(shippingRaw['freeShippingEligible'], true),
      estimatedDispatchDays: Math.floor(
        asFiniteNumber(
          shippingRaw['estimatedDispatchDays'],
          'shippingInfo.estimatedDispatchDays',
          0,
          60,
          2,
        ),
      ),
      shippingWeightGrams:
        shippingRaw['shippingWeightGrams'] !== undefined &&
        shippingRaw['shippingWeightGrams'] !== ''
          ? asFiniteNumber(
              shippingRaw['shippingWeightGrams'],
              'shippingInfo.shippingWeightGrams',
              0,
              500_000,
            )
          : undefined,
      shippingClass,
      isFragile: asBoolean(shippingRaw['isFragile'], false),
      requiresShipping:
        productType === 'digital' ? false : asBoolean(shippingRaw['requiresShipping'], true),
    },
    warrantyDetails: asOptionalText(body['warrantyDetails'], 300) || '1 Year Manufacturer Warranty',
    warrantyDuration: asOptionalText(body['warrantyDuration'], 80) || '1 Year',
    returnPolicy: {
      returnEligible,
      returnWindowDays,
      replacementEligible,
      replacementWindowDays,
    },
    returnPolicyDescription: asOptionalText(body['returnPolicyDescription'], 400),
    safetyInfo: asOptionalText(body['safetyInfo'], 500),
    condition,
    seo: {
      title: seoTitle,
      description: seoDescription,
      canonicalUrl: seoCanonical || `/products/${slug}`,
      ogImage: seoOgImage,
    },
    status: statusRaw as ProductStatus,
    publicationStatus: pubRaw as ProductPublicationStatus,
    isFeatured: asBoolean(body['isFeatured'], false),
    isNewArrival: asBoolean(body['isNewArrival'], false),
    isBestSeller: false, // Server policy governs bestseller flag; ordinary creation cannot forge sales history
    isTrending: asBoolean(body['isTrending'], false),
    isRecommended: asBoolean(body['isRecommended'], false),
    showOnHomepage: asBoolean(body['showOnHomepage'], true),
    displayPriority: Math.floor(
      asFiniteNumber(body['displayPriority'], 'displayPriority', -1000, 10000, 0),
    ),
    badge: asOptionalText(body['badge'], 40) || null,
    mainImage,
  };
}

export function parseAdminProductListQuery(query: Record<string, unknown>): AdminProductListQuery {
  const page = Math.floor(asFiniteNumber(query['page'], 'page', 1, 1000, 1));
  const limit = Math.floor(asFiniteNumber(query['limit'], 'limit', 1, 50, 20));
  const sortRaw = asOptionalText(query['sort'], 24) || 'newest';
  if (!ALLOWED_SORTS.includes(sortRaw as AdminProductSortOption)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, `Invalid sort option "${sortRaw}".`);
  }

  const statusRaw = asOptionalText(query['status'], 24);
  if (statusRaw && !PRODUCT_ADMIN_ALLOWED_STATUSES.includes(statusRaw as ProductStatus)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, `Invalid status filter "${statusRaw}".`);
  }

  const pubRaw = asOptionalText(query['publicationStatus'], 24);
  if (
    pubRaw &&
    !PRODUCT_ADMIN_ALLOWED_PUBLICATION_STATUSES.includes(pubRaw as ProductPublicationStatus)
  ) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, `Invalid publicationStatus filter "${pubRaw}".`);
  }

  const availRaw = asOptionalText(query['availability'], 24);
  if (availRaw && !PRODUCT_ADMIN_ALLOWED_AVAILABILITIES.includes(availRaw as ProductAvailability)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, `Invalid availability filter "${availRaw}".`);
  }

  const categoryId = query['categoryId']
    ? requireObjectId(query['categoryId'], 'categoryId')
    : undefined;
  const brandId = query['brandId'] ? requireObjectId(query['brandId'], 'brandId') : undefined;

  const minPrice =
    query['minPrice'] !== undefined && query['minPrice'] !== ''
      ? asFiniteNumber(query['minPrice'], 'minPrice', 0, 10_000_000)
      : undefined;
  const maxPrice =
    query['maxPrice'] !== undefined && query['maxPrice'] !== ''
      ? asFiniteNumber(query['maxPrice'], 'maxPrice', 0, 10_000_000)
      : undefined;
  if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, '"minPrice" cannot exceed "maxPrice".');
  }

  let createdFrom: Date | undefined;
  if (query['createdFrom']) {
    createdFrom = new Date(asOptionalText(query['createdFrom'], 40));
    if (Number.isNaN(createdFrom.getTime())) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid "createdFrom" date.');
    }
  }
  let createdTo: Date | undefined;
  if (query['createdTo']) {
    createdTo = new Date(asOptionalText(query['createdTo'], 40));
    if (Number.isNaN(createdTo.getTime())) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid "createdTo" date.');
    }
  }

  return {
    page,
    limit,
    skip: (page - 1) * limit,
    sort: sortRaw as AdminProductSortOption,
    search: asOptionalText(query['search'], 80) || undefined,
    categoryId,
    brandId,
    status: (statusRaw || undefined) as ProductStatus | undefined,
    publicationStatus: (pubRaw || undefined) as ProductPublicationStatus | undefined,
    availability: (availRaw || undefined) as ProductAvailability | undefined,
    minPrice,
    maxPrice,
    createdFrom,
    createdTo,
  };
}

export function parseStatusActionBody(rawBody: unknown): AdminProductStatusAction {
  const body = asRecord(rawBody);
  const action = asOptionalText(body['action'], 20);
  if (
    action !== 'publish' &&
    action !== 'unpublish' &&
    action !== 'archive' &&
    action !== 'draft' &&
    action !== 'activate'
  ) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid product status action.', [
      { field: 'action', message: 'Expected publish, unpublish, archive, draft, or activate' },
    ]);
  }
  return action;
}

export function parseDuplicateBody(rawBody: unknown): DuplicateProductInput {
  const body = rawBody ? asRecord(rawBody) : {};
  const skuRaw = asOptionalText(body['sku'], 64).toUpperCase();
  if (skuRaw && !SKU_REGEX.test(skuRaw)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid SKU format for duplicate product.');
  }
  const slugRaw = asOptionalText(body['slug'], 140).toLowerCase();
  if (slugRaw && !SLUG_REGEX.test(slugRaw)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid slug format for duplicate product.');
  }
  return {
    sku: skuRaw || undefined,
    slug: slugRaw || undefined,
    name: asOptionalText(body['name'], 200) || undefined,
    copyImages: asBoolean(body['copyImages'], true),
  };
}

export function parseBulkActionBody(rawBody: unknown): BulkProductActionInput {
  const body = asRecord(rawBody);
  if (!Array.isArray(body['productIds']) || body['productIds'].length === 0) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'productIds must be a non-empty array.');
  }
  if (body['productIds'].length > PRODUCT_ADMIN_MAX_BULK_IDS) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `Bulk operations are limited to ${PRODUCT_ADMIN_MAX_BULK_IDS} products at a time.`,
    );
  }
  const productIds = Array.from(
    new Set(body['productIds'].map((id, idx) => requireObjectId(id, `productIds[${idx}]`))),
  );
  const action = asOptionalText(body['action'], 20);
  if (
    action !== 'publish' &&
    action !== 'unpublish' &&
    action !== 'archive' &&
    action !== 'delete'
  ) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, `Unsupported bulk action "${action}".`);
  }
  return { productIds, action };
}
