import { paiseToRupees } from '../../cart/config/cart-rules.config';
import type { LeanCartProductRecord } from '../../cart/repositories/cart.repository';
import type { CartItemDto } from '../../cart/types/cart.types';
import {
  CHECKOUT_RULES,
  EXPRESS_EXCLUDED_POSTAL_PREFIXES,
  EXPRESS_RESTRICTED_PRODUCT_TAGS,
  SHIPPING_RULES,
  UNSERVICEABLE_POSTAL_CODES,
} from '../config/shipping-rules.config';
import type {
  CheckoutAddressSnapshotDto,
  ShippingMethodCode,
  ShippingMethodOptionDto,
} from '../types/checkout.types';

export interface ShippingEvaluationContext {
  readonly address: CheckoutAddressSnapshotDto | null;
  readonly items: readonly CartItemDto[];
  readonly productsById: Map<string, LeanCartProductRecord>;
  readonly netMerchandisePaise: number;
}

export interface ShippingEvaluationResult {
  readonly options: readonly ShippingMethodOptionDto[];
  readonly totalWeightGrams: number;
}

export class ShippingService {
  public evaluateOptions(ctx: ShippingEvaluationContext): ShippingEvaluationResult {
    const validItems = ctx.items.filter((i) => i.isAvailable);
    let totalWeightGrams = 0;
    let anyPhysicalItem = false;
    let allPhysicalFreeShipping = true;
    let hasExpressRestriction = false;

    for (const item of validItems) {
      const product = ctx.productsById.get(item.productId);
      if (!product) {
        continue;
      }

      if (product.productType !== 'digital') {
        anyPhysicalItem = true;
        const unitWeight =
          product.shippingInfo?.shippingWeightGrams ?? product.dimensions?.weightGrams ?? 500;
        totalWeightGrams += Math.max(0, Math.trunc(unitWeight)) * item.quantity;
        if (!product.shippingInfo?.freeShippingEligible) {
          allPhysicalFreeShipping = false;
        }
      }

      if (
        (product.tags ?? []).some((tag) => EXPRESS_RESTRICTED_PRODUCT_TAGS.has(tag.toLowerCase()))
      ) {
        hasExpressRestriction = true;
      }
    }

    const postal = ctx.address?.postalCode.trim().toUpperCase() ?? '';
    const country = ctx.address?.country.trim().toUpperCase() ?? 'IN';
    const isUnserviceable = postal.length > 0 && UNSERVICEABLE_POSTAL_CODES.has(postal);

    let weightSurchargePaise = 0;
    if (anyPhysicalItem && totalWeightGrams > CHECKOUT_RULES.WEIGHT_SURCHARGE_THRESHOLD_GRAMS) {
      const extraKg = Math.ceil(
        (totalWeightGrams - CHECKOUT_RULES.WEIGHT_SURCHARGE_THRESHOLD_GRAMS) / 1000,
      );
      weightSurchargePaise = extraKg * CHECKOUT_RULES.WEIGHT_SURCHARGE_PER_KG_PAISE;
    }

    // Standard shipping calculation
    let standardChargePaise = 0;
    let standardAvailable = true;
    let standardUnavailableReason: string | null = null;
    let standardDesc = 'Demo estimate only (3-5 business days) — not a live carrier commitment.';
    let standardWindow = 'Estimated 3–5 business days';

    if (isUnserviceable) {
      standardAvailable = false;
      standardUnavailableReason = `Delivery is currently unavailable at postal code ${postal}.`;
    } else if (!anyPhysicalItem) {
      standardChargePaise = 0;
      standardWindow = 'Instant / Digital Estimate';
      standardDesc = 'No physical shipping required for digital products (estimate).';
    } else if (country !== 'IN') {
      standardChargePaise = CHECKOUT_RULES.INTERNATIONAL_STANDARD_FEE_PAISE + weightSurchargePaise;
      standardWindow = 'Estimated 7–12 business days';
      standardDesc =
        'Configurable international shipping estimate based on destination country & weight.';
    } else {
      const baseFee =
        allPhysicalFreeShipping ||
        ctx.netMerchandisePaise >= SHIPPING_RULES.FREE_SHIPPING_THRESHOLD_PAISE
          ? 0
          : SHIPPING_RULES.STANDARD_SHIPPING_FEE_PAISE;
      standardChargePaise = baseFee + weightSurchargePaise;
      standardDesc =
        weightSurchargePaise > 0
          ? 'Estimated 3–5 business days (includes heavy parcel weight surcharge above 5 kg).'
          : baseFee === 0
            ? 'Free Standard Delivery (estimated 3–5 business days; demo shipping rule).'
            : 'Estimated 3–5 business days standard delivery (demo rate below ₹999).';
    }

    // Express shipping calculation
    let expressChargePaise = 0;
    let expressAvailable = true;
    let expressUnavailableReason: string | null = null;
    let expressDesc =
      'Priority dispatch demo estimate (1-2 business days) — not a guaranteed carrier SLA.';

    if (isUnserviceable) {
      expressAvailable = false;
      expressUnavailableReason = `Delivery is currently unavailable at postal code ${postal}.`;
    } else if (!anyPhysicalItem) {
      expressAvailable = false;
      expressUnavailableReason = 'Digital-only carts fulfill immediately via Standard delivery.';
    } else if (country !== 'IN') {
      expressAvailable = false;
      expressUnavailableReason =
        'Express demo shipping is available only for domestic India (IN) addresses.';
    } else if (EXPRESS_EXCLUDED_POSTAL_PREFIXES.some((prefix) => postal.startsWith(prefix))) {
      expressAvailable = false;
      expressUnavailableReason = `Express delivery is restricted for postal code ${postal}.`;
    } else if (hasExpressRestriction) {
      expressAvailable = false;
      expressUnavailableReason =
        'One or more items in your cart are ineligible for Express transit.';
    } else {
      const baseExpress =
        ctx.netMerchandisePaise >= CHECKOUT_RULES.EXPRESS_DISCOUNT_THRESHOLD_PAISE
          ? CHECKOUT_RULES.EXPRESS_DISCOUNTED_FEE_PAISE
          : CHECKOUT_RULES.EXPRESS_BASE_FEE_PAISE;
      expressChargePaise = baseExpress + weightSurchargePaise;
      if (weightSurchargePaise > 0) {
        expressDesc =
          'Priority demo estimate (1–2 business days), including heavy-parcel weight surcharge.';
      }
    }

    const options: ShippingMethodOptionDto[] = [
      {
        code: 'standard',
        name: 'Standard Delivery',
        estimatedDeliveryWindow: standardWindow,
        isEstimateOnly: true,
        description: standardDesc,
        chargePaise: standardChargePaise,
        charge: paiseToRupees(standardChargePaise),
        available: standardAvailable,
        unavailableReason: standardUnavailableReason,
      },
      {
        code: 'express',
        name: 'Express Delivery',
        estimatedDeliveryWindow: 'Estimated 1–2 business days',
        isEstimateOnly: true,
        description: expressDesc,
        chargePaise: expressChargePaise,
        charge: paiseToRupees(expressChargePaise),
        available: expressAvailable,
        unavailableReason: expressUnavailableReason,
      },
    ];

    return { options, totalWeightGrams };
  }

  public findOption(
    options: readonly ShippingMethodOptionDto[],
    method: ShippingMethodCode | null,
  ): ShippingMethodOptionDto | null {
    if (!method) {
      return null;
    }
    return options.find((opt) => opt.code === method) ?? null;
  }
}

export const shippingService = new ShippingService();
