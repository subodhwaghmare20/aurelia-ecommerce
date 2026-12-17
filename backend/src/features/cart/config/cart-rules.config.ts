export const CART_RULES = {
  CURRENCY: 'INR',
  MINOR_UNIT_DIVISOR: 100,
  MAX_QUANTITY_PER_ITEM: 10,
  MAX_DISTINCT_ITEMS: 50,
  GUEST_CART_TTL_MS: 30 * 24 * 60 * 60 * 1000,
  GUEST_CART_COOKIE_NAME: 'aurelia_guest_cart',
} as const;

/**
 * Category-level GST defaults expressed in basis points (100 bps = 1%).
 * Prepares category/product tax rules for Module 11 checkout compliance.
 */
export const CATEGORY_TAX_BPS_RULES: Readonly<Record<string, number>> = {
  electronics: 1800,
  mobiles: 1800,
  'home-kitchen': 1800,
  'beauty-personal-care': 1800,
  fashion: 1200,
  'sports-fitness': 1200,
  books: 0,
};

export const SHIPPING_RULES = {
  FREE_SHIPPING_THRESHOLD_PAISE: 99_900, // INR 999.00
  STANDARD_SHIPPING_FEE_PAISE: 4_900, // INR 49.00
} as const;

export function rupeesToPaise(amountInRupees: number): number {
  if (!Number.isFinite(amountInRupees) || amountInRupees <= 0) {
    return 0;
  }
  return Math.round(amountInRupees * CART_RULES.MINOR_UNIT_DIVISOR);
}

export function paiseToRupees(amountInPaise: number): number {
  const safeInt = Math.trunc(amountInPaise);
  return Number((safeInt / CART_RULES.MINOR_UNIT_DIVISOR).toFixed(2));
}

export function resolveEffectiveTaxBps(
  productTaxPercentage: number | undefined,
  categorySlug: string | undefined,
): number {
  const slugKey = (categorySlug ?? '').trim().toLowerCase();
  if (typeof productTaxPercentage === 'number' && Number.isFinite(productTaxPercentage)) {
    const clampedPercent = Math.min(100, Math.max(0, productTaxPercentage));
    return Math.round(clampedPercent * 100);
  }
  if (slugKey && slugKey in CATEGORY_TAX_BPS_RULES) {
    return CATEGORY_TAX_BPS_RULES[slugKey] ?? 1800;
  }
  return 1800;
}
