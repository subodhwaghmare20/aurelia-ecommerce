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

export interface AppliedCouponSnapshotDto {
  readonly couponId: string;
  readonly code: string;
  readonly name: string;
  readonly discountType: CouponDiscountType;
  readonly discountValue: number;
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

export interface ProductOfferSummary {
  readonly id: string;
  readonly source: 'campaign' | 'coupon';
  readonly title: string;
  readonly description: string;
  readonly badgeText: string;
  readonly promotionType: string;
  readonly discountMode: string;
  readonly couponCode: string | null;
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

export interface CustomerCouponDto {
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
  readonly startsAt: string;
  readonly expiresAt: string;
  readonly isStackable: boolean;
  readonly stackWithAutoCampaigns: boolean;
  readonly effectiveStatus: CouponStatus;
}

export interface PromotionPricingBreakdownDto {
  readonly currency: string;
  readonly originalItemSubtotalPaise: number;
  readonly catalogProductDiscountPaise: number;
  readonly automaticPromotionDiscountPaise: number;
  readonly cartLevelDiscountPaise: number;
  readonly couponDiscountPaise: number;
  readonly totalPromotionDiscountPaise: number;
  readonly netMerchandiseAfterPromotionsPaise: number;
  readonly originalShippingChargePaise: number;
  readonly shippingDiscountPaise: number;
  readonly effectiveShippingChargePaise: number;
  readonly totalTaxPaise: number;
  readonly finalPayablePaise: number;
  readonly appliedCoupons: readonly AppliedCouponSnapshotDto[];
  readonly appliedCampaigns: readonly AppliedCampaignSnapshotDto[];
}
