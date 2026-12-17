import type {
  ProductAvailability,
  ProductCondition,
  ProductPublicationStatus,
  ProductStatus,
  ProductType,
} from '../../../modules/products/types/product.types';

export const PRODUCT_ADMIN_RETURN_MAX_WINDOW_DAYS = 30;
export const PRODUCT_ADMIN_REPLACEMENT_MAX_WINDOW_DAYS = 30;
export const PRODUCT_ADMIN_SUPPORTED_CURRENCIES = ['INR'] as const;
export const PRODUCT_ADMIN_ALLOWED_TYPES: readonly ProductType[] = [
  'physical',
  'digital',
  'bundle',
];
export const PRODUCT_ADMIN_ALLOWED_STATUSES: readonly ProductStatus[] = [
  'active',
  'draft',
  'archived',
  'out_of_stock',
];
export const PRODUCT_ADMIN_ALLOWED_PUBLICATION_STATUSES: readonly ProductPublicationStatus[] = [
  'published',
  'scheduled',
  'unpublished',
];
export const PRODUCT_ADMIN_ALLOWED_AVAILABILITIES: readonly ProductAvailability[] = [
  'in_stock',
  'limited_stock',
  'out_of_stock',
];
export const PRODUCT_ADMIN_ALLOWED_CONDITIONS: readonly ProductCondition[] = [
  'new',
  'refurbished',
  'open_box',
];
export const PRODUCT_ADMIN_ALLOWED_SHIPPING_CLASSES = [
  'standard',
  'express',
  'heavy',
  'digital',
] as const;

export const DEFAULT_DRAFT_PLACEHOLDER_IMAGE_URL = '/images/products/placeholder-draft.svg';

export const PRODUCT_ADMIN_MAX_SPECIFICATIONS = 40;
export const PRODUCT_ADMIN_MAX_VARIANTS = 40;
export const PRODUCT_ADMIN_MAX_BULK_IDS = 50;
