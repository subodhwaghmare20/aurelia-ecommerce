import type {
  CouponDiscountType,
  CouponStatus,
  PromotionDiscountMode,
  PromotionType,
} from '../../../promotions/models/promotion.models';

export interface PaginationMeta {
  readonly page: number;
  readonly limit: number;
  readonly totalItems: number;
  readonly totalPages: number;
  readonly hasNextPage: boolean;
  readonly hasPrevPage: boolean;
}

export interface AdminCouponDto {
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
  readonly allowedCustomerRoles: readonly string[];
  readonly isStackable: boolean;
  readonly stackWithAutoCampaigns: boolean;
  readonly priority: number;
  readonly isPubliclyListed: boolean;
  readonly status: CouponStatus;
  readonly effectiveStatus: CouponStatus;
  readonly campaignBatchCode: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface AdminCouponRedemptionDto {
  readonly id: string;
  readonly couponId: string;
  readonly couponCodeSnapshot: string;
  readonly customerId: string;
  readonly orderId: string | null;
  readonly orderNumber: string | null;
  readonly discountAmountPaise: number;
  readonly discountAmount: number;
  readonly shippingDiscountPaise: number;
  readonly shippingDiscount: number;
  readonly status: 'pending' | 'confirmed' | 'released';
  readonly failureReason: string | null;
  readonly reservedAt: string;
  readonly confirmedAt: string | null;
  readonly releasedAt: string | null;
}

export interface AdminPromotionCampaignDto {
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
  readonly status: CouponStatus;
  readonly effectiveStatus: CouponStatus;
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
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CampaignPerformanceDto {
  readonly campaignId: string;
  readonly name: string;
  readonly promotionType: PromotionType;
  readonly status: CouponStatus;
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

export interface PromotionAnalyticsResponse {
  readonly overview: {
    readonly totalCoupons: number;
    readonly activeCoupons: number;
    readonly totalCampaigns: number;
    readonly activeCampaigns: number;
    readonly confirmedCouponRedemptions: number;
    readonly totalCouponDiscountPaise: number;
    readonly totalCouponDiscount: number;
    readonly totalAutomaticDiscountPaise: number;
    readonly totalAutomaticDiscount: number;
    readonly discountedOrdersCount: number;
  };
  readonly campaigns: readonly CampaignPerformanceDto[];
}
