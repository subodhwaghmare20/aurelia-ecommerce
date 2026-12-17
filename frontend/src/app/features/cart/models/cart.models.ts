import type {
  AppliedCampaignSnapshotDto,
  AppliedCouponSnapshotDto,
} from '../../promotions/models/promotion.models';

export type CartOwnerType = 'customer' | 'guest';

export type CartItemStatus = 'available' | 'low_stock' | 'out_of_stock' | 'unavailable';

export interface CartPriceChangeInfo {
  readonly previousUnitPricePaise: number;
  readonly previousUnitPrice: number;
  readonly currentUnitPricePaise: number;
  readonly currentUnitPrice: number;
  readonly direction: 'increased' | 'decreased';
}

export interface CartStockAdjustmentInfo {
  readonly previousQuantity: number;
  readonly adjustedQuantity: number;
  readonly reason: string;
}

export interface CartWarningDto {
  readonly type: 'price_changed' | 'stock_adjusted' | 'item_unavailable' | 'merge_note';
  readonly productId?: string;
  readonly itemId?: string;
  readonly message: string;
}

export interface CartItemDto {
  readonly itemId: string;
  readonly productId: string;
  readonly productSlug: string;
  readonly name: string;
  readonly brandName: string;
  readonly categoryName: string;
  readonly categorySlug: string;
  readonly imageUrl: string;
  readonly sku: string;
  readonly variantId: string | null;
  readonly variantAttributes: Readonly<Record<string, string>>;
  readonly quantity: number;
  readonly maxAllowedQuantity: number;
  readonly availableStock: number;
  readonly currency: string;
  readonly unitSellingPricePaise: number;
  readonly unitSellingPrice: number;
  readonly unitOriginalPricePaise: number;
  readonly unitOriginalPrice: number;
  readonly discountPercentage: number;
  readonly lineSubtotalPaise: number;
  readonly lineSubtotal: number;
  readonly lineOriginalSubtotalPaise: number;
  readonly lineOriginalSubtotal: number;
  readonly lineDiscountPaise: number;
  readonly lineDiscount: number;
  readonly taxRateBps: number;
  readonly taxPercentage: number;
  readonly taxInclusive: boolean;
  readonly lineTaxPaise: number;
  readonly lineTax: number;
  readonly availability: 'in_stock' | 'limited_stock' | 'out_of_stock' | 'unavailable';
  readonly itemStatus: CartItemStatus;
  readonly isAvailable: boolean;
  readonly unavailableReason: string | null;
  readonly priceChanged: CartPriceChangeInfo | null;
  readonly stockAdjusted: CartStockAdjustmentInfo | null;
  readonly addedAt: string;
  readonly updatedAt: string;
}

export interface CartSummaryDto {
  readonly currency: string;
  readonly itemCount: number;
  readonly totalLineUnits: number;
  readonly distinctItemCount: number;
  readonly unavailableItemCount: number;
  readonly subtotalPaise: number;
  readonly subtotal: number;
  readonly productDiscountPaise: number;
  readonly productDiscount: number;
  readonly netMerchandisePaise: number;
  readonly netMerchandise: number;
  readonly couponCode: string | null;
  readonly couponDiscountPaise: number;
  readonly couponDiscount: number;
  readonly couponPlaceholderNote: string;
  readonly automaticDiscountPaise?: number;
  readonly automaticDiscount?: number;
  readonly cartLevelDiscountPaise?: number;
  readonly cartLevelDiscount?: number;
  readonly shippingDiscountPaise?: number;
  readonly shippingDiscount?: number;
  readonly originalShippingChargePaise?: number;
  readonly originalShippingCharge?: number;
  readonly appliedCoupons?: readonly AppliedCouponSnapshotDto[];
  readonly appliedCampaigns?: readonly AppliedCampaignSnapshotDto[];
  readonly taxMode: 'inclusive' | 'exclusive' | 'mixed';
  readonly taxableAmountPaise: number;
  readonly taxableAmount: number;
  readonly taxIncludedInPricesPaise: number;
  readonly taxIncludedInPrices: number;
  readonly exclusiveTaxPaise: number;
  readonly exclusiveTax: number;
  readonly totalTaxPaise: number;
  readonly totalTax: number;
  readonly shippingChargePaise: number;
  readonly shippingCharge: number;
  readonly freeShippingThresholdPaise: number;
  readonly freeShippingThreshold: number;
  readonly amountToFreeShippingPaise: number;
  readonly amountToFreeShipping: number;
  readonly shippingRuleDescription: string;
  readonly additionalChargesPaise: number;
  readonly additionalCharges: number;
  readonly additionalChargeLabel: string | null;
  readonly totalPayablePaise: number;
  readonly totalPayable: number;
}

export interface CartResponseData {
  readonly cartId: string | null;
  readonly ownerType: CartOwnerType;
  readonly currency: string;
  readonly items: readonly CartItemDto[];
  readonly summary: CartSummaryDto;
  readonly warnings: readonly CartWarningDto[];
  readonly expiresAt: string | null;
  readonly updatedAt: string;
}

export interface CartValidationResponseData {
  readonly valid: boolean;
  readonly blockingIssues: readonly string[];
  readonly warnings: readonly CartWarningDto[];
  readonly cart: CartResponseData;
}

export interface AddCartItemRequest {
  readonly productId: string;
  readonly variantId?: string | null;
  readonly quantity: number;
}
