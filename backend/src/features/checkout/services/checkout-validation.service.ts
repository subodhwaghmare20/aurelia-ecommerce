import type { IAddressDocument } from '../../addresses/models/address.model';
import { validatePostalCodeForCountry } from '../../addresses/validators/address.validator';
import type { ICartDocument } from '../../cart/models/cart.model';
import type { LeanCartProductRecord } from '../../cart/repositories/cart.repository';
import { CartPricingService } from '../../cart/services/cart-pricing.service';
import type { CartResponseData, CartWarningDto } from '../../cart/types/cart.types';
import { promotionEngineService } from '../../promotions/services/promotion-engine.service';
import type {
  CheckoutAddressSnapshotDto,
  ShippingMethodCode,
  ShippingMethodOptionDto,
} from '../types/checkout.types';
import { ShippingService } from './shipping.service';

export interface ComprehensiveCheckoutValidation {
  readonly valid: boolean;
  readonly blockingIssues: readonly string[];
  readonly warnings: readonly CartWarningDto[];
  readonly evaluatedCart: CartResponseData;
  readonly shippingOptions: readonly ShippingMethodOptionDto[];
  readonly selectedShippingOption: ShippingMethodOptionDto | null;
  readonly totalWeightGrams: number;
  readonly mutatedCartQuantities: boolean;
}

export class CheckoutValidationService {
  constructor(
    private readonly cartPricingService: CartPricingService = new CartPricingService(),
    private readonly shippingService: ShippingService = new ShippingService(),
  ) {}

  public buildAddressSnapshot(address: IAddressDocument): CheckoutAddressSnapshotDto {
    return {
      addressId: address._id.toString(),
      fullName: address.fullName,
      mobile: address.mobile,
      alternateMobile: address.alternateMobile,
      addressLine1: address.addressLine1,
      addressLine2: address.addressLine2,
      landmark: address.landmark,
      city: address.city,
      state: address.state,
      postalCode: address.postalCode,
      country: address.country,
      addressType: address.addressType,
    };
  }

  /**
   * Evaluates all Module 11 checkout validation rules:
   * cart presence, published product status, variant/quantity/stock checks, live pricing & tax,
   * address completeness, shipping method serviceability, and authoritative total calculation.
   * Never deducts inventory or reserves stock.
   */
  public evaluateCheckoutReadiness(input: {
    readonly cart: ICartDocument;
    readonly productsById: Map<string, LeanCartProductRecord>;
    readonly address: CheckoutAddressSnapshotDto | null;
    readonly addressStillExists: boolean;
    readonly shippingMethod: ShippingMethodCode | null;
  }): ComprehensiveCheckoutValidation {
    // First pass computes live merchandise net, item validation, discounts, taxes, and price warnings
    const baseEval = this.cartPricingService.evaluateCart(
      input.cart,
      'customer',
      input.productsById,
    );

    const shippingEval = this.shippingService.evaluateOptions({
      address: input.address,
      items: baseEval.responseData.items,
      productsById: input.productsById,
      netMerchandisePaise: baseEval.responseData.summary.netMerchandisePaise,
    });

    const selectedShippingOption = this.shippingService.findOption(
      shippingEval.options,
      input.shippingMethod,
    );

    // Second pass reuses CartPricingService cleanly with selected checkout shipping fee
    const pricedWithShipping = selectedShippingOption
      ? this.cartPricingService.evaluateCart(input.cart, 'customer', input.productsById, [], {
          shippingChargePaise: selectedShippingOption.chargePaise,
          shippingRuleDescription: selectedShippingOption.description,
        })
      : baseEval;

    const blockingIssues: string[] = [...pricedWithShipping.blockingIssues];

    if (pricedWithShipping.responseData.summary.itemCount <= 0) {
      blockingIssues.push('Your shopping cart has no purchasable items.');
    }

    if (!input.address || !input.addressStillExists) {
      blockingIssues.push('Please select a valid delivery address to continue.');
    } else {
      const postalErr = validatePostalCodeForCountry(
        input.address.postalCode,
        input.address.country,
      );
      if (postalErr) {
        blockingIssues.push(`Delivery address postal code issue: ${postalErr}`);
      }
    }

    if (!input.shippingMethod) {
      blockingIssues.push('Please select a shipping method.');
    } else if (!selectedShippingOption || !selectedShippingOption.available) {
      blockingIssues.push(
        selectedShippingOption?.unavailableReason ??
          'Selected shipping method is unavailable for the chosen delivery address or items.',
      );
    }

    if (pricedWithShipping.responseData.summary.totalPayablePaise < 0) {
      blockingIssues.push('Computed payable total is invalid.');
    }

    return {
      valid: blockingIssues.length === 0,
      blockingIssues: Array.from(new Set(blockingIssues)),
      warnings: pricedWithShipping.responseData.warnings,
      evaluatedCart: pricedWithShipping.responseData,
      shippingOptions: shippingEval.options,
      selectedShippingOption,
      totalWeightGrams: shippingEval.totalWeightGrams,
      mutatedCartQuantities: pricedWithShipping.mutatedStoredQuantities,
    };
  }

  public async evaluateCheckoutReadinessWithPromotions(input: {
    readonly userId: string;
    readonly cart: ICartDocument;
    readonly productsById: Map<string, LeanCartProductRecord>;
    readonly address: CheckoutAddressSnapshotDto | null;
    readonly addressStillExists: boolean;
    readonly shippingMethod: ShippingMethodCode | null;
    readonly couponCodes: readonly string[];
    readonly strictCouponValidation?: boolean;
    readonly excludeCheckoutSessionIdFromUsage?: string;
  }): Promise<ComprehensiveCheckoutValidation> {
    const customerCtx = await promotionEngineService.buildCustomerEligibilityContext(input.userId);

    const baseEval = await this.cartPricingService.evaluateCartWithPromotions(
      input.cart,
      'customer',
      input.productsById,
      {
        customerCtx,
        couponCodesOverride: input.couponCodes,
        strictCouponValidation: input.strictCouponValidation,
        excludeCheckoutSessionIdFromUsage: input.excludeCheckoutSessionIdFromUsage,
      },
    );

    const effectiveMerchNetPaise = Math.max(
      0,
      baseEval.responseData.summary.netMerchandisePaise -
        (baseEval.responseData.summary.automaticDiscountPaise ?? 0) -
        baseEval.responseData.summary.couponDiscountPaise,
    );

    const shippingEval = this.shippingService.evaluateOptions({
      address: input.address,
      items: baseEval.responseData.items,
      productsById: input.productsById,
      netMerchandisePaise: effectiveMerchNetPaise,
    });

    const selectedShippingOption = this.shippingService.findOption(
      shippingEval.options,
      input.shippingMethod,
    );

    const pricedWithShipping = selectedShippingOption
      ? await this.cartPricingService.evaluateCartWithPromotions(
          input.cart,
          'customer',
          input.productsById,
          {
            shippingOverride: {
              shippingChargePaise: selectedShippingOption.chargePaise,
              shippingRuleDescription: selectedShippingOption.description,
            },
            customerCtx,
            couponCodesOverride: input.couponCodes,
            strictCouponValidation: input.strictCouponValidation,
            excludeCheckoutSessionIdFromUsage: input.excludeCheckoutSessionIdFromUsage,
          },
        )
      : baseEval;

    const effectiveShippingOptions: readonly ShippingMethodOptionDto[] = shippingEval.options.map(
      (opt) => {
        if (
          opt.available &&
          pricedWithShipping.responseData.summary.shippingDiscountPaise &&
          pricedWithShipping.responseData.summary.shippingDiscountPaise > 0
        ) {
          const discounted = Math.max(
            0,
            opt.chargePaise - (pricedWithShipping.responseData.summary.shippingDiscountPaise ?? 0),
          );
          return {
            ...opt,
            chargePaise: discounted,
            charge: Number((discounted / 100).toFixed(2)),
          };
        }
        return opt;
      },
    );

    const effectiveSelectedOption =
      effectiveShippingOptions.find((o) => o.code === input.shippingMethod) ?? null;

    const blockingIssues: string[] = [...pricedWithShipping.blockingIssues];

    if (pricedWithShipping.responseData.summary.itemCount <= 0) {
      blockingIssues.push('Your shopping cart has no purchasable items.');
    }

    if (!input.address || !input.addressStillExists) {
      blockingIssues.push('Please select a valid delivery address to continue.');
    } else {
      const postalErr = validatePostalCodeForCountry(
        input.address.postalCode,
        input.address.country,
      );
      if (postalErr) {
        blockingIssues.push(`Delivery address postal code issue: ${postalErr}`);
      }
    }

    if (!input.shippingMethod) {
      blockingIssues.push('Please select a shipping method.');
    } else if (!selectedShippingOption || !selectedShippingOption.available) {
      blockingIssues.push(
        selectedShippingOption?.unavailableReason ??
          'Selected shipping method is unavailable for the chosen delivery address or items.',
      );
    }

    if (pricedWithShipping.responseData.summary.totalPayablePaise < 0) {
      blockingIssues.push('Computed payable total is invalid.');
    }

    return {
      valid: blockingIssues.length === 0,
      blockingIssues: Array.from(new Set(blockingIssues)),
      warnings: pricedWithShipping.responseData.warnings,
      evaluatedCart: pricedWithShipping.responseData,
      shippingOptions: effectiveShippingOptions,
      selectedShippingOption: effectiveSelectedOption,
      totalWeightGrams: shippingEval.totalWeightGrams,
      mutatedCartQuantities: pricedWithShipping.mutatedStoredQuantities,
    };
  }
}

export const checkoutValidationService = new CheckoutValidationService();
