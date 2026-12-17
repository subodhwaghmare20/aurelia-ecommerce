import type { UserRole } from '../../../authorization/constants/roles';

export type CouponDiscountType = 'percentage' | 'fixed_amount' | 'free_shipping';
export type CouponStatus = 'active' | 'paused' | 'expired' | 'archived';

export type PromotionType =
  | 'product_discount'
  | 'category_discount'
  | 'brand_discount'
  | 'cart_discount'
  | 'free_shipping'
  | 'buy_x_get_y';

export type PromotionDiscountMode = 'percentage' | 'fixed_amount' | 'free_shipping' | 'buy_x_get_y';
export type PromotionCampaignStatus = 'active' | 'paused' | 'expired' | 'archived';
export type RedemptionStatus = 'pending' | 'confirmed' | 'released';

export type AppliedDiscountCategory =
  'product_discount' | 'automatic_campaign' | 'coupon' | 'cart_discount' | 'shipping_discount';

export interface CouponScopeIds {
  readonly productIds: readonly string[];
  readonly categoryIds: readonly string[];
  readonly brandIds: readonly string[];
  readonly excludedProductIds: readonly string[];
  readonly excludedCategoryIds: readonly string[];
  readonly excludedBrandIds: readonly string[];
}

export interface AppliedCouponSnapshotDto {
  readonly couponId: string;
  readonly code: string;
  readonly name: string;
  readonly discountType: CouponDiscountType;
  readonly discountValue: number; // Percentage (0-100) for 'percentage', or paise for 'fixed_amount', or 0 for 'free_shipping'
  readonly maxDiscountPaise: number | null;
  readonly discountAmountPaise: number;
  readonly discountAmount: number;
  readonly shippingDiscountPaise: number;
  readonly shippingDiscount: number;
  readonly isStackable: boolean;
}

export interface AppliedCampaignSnapshotDto {
  readonly campaignId: string;
  readonly name: string;
  readonly promotionType: PromotionType;
  readonly discountMode: PromotionDiscountMode;
  readonly priority: number;
  readonly badgeText: string | null;
  readonly discountAmountPaise: number;
  readonly discountAmount: number;
  readonly shippingDiscountPaise: number;
  readonly shippingDiscount: number;
  readonly freeQuantityAwarded: number;
}

export interface ItemDiscountAllocationDto {
  readonly itemId: string;
  readonly productId: string;
  readonly variantId: string | null;
  readonly originalMerchandisePaise: number;
  readonly catalogProductDiscountPaise: number;
  readonly automaticDiscountPaise: number;
  readonly couponDiscountPaise: number;
  readonly totalPromotionDiscountPaise: number;
  readonly finalMerchandisePaise: number;
  readonly effectiveTaxPaise: number;
  readonly appliedCampaignIds: readonly string[];
  readonly appliedCouponCodes: readonly string[];
}

export interface PromotionPricingBreakdownDto {
  readonly currency: 'INR';
  readonly originalItemSubtotalPaise: number;
  readonly catalogProductDiscountPaise: number;
  readonly netMerchandiseBeforePromotionsPaise: number;
  readonly productLevelPromotionDiscountPaise: number;
  readonly automaticPromotionDiscountPaise: number;
  readonly cartLevelDiscountPaise: number;
  readonly couponDiscountPaise: number;
  readonly totalPromotionDiscountPaise: number;
  readonly netMerchandiseAfterPromotionsPaise: number;
  readonly originalShippingChargePaise: number;
  readonly shippingDiscountPaise: number;
  readonly effectiveShippingChargePaise: number;
  readonly taxableAmountPaise: number;
  readonly taxIncludedInPricesPaise: number;
  readonly exclusiveTaxPaise: number;
  readonly totalTaxPaise: number;
  readonly finalPayablePaise: number;
  readonly appliedCoupons: readonly AppliedCouponSnapshotDto[];
  readonly appliedCampaigns: readonly AppliedCampaignSnapshotDto[];
  readonly itemAllocations: readonly ItemDiscountAllocationDto[];
  readonly warnings: readonly string[];
}

export interface CouponDto {
  readonly id: string;
  readonly name: string;
  readonly code: string;
  readonly description: string;
  readonly discountType: CouponDiscountType;
  readonly discountValue: number;
  readonly discountValuePaise: number;
  readonly maxDiscountPaise: number | null;
  readonly maxDiscount: number | null;
  readonly minCartAmountPaise: number;
  readonly minCartAmount: number;
  readonly minItemCount: number;
  readonly applicableProductIds: readonly string[];
  readonly applicableCategoryIds: readonly string[];
  readonly applicableBrandIds: readonly string[];
  readonly excludedProductIds: readonly string[];
  readonly excludedCategoryIds: readonly string[];
  readonly excludedBrandIds: readonly string[];
  readonly startsAt: string;
  readonly expiresAt: string;
  readonly totalUsageLimit: number | null;
  readonly perCustomerUsageLimit: number | null;
  readonly currentUsageCount: number;
  readonly remainingUsage: number | null;
  readonly firstOrderOnly: boolean;
  readonly newCustomerOnly: boolean;
  readonly allowedCustomerIds: readonly string[];
  readonly allowedCustomerRoles: readonly UserRole[];
  readonly isStackable: boolean;
  readonly stackWithAutoCampaigns: boolean;
  readonly priority: number;
  readonly isPubliclyListed: boolean;
  readonly status: CouponStatus;
  readonly effectiveStatus: CouponStatus;
  readonly campaignBatchCode: string | null;
  readonly createdBy: string | null;
  readonly updatedBy: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface PublicPromotionOfferDto {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly badgeText: string | null;
  readonly promotionType: PromotionType;
  readonly discountMode: PromotionDiscountMode;
  readonly discountLabel: string;
  readonly bannerUrl: string | null;
  readonly bannerAlt: string | null;
  readonly ctaLabel: string | null;
  readonly ctaUrl: string | null;
  readonly minPurchasePaise: number;
  readonly minPurchase: number;
  readonly buyQuantity: number | null;
  readonly getQuantity: number | null;
  readonly getDiscountPercent: number | null;
  readonly maxFreeQuantity: number | null;
  readonly startsAt: string;
  readonly expiresAt: string;
  readonly priority: number;
  readonly highlightOnHomepage: boolean;
  readonly showOnProductPage: boolean;
  readonly stackable: boolean;
}

export interface PromotionCampaignDto {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly description: string;
  readonly promotionType: PromotionType;
  readonly discountMode: PromotionDiscountMode;
  readonly discountValue: number;
  readonly discountValuePaise: number;
  readonly maxDiscountPaise: number | null;
  readonly maxDiscount: number | null;
  readonly buyQuantity: number | null;
  readonly getQuantity: number | null;
  readonly getDiscountPercent: number | null;
  readonly maxFreeQuantity: number | null;
  readonly minPurchasePaise: number;
  readonly minPurchase: number;
  readonly minQuantity: number;
  readonly applicableProductIds: readonly string[];
  readonly applicableCategoryIds: readonly string[];
  readonly applicableBrandIds: readonly string[];
  readonly excludedProductIds: readonly string[];
  readonly excludedCategoryIds: readonly string[];
  readonly excludedBrandIds: readonly string[];
  readonly startsAt: string;
  readonly expiresAt: string;
  readonly priority: number;
  readonly stackable: boolean;
  readonly status: PromotionCampaignStatus;
  readonly effectiveStatus: PromotionCampaignStatus;
  readonly totalUsageLimit: number | null;
  readonly perCustomerUsageLimit: number | null;
  readonly currentUsageCount: number;
  readonly firstOrderOnly: boolean;
  readonly newCustomerOnly: boolean;
  readonly bannerImage: {
    readonly url: string;
    readonly alt: string;
    readonly storageKey?: string | null;
  } | null;
  readonly displayConfig: {
    readonly badgeText: string | null;
    readonly highlightOnHomepage: boolean;
    readonly showOnProductPage: boolean;
    readonly ctaLabel: string | null;
    readonly ctaUrl: string | null;
  };
  readonly createdBy: string | null;
  readonly updatedBy: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CouponRedemptionDto {
  readonly id: string;
  readonly couponId: string;
  readonly couponCodeSnapshot: string;
  readonly customerId: string;
  readonly orderId: string | null;
  readonly orderNumber: string | null;
  readonly checkoutSessionId: string | null;
  readonly paymentId: string | null;
  readonly discountAmountPaise: number;
  readonly discountAmount: number;
  readonly shippingDiscountPaise: number;
  readonly shippingDiscount: number;
  readonly status: RedemptionStatus;
  readonly idempotencyKey: string;
  readonly failureReason: string | null;
  readonly reservedAt: string;
  readonly confirmedAt: string | null;
  readonly releasedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CampaignPerformanceDto {
  readonly campaignId: string;
  readonly name: string;
  readonly promotionType: PromotionType;
  readonly status: PromotionCampaignStatus;
  readonly totalRedemptions: number;
  readonly confirmedOrders: number;
  readonly totalDiscountPaise: number;
  readonly totalDiscount: number;
  readonly totalRevenueInfluencedPaise: number;
  readonly totalRevenueInfluenced: number;
  readonly usageLimit: number | null;
  readonly remainingCapacity: number | null;
  readonly startsAt: string;
  readonly expiresAt: string;
}
