import { paiseToRupees, resolveEffectiveTaxBps, SHIPPING_RULES } from '../config/cart-rules.config';
import type { ICartDocument } from '../models/cart.model';
import type { LeanCartProductRecord } from '../repositories/cart.repository';
import {
  promotionEngineService,
  type CustomerEligibilityContext,
} from '../../promotions/services/promotion-engine.service';
import type {
  CartItemDto,
  CartItemStatus,
  CartOwnerType,
  CartResponseData,
  CartSummaryDto,
  CartWarningDto,
} from '../types/cart.types';
import { CartValidationService } from './cart-validation.service';

export interface ShippingOverrideInput {
  readonly shippingChargePaise: number;
  readonly shippingRuleDescription: string;
}

export interface PricedCartEvaluation {
  readonly responseData: CartResponseData;
  readonly blockingIssues: readonly string[];
  readonly mutatedStoredQuantities: boolean;
}

export class CartPricingService {
  constructor(
    private readonly validationService: CartValidationService = new CartValidationService(),
  ) {}

  public evaluateCart(
    cart: ICartDocument | null,
    ownerType: CartOwnerType,
    productsById: Map<string, LeanCartProductRecord>,
    extraWarnings: readonly CartWarningDto[] = [],
    shippingOverride?: ShippingOverrideInput,
  ): PricedCartEvaluation {
    if (!cart || cart.items.length === 0) {
      return {
        responseData: {
          cartId: cart ? cart._id.toString() : null,
          ownerType,
          currency: 'INR',
          items: [],
          summary: this.emptySummary(),
          warnings: extraWarnings,
          expiresAt: cart?.expiresAt ? cart.expiresAt.toISOString() : null,
          updatedAt: cart?.updatedAt ? cart.updatedAt.toISOString() : new Date().toISOString(),
        },
        blockingIssues: [],
        mutatedStoredQuantities: false,
      };
    }

    const items: CartItemDto[] = [];
    const warnings: CartWarningDto[] = [...extraWarnings];
    const blockingIssues: string[] = [];
    let mutatedStoredQuantities = false;

    let totalUnits = 0;
    let totalLineUnits = 0;
    let unavailableItemCount = 0;
    let subtotalPaise = 0;
    let productDiscountPaise = 0;
    let netMerchandisePaise = 0;
    let taxableAmountPaise = 0;
    let taxIncludedInPricesPaise = 0;
    let exclusiveTaxPaise = 0;
    let inclusiveCount = 0;
    let exclusiveCount = 0;

    let anyPhysicalItem = false;
    let allValidPhysicalFreeShipping = true;

    for (const subdoc of cart.items) {
      const productId = subdoc.product.toString();
      const itemId = subdoc._id.toString();
      const product = productsById.get(productId);

      totalLineUnits += subdoc.quantity;

      if (!product) {
        unavailableItemCount += 1;
        const reason = 'This product has been removed or discontinued from the catalog.';
        warnings.push({
          type: 'item_unavailable',
          productId,
          itemId,
          message: reason,
        });
        blockingIssues.push(reason);

        items.push({
          itemId,
          productId,
          productSlug: '',
          name: 'Unavailable Product',
          brandName: 'Unavailable',
          categoryName: 'Catalog',
          categorySlug: '',
          imageUrl: '/images/products/headphones.svg',
          sku: 'UNAVAILABLE',
          variantId: subdoc.variantId,
          variantAttributes: {},
          quantity: subdoc.quantity,
          maxAllowedQuantity: 0,
          availableStock: 0,
          currency: 'INR',
          unitSellingPricePaise: subdoc.priceSnapshotPaise,
          unitSellingPrice: paiseToRupees(subdoc.priceSnapshotPaise),
          unitOriginalPricePaise: subdoc.priceSnapshotPaise,
          unitOriginalPrice: paiseToRupees(subdoc.priceSnapshotPaise),
          discountPercentage: 0,
          lineSubtotalPaise: 0,
          lineSubtotal: 0,
          lineOriginalSubtotalPaise: 0,
          lineOriginalSubtotal: 0,
          lineDiscountPaise: 0,
          lineDiscount: 0,
          taxRateBps: 0,
          taxPercentage: 0,
          taxInclusive: true,
          lineTaxPaise: 0,
          lineTax: 0,
          availability: 'unavailable',
          itemStatus: 'unavailable',
          isAvailable: false,
          unavailableReason: reason,
          priceChanged: null,
          stockAdjusted: null,
          addedAt: subdoc.addedAt.toISOString(),
          updatedAt: subdoc.updatedAt.toISOString(),
        });
        continue;
      }

      const resolved = this.validationService.resolveProductState(product, subdoc.variantId);
      let effectiveQuantity = subdoc.quantity;
      let stockAdjusted: CartItemDto['stockAdjusted'] = null;
      let isAvailable = resolved.isPublishedAndActive && resolved.availableStock > 0;
      let unavailableReason = resolved.unavailableReason;
      let itemStatus: CartItemStatus;

      if (!resolved.isPublishedAndActive) {
        isAvailable = false;
        itemStatus = 'unavailable';
      } else if (resolved.availableStock <= 0) {
        isAvailable = false;
        itemStatus = 'out_of_stock';
        unavailableReason = `"${product.name}" is currently out of stock.`;
      } else {
        if (subdoc.quantity > resolved.maxAllowedQuantity) {
          const prevQty = subdoc.quantity;
          effectiveQuantity = resolved.maxAllowedQuantity;
          subdoc.quantity = effectiveQuantity;
          subdoc.updatedAt = new Date();
          mutatedStoredQuantities = true;

          const reason = `Quantity for "${product.name}" adjusted from ${prevQty} to ${effectiveQuantity} based on current available stock.`;
          stockAdjusted = {
            previousQuantity: prevQty,
            adjustedQuantity: effectiveQuantity,
            reason,
          };
          warnings.push({
            type: 'stock_adjusted',
            productId,
            itemId,
            message: reason,
          });
        }

        if (resolved.availableStock <= 5 || product.availability === 'limited_stock') {
          itemStatus = 'low_stock';
        } else {
          itemStatus = 'available';
        }
      }

      let priceChanged: CartItemDto['priceChanged'] = null;
      if (isAvailable && subdoc.priceSnapshotPaise !== resolved.unitSellingPricePaise) {
        const direction =
          resolved.unitSellingPricePaise > subdoc.priceSnapshotPaise ? 'increased' : 'decreased';
        priceChanged = {
          previousUnitPricePaise: subdoc.priceSnapshotPaise,
          previousUnitPrice: paiseToRupees(subdoc.priceSnapshotPaise),
          currentUnitPricePaise: resolved.unitSellingPricePaise,
          currentUnitPrice: paiseToRupees(resolved.unitSellingPricePaise),
          direction,
        };
        warnings.push({
          type: 'price_changed',
          productId,
          itemId,
          message: `Price for "${product.name}" ${direction} from ₹${paiseToRupees(subdoc.priceSnapshotPaise)} to ₹${paiseToRupees(resolved.unitSellingPricePaise)}.`,
        });
      }

      const taxRateBps = resolveEffectiveTaxBps(
        product.pricing.taxPercentage,
        resolved.categorySlug,
      );
      const taxInclusive = product.pricing.taxInclusive !== false;

      let lineSubtotalPaise = 0;
      let lineOriginalSubtotalPaise = 0;
      let lineDiscountPaise = 0;
      let lineTaxPaise = 0;

      if (isAvailable) {
        totalUnits += effectiveQuantity;
        lineSubtotalPaise = resolved.unitSellingPricePaise * effectiveQuantity;
        lineOriginalSubtotalPaise = resolved.unitOriginalPricePaise * effectiveQuantity;
        lineDiscountPaise = Math.max(0, lineOriginalSubtotalPaise - lineSubtotalPaise);

        if (taxInclusive) {
          inclusiveCount += 1;
          // Exact integer reverse GST extraction: taxable = round(line * 10000 / (10000 + bps))
          const lineTaxableBasePaise =
            taxRateBps > 0
              ? Math.round((lineSubtotalPaise * 10_000) / (10_000 + taxRateBps))
              : lineSubtotalPaise;
          lineTaxPaise = Math.max(0, lineSubtotalPaise - lineTaxableBasePaise);
          taxableAmountPaise += lineTaxableBasePaise;
          taxIncludedInPricesPaise += lineTaxPaise;
        } else {
          exclusiveCount += 1;
          lineTaxPaise = Math.round((lineSubtotalPaise * taxRateBps) / 10_000);
          taxableAmountPaise += lineSubtotalPaise;
          exclusiveTaxPaise += lineTaxPaise;
        }

        subtotalPaise += lineOriginalSubtotalPaise;
        productDiscountPaise += lineDiscountPaise;
        netMerchandisePaise += lineSubtotalPaise;

        if (product.productType !== 'digital') {
          anyPhysicalItem = true;
          if (!product.shippingInfo?.freeShippingEligible) {
            allValidPhysicalFreeShipping = false;
          }
        }
      } else {
        unavailableItemCount += 1;
        const issueMessage = unavailableReason ?? `"${product.name}" is unavailable.`;
        blockingIssues.push(issueMessage);
        warnings.push({
          type: 'item_unavailable',
          productId,
          itemId,
          message: issueMessage,
        });
      }

      items.push({
        itemId,
        productId,
        productSlug: product.slug,
        name: product.name,
        brandName: resolved.brandName,
        categoryName: resolved.categoryName,
        categorySlug: resolved.categorySlug,
        imageUrl: resolved.imageUrl,
        sku: resolved.sku,
        variantId: subdoc.variantId,
        variantAttributes: resolved.variantAttributes,
        quantity: effectiveQuantity,
        maxAllowedQuantity: resolved.maxAllowedQuantity,
        availableStock: resolved.availableStock,
        currency: 'INR',
        unitSellingPricePaise: resolved.unitSellingPricePaise,
        unitSellingPrice: paiseToRupees(resolved.unitSellingPricePaise),
        unitOriginalPricePaise: resolved.unitOriginalPricePaise,
        unitOriginalPrice: paiseToRupees(resolved.unitOriginalPricePaise),
        discountPercentage: resolved.discountPercentage,
        lineSubtotalPaise,
        lineSubtotal: paiseToRupees(lineSubtotalPaise),
        lineOriginalSubtotalPaise,
        lineOriginalSubtotal: paiseToRupees(lineOriginalSubtotalPaise),
        lineDiscountPaise,
        lineDiscount: paiseToRupees(lineDiscountPaise),
        taxRateBps,
        taxPercentage: Number((taxRateBps / 100).toFixed(2)),
        taxInclusive,
        lineTaxPaise,
        lineTax: paiseToRupees(lineTaxPaise),
        availability: isAvailable
          ? product.availability
          : itemStatus === 'out_of_stock'
            ? 'out_of_stock'
            : 'unavailable',
        itemStatus,
        isAvailable,
        unavailableReason,
        priceChanged,
        stockAdjusted,
        addedAt: subdoc.addedAt.toISOString(),
        updatedAt: subdoc.updatedAt.toISOString(),
      });
    }

    // Shipping charge rules (computed strictly in integer paise)
    let shippingChargePaise = 0;
    let shippingRuleDescription = 'No shipping charge for empty cart.';

    if (totalUnits > 0) {
      if (shippingOverride) {
        shippingChargePaise = Math.max(0, Math.trunc(shippingOverride.shippingChargePaise));
        shippingRuleDescription = shippingOverride.shippingRuleDescription;
      } else if (!anyPhysicalItem) {
        shippingChargePaise = 0;
        shippingRuleDescription = 'Digital delivery — free shipping.';
      } else if (
        allValidPhysicalFreeShipping ||
        netMerchandisePaise >= SHIPPING_RULES.FREE_SHIPPING_THRESHOLD_PAISE
      ) {
        shippingChargePaise = 0;
        shippingRuleDescription =
          netMerchandisePaise >= SHIPPING_RULES.FREE_SHIPPING_THRESHOLD_PAISE
            ? 'Free delivery unlocked on orders ₹999 or above.'
            : 'Free shipping included on selected items.';
      } else {
        shippingChargePaise = SHIPPING_RULES.STANDARD_SHIPPING_FEE_PAISE;
        shippingRuleDescription = 'Standard shipping applied below ₹999.';
      }
    }

    const amountToFreeShippingPaise =
      totalUnits > 0 && shippingChargePaise > 0
        ? Math.max(0, SHIPPING_RULES.FREE_SHIPPING_THRESHOLD_PAISE - netMerchandisePaise)
        : 0;

    const totalTaxPaise = taxIncludedInPricesPaise + exclusiveTaxPaise;
    const taxMode: CartSummaryDto['taxMode'] =
      exclusiveCount > 0 && inclusiveCount > 0
        ? 'mixed'
        : exclusiveCount > 0
          ? 'exclusive'
          : 'inclusive';

    const couponDiscountPaise = 0;
    const additionalChargesPaise = 0;
    const totalPayablePaise = Math.max(
      0,
      netMerchandisePaise -
        couponDiscountPaise +
        exclusiveTaxPaise +
        shippingChargePaise +
        additionalChargesPaise,
    );

    const summary: CartSummaryDto = {
      currency: 'INR',
      itemCount: totalUnits,
      totalLineUnits,
      distinctItemCount: items.length,
      unavailableItemCount,
      subtotalPaise,
      subtotal: paiseToRupees(subtotalPaise),
      productDiscountPaise,
      productDiscount: paiseToRupees(productDiscountPaise),
      netMerchandisePaise,
      netMerchandise: paiseToRupees(netMerchandisePaise),
      couponCode: null,
      couponDiscountPaise,
      couponDiscount: 0,
      couponPlaceholderNote: 'Enter a promo code to check eligibility.',
      automaticDiscountPaise: 0,
      automaticDiscount: 0,
      cartLevelDiscountPaise: 0,
      cartLevelDiscount: 0,
      shippingDiscountPaise: 0,
      shippingDiscount: 0,
      originalShippingChargePaise: shippingChargePaise,
      originalShippingCharge: paiseToRupees(shippingChargePaise),
      appliedCoupons: [],
      appliedCampaigns: [],
      itemAllocations: [],
      taxMode,
      taxableAmountPaise,
      taxableAmount: paiseToRupees(taxableAmountPaise),
      taxIncludedInPricesPaise,
      taxIncludedInPrices: paiseToRupees(taxIncludedInPricesPaise),
      exclusiveTaxPaise,
      exclusiveTax: paiseToRupees(exclusiveTaxPaise),
      totalTaxPaise,
      totalTax: paiseToRupees(totalTaxPaise),
      shippingChargePaise,
      shippingCharge: paiseToRupees(shippingChargePaise),
      freeShippingThresholdPaise: SHIPPING_RULES.FREE_SHIPPING_THRESHOLD_PAISE,
      freeShippingThreshold: paiseToRupees(SHIPPING_RULES.FREE_SHIPPING_THRESHOLD_PAISE),
      amountToFreeShippingPaise,
      amountToFreeShipping: paiseToRupees(amountToFreeShippingPaise),
      shippingRuleDescription,
      additionalChargesPaise,
      additionalCharges: 0,
      additionalChargeLabel: null,
      totalPayablePaise,
      totalPayable: paiseToRupees(totalPayablePaise),
    };

    return {
      responseData: {
        cartId: cart._id.toString(),
        ownerType,
        currency: 'INR',
        items,
        summary,
        warnings,
        expiresAt: cart.expiresAt ? cart.expiresAt.toISOString() : null,
        updatedAt: cart.updatedAt.toISOString(),
      },
      blockingIssues,
      mutatedStoredQuantities,
    };
  }

  public async evaluateCartWithPromotions(
    cart: ICartDocument | null,
    ownerType: CartOwnerType,
    productsById: Map<string, LeanCartProductRecord>,
    options: {
      readonly extraWarnings?: readonly CartWarningDto[];
      readonly shippingOverride?: ShippingOverrideInput;
      readonly customerCtx?: CustomerEligibilityContext;
      readonly couponCodesOverride?: readonly string[];
      readonly strictCouponValidation?: boolean;
      readonly excludeCheckoutSessionIdFromUsage?: string;
    } = {},
  ): Promise<PricedCartEvaluation> {
    const baseEval = this.evaluateCart(
      cart,
      ownerType,
      productsById,
      options.extraWarnings ?? [],
      options.shippingOverride,
    );

    if (!cart || baseEval.responseData.summary.itemCount <= 0) {
      return baseEval;
    }

    const lines = promotionEngineService.extractEvaluableLinesFromCart(cart, productsById);
    if (lines.length === 0) {
      return baseEval;
    }

    const customerCtx =
      options.customerCtx ?? (await promotionEngineService.buildCustomerEligibilityContext(null));
    const requestedCodes = options.couponCodesOverride ?? cart.appliedCouponCodes ?? [];

    const promo = await promotionEngineService.evaluatePricingWithPromotions({
      lines,
      couponCodes: requestedCodes,
      baseShippingChargePaise: baseEval.responseData.summary.shippingChargePaise,
      customerCtx,
      strictCouponValidation: options.strictCouponValidation,
      excludeCheckoutSessionIdFromUsage: options.excludeCheckoutSessionIdFromUsage,
    });

    const mergedWarnings: CartWarningDto[] = [
      ...baseEval.responseData.warnings,
      ...promo.warnings.map((message) => ({ type: 'merge_note' as const, message })),
    ];

    const freeShipWaived =
      promo.shippingDiscountPaise > 0 && promo.effectiveShippingChargePaise === 0;
    const baseSummary = baseEval.responseData.summary;

    const updatedSummary: CartSummaryDto = {
      ...baseSummary,
      couponCode: promo.appliedCoupons.map((c) => c.code).join(', ') || null,
      couponDiscountPaise: promo.couponDiscountPaise,
      couponDiscount: paiseToRupees(promo.couponDiscountPaise),
      couponPlaceholderNote:
        promo.appliedCoupons.length > 0
          ? `${promo.appliedCoupons.map((c) => c.code).join(', ')} applied`
          : promo.appliedCampaigns.length > 0
            ? 'Automatic promotional offer applied'
            : 'Enter a promo code to save on eligible items',
      automaticDiscountPaise: promo.automaticPromotionDiscountPaise,
      automaticDiscount: paiseToRupees(promo.automaticPromotionDiscountPaise),
      cartLevelDiscountPaise: promo.cartLevelDiscountPaise,
      cartLevelDiscount: paiseToRupees(promo.cartLevelDiscountPaise),
      shippingDiscountPaise: promo.shippingDiscountPaise,
      shippingDiscount: paiseToRupees(promo.shippingDiscountPaise),
      originalShippingChargePaise: promo.originalShippingChargePaise,
      originalShippingCharge: paiseToRupees(promo.originalShippingChargePaise),
      shippingChargePaise: promo.effectiveShippingChargePaise,
      shippingCharge: paiseToRupees(promo.effectiveShippingChargePaise),
      shippingRuleDescription: freeShipWaived
        ? 'Free delivery applied by promotional offer.'
        : baseSummary.shippingRuleDescription,
      appliedCoupons: promo.appliedCoupons,
      appliedCampaigns: promo.appliedCampaigns,
      itemAllocations: promo.itemAllocations,
      taxableAmountPaise: promo.taxableAmountPaise,
      taxableAmount: paiseToRupees(promo.taxableAmountPaise),
      taxIncludedInPricesPaise: promo.taxIncludedInPricesPaise,
      taxIncludedInPrices: paiseToRupees(promo.taxIncludedInPricesPaise),
      exclusiveTaxPaise: promo.exclusiveTaxPaise,
      exclusiveTax: paiseToRupees(promo.exclusiveTaxPaise),
      totalTaxPaise: promo.totalTaxPaise,
      totalTax: paiseToRupees(promo.totalTaxPaise),
      totalPayablePaise: promo.finalPayablePaise,
      totalPayable: paiseToRupees(promo.finalPayablePaise),
    };

    return {
      responseData: {
        ...baseEval.responseData,
        summary: updatedSummary,
        warnings: mergedWarnings,
      },
      blockingIssues: baseEval.blockingIssues,
      mutatedStoredQuantities: baseEval.mutatedStoredQuantities,
    };
  }

  private emptySummary(): CartSummaryDto {
    return {
      currency: 'INR',
      itemCount: 0,
      totalLineUnits: 0,
      distinctItemCount: 0,
      unavailableItemCount: 0,
      subtotalPaise: 0,
      subtotal: 0,
      productDiscountPaise: 0,
      productDiscount: 0,
      netMerchandisePaise: 0,
      netMerchandise: 0,
      couponCode: null,
      couponDiscountPaise: 0,
      couponDiscount: 0,
      couponPlaceholderNote: 'Enter a promo code to save on eligible items',
      automaticDiscountPaise: 0,
      automaticDiscount: 0,
      cartLevelDiscountPaise: 0,
      cartLevelDiscount: 0,
      shippingDiscountPaise: 0,
      shippingDiscount: 0,
      originalShippingChargePaise: 0,
      originalShippingCharge: 0,
      appliedCoupons: [],
      appliedCampaigns: [],
      itemAllocations: [],
      taxMode: 'inclusive',
      taxableAmountPaise: 0,
      taxableAmount: 0,
      taxIncludedInPricesPaise: 0,
      taxIncludedInPrices: 0,
      exclusiveTaxPaise: 0,
      exclusiveTax: 0,
      totalTaxPaise: 0,
      totalTax: 0,
      shippingChargePaise: 0,
      shippingCharge: 0,
      freeShippingThresholdPaise: SHIPPING_RULES.FREE_SHIPPING_THRESHOLD_PAISE,
      freeShippingThreshold: paiseToRupees(SHIPPING_RULES.FREE_SHIPPING_THRESHOLD_PAISE),
      amountToFreeShippingPaise: 0,
      amountToFreeShipping: 0,
      shippingRuleDescription: 'No shipping charge for empty cart.',
      additionalChargesPaise: 0,
      additionalCharges: 0,
      additionalChargeLabel: null,
      totalPayablePaise: 0,
      totalPayable: 0,
    };
  }
}

export const cartPricingService = new CartPricingService();
