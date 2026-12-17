import { SHIPPING_RULES } from '../../cart/config/cart-rules.config';

export const CHECKOUT_RULES = {
  SESSION_TTL_MS: 30 * 60 * 1000, // 30 minutes active checkout window
  EXPRESS_BASE_FEE_PAISE: 14_900, // INR 149.00
  EXPRESS_DISCOUNTED_FEE_PAISE: 9_900, // INR 99.00 above INR 2,500
  EXPRESS_DISCOUNT_THRESHOLD_PAISE: 250_000,
  INTERNATIONAL_STANDARD_FEE_PAISE: 49_900, // INR 499.00 configurable demo estimate
  WEIGHT_SURCHARGE_THRESHOLD_GRAMS: 5_000, // 5 kg
  WEIGHT_SURCHARGE_PER_KG_PAISE: 2_500, // INR 25.00 per extra started kg
} as const;

/**
 * Demo serviceability configuration (estimates only; no live carrier API commitment).
 */
export const UNSERVICEABLE_POSTAL_CODES = new Set(['000000', '999999']);
export const EXPRESS_EXCLUDED_POSTAL_PREFIXES: readonly string[] = ['799'];
export const EXPRESS_RESTRICTED_PRODUCT_TAGS = new Set(['hazmat', 'oversized', 'no_express']);

export { SHIPPING_RULES };
