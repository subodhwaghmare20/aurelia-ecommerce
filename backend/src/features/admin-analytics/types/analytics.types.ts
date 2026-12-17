import type { PaginationMeta } from '../../../utils/pagination.util';

export type DateRangePreset =
  'today' | 'yesterday' | '7d' | '30d' | 'this_month' | 'last_month' | 'this_year' | 'custom';

export type AnalyticsGranularity = 'hour' | 'day' | 'month';

export type ReportType = 'sales' | 'orders' | 'products' | 'customers' | 'payments';

export type ReportSortOrder = 'asc' | 'desc';

export type EnvironmentScope = 'live_only' | 'all_environments';

export interface ResolvedDateRange {
  readonly preset: DateRangePreset;
  readonly startDate: Date;
  readonly endDate: Date;
  readonly previousStartDate: Date;
  readonly previousEndDate: Date;
  readonly timezone: string;
  readonly granularity: AnalyticsGranularity;
  readonly spanDays: number;
  readonly label: string;
}

export interface DateRangeMetadataDto {
  readonly preset: DateRangePreset;
  readonly startDate: string;
  readonly endDate: string;
  readonly previousStartDate: string;
  readonly previousEndDate: string;
  readonly timezone: string;
  readonly granularity: AnalyticsGranularity;
  readonly spanDays: number;
  readonly label: string;
}

export interface AccountingRulesMetadataDto {
  readonly timezone: string;
  readonly currency: string;
  readonly environmentScope: EnvironmentScope;
  readonly excludeTestPayments: boolean;
  readonly grossRevenueRule: string;
  readonly netRevenueRule: string;
  readonly aovRule: string;
  readonly refundRule: string;
  readonly returningCustomerRule: string;
}

export interface ComparisonMetricDto {
  readonly current: number;
  readonly previous: number;
  readonly delta: number;
  readonly percentageChange: number | null;
  readonly trend: 'up' | 'down' | 'flat';
}

export interface TrendPointDto {
  readonly bucket: string;
  readonly label: string;
  readonly value: number;
  readonly count: number;
}

export interface RevenueTimelinePointDto {
  readonly bucket: string;
  readonly label: string;
  readonly grossRevenue: number;
  readonly refundedAmount: number;
  readonly netRevenue: number;
  readonly paymentCount: number;
}

export interface CategoryBreakdownPointDto {
  readonly id: string;
  readonly name: string;
  readonly revenue: number;
  readonly unitsSold: number;
  readonly orderCount: number;
  readonly sharePercentage: number;
}

export interface TopProductMetricDto {
  readonly productId: string;
  readonly name: string;
  readonly slug: string;
  readonly sku: string;
  readonly categoryName: string;
  readonly brandName: string;
  readonly unitsSold: number;
  readonly revenue: number;
  readonly averageSellingPrice: number;
  readonly stockCount: number;
  readonly availability: string;
  readonly ratingAverage: number;
  readonly ratingCount: number;
}

export interface DashboardRecentOrderDto {
  readonly id: string;
  readonly orderNumber: string;
  readonly customerName: string;
  readonly customerEmail: string;
  readonly fulfillmentStatus: string;
  readonly paymentStatus: string;
  readonly paymentMethod: string | null;
  readonly itemCount: number;
  readonly grandTotal: number;
  readonly currency: string;
  readonly createdAt: string;
}

export interface StockAlertItemDto {
  readonly productId: string;
  readonly name: string;
  readonly slug: string;
  readonly sku: string;
  readonly stockCount: number;
  readonly availability: string;
  readonly sellingPrice: number;
}

export interface DashboardSummaryResponseDto {
  readonly range: DateRangeMetadataDto;
  readonly accountingRules: AccountingRulesMetadataDto;
  readonly cacheHit: boolean;
  readonly generatedAt: string;
  readonly kpis: {
    readonly totalRevenue: ComparisonMetricDto;
    readonly grossRevenue: ComparisonMetricDto;
    readonly refundedAmount: ComparisonMetricDto;
    readonly totalOrders: ComparisonMetricDto;
    readonly completedOrders: ComparisonMetricDto;
    readonly cancelledOrders: ComparisonMetricDto;
    readonly averageOrderValue: ComparisonMetricDto;
    readonly totalCustomers: ComparisonMetricDto;
    readonly newCustomers: ComparisonMetricDto;
    readonly repeatPurchaseCustomers: ComparisonMetricDto;
    readonly activeProducts: number;
    readonly lowStockProductsCount: number;
    readonly outOfStockProductsCount: number;
    readonly pendingOrdersCount: number;
    readonly failedPaymentsCount: number;
    readonly pendingReviewsCount: number;
    readonly pendingQuestionsCount: number;
  };
  readonly revenueTrend: readonly RevenueTimelinePointDto[];
  readonly ordersTrend: readonly TrendPointDto[];
  readonly ordersByStatus: readonly { readonly status: string; readonly count: number }[];
  readonly paymentStatusSummary: readonly {
    readonly status: string;
    readonly count: number;
    readonly amount: number;
  }[];
  readonly categorySalesDistribution: readonly CategoryBreakdownPointDto[];
  readonly topSellingProducts: readonly TopProductMetricDto[];
  readonly recentOrders: readonly DashboardRecentOrderDto[];
  readonly lowStockAlerts: readonly StockAlertItemDto[];
  readonly reviewSignals: {
    readonly averageRating: number;
    readonly totalApprovedReviews: number;
    readonly pendingModerationReviews: number;
    readonly flaggedReviews: number;
    readonly pendingQuestions: number;
  };
}

export interface RevenueAnalyticsResponseDto {
  readonly range: DateRangeMetadataDto;
  readonly accountingRules: AccountingRulesMetadataDto;
  readonly cacheHit: boolean;
  readonly generatedAt: string;
  readonly summary: {
    readonly grossRevenue: ComparisonMetricDto;
    readonly refundedAmount: ComparisonMetricDto;
    readonly netRevenue: ComparisonMetricDto;
    readonly discountImpactTotal: number;
    readonly itemDiscountsTotal: number;
    readonly couponDiscountsTotal: number;
    readonly shippingCollectedTotal: number;
    readonly taxCollectedTotal: number;
    readonly netMerchandiseTotal: number;
  };
  readonly timeline: readonly RevenueTimelinePointDto[];
  readonly paymentMethodRevenue: readonly {
    readonly method: string;
    readonly grossRevenue: number;
    readonly refundedAmount: number;
    readonly netRevenue: number;
    readonly count: number;
    readonly sharePercentage: number;
  }[];
  readonly categoryBreakdown: readonly CategoryBreakdownPointDto[];
  readonly brandBreakdown: readonly CategoryBreakdownPointDto[];
}

export interface OrderAnalyticsResponseDto {
  readonly range: DateRangeMetadataDto;
  readonly cacheHit: boolean;
  readonly generatedAt: string;
  readonly summary: {
    readonly totalOrders: ComparisonMetricDto;
    readonly completedOrders: ComparisonMetricDto;
    readonly cancelledOrders: ComparisonMetricDto;
    readonly returnedOrders: ComparisonMetricDto;
    readonly averageOrderValue: ComparisonMetricDto;
    readonly cancellationRatePercentage: number;
    readonly deliveryCompletionRatePercentage: number;
    readonly avgFulfillmentHours: number | null;
  };
  readonly statusBreakdown: readonly {
    readonly status: string;
    readonly count: number;
    readonly totalValue: number;
    readonly sharePercentage: number;
  }[];
  readonly shippingMethodBreakdown: readonly {
    readonly method: string;
    readonly count: number;
    readonly shippingRevenue: number;
  }[];
  readonly timeline: readonly {
    readonly bucket: string;
    readonly label: string;
    readonly totalOrders: number;
    readonly completedOrders: number;
    readonly cancelledOrders: number;
    readonly aov: number;
  }[];
}

export interface ProductAnalyticsResponseDto {
  readonly range: DateRangeMetadataDto;
  readonly cacheHit: boolean;
  readonly generatedAt: string;
  readonly topByRevenue: readonly TopProductMetricDto[];
  readonly topByUnits: readonly TopProductMetricDto[];
  readonly slowMovingProducts: readonly TopProductMetricDto[];
  readonly outOfStockProducts: readonly StockAlertItemDto[];
  readonly lowStockProducts: readonly StockAlertItemDto[];
  readonly ratingLeaderboard: readonly {
    readonly productId: string;
    readonly name: string;
    readonly slug: string;
    readonly sku: string;
    readonly ratingAverage: number;
    readonly ratingCount: number;
    readonly unitsSoldInRange: number;
  }[];
  readonly categoryPerformance: readonly CategoryBreakdownPointDto[];
  readonly brandPerformance: readonly CategoryBreakdownPointDto[];
  readonly viewTracking: {
    readonly available: false;
    readonly reason: string;
  };
}

export interface CustomerAnalyticsResponseDto {
  readonly range: DateRangeMetadataDto;
  readonly accountingRules: AccountingRulesMetadataDto;
  readonly cacheHit: boolean;
  readonly generatedAt: string;
  readonly summary: {
    readonly totalCustomers: number;
    readonly activeCustomers: number;
    readonly suspendedOrDeactivatedCustomers: number;
    readonly verifiedCustomers: number;
    readonly newRegistrations: ComparisonMetricDto;
    readonly returningCustomers: number;
    readonly singleOrderCustomers: number;
    readonly returningRatePercentage: number | null;
  };
  readonly acquisitionTimeline: readonly TrendPointDto[];
  readonly topCustomers: readonly {
    readonly customerId: string;
    readonly name: string;
    readonly email: string;
    readonly orderCount: number;
    readonly totalSpent: number;
    readonly lastOrderAt: string | null;
  }[];
  readonly engagementSignals: {
    readonly totalWishlistItems: number;
    readonly customersWithWishlist: number;
  };
}

export interface InventoryAnalyticsResponseDto {
  readonly generatedAt: string;
  readonly cacheHit: boolean;
  readonly lowStockThreshold: number;
  readonly summary: {
    readonly totalTrackedProducts: number;
    readonly inStockCount: number;
    readonly lowStockCount: number;
    readonly outOfStockCount: number;
    readonly totalStockUnits: number;
  };
  readonly valuation: {
    readonly totalSellingValue: number;
    readonly totalCostValue: number | null;
    readonly estimatedGrossMarginValue: number | null;
    readonly costPriceCoverageCount: number;
    readonly totalProductCount: number;
    readonly valuationNote: string;
  };
  readonly availabilityBreakdown: readonly {
    readonly availability: string;
    readonly count: number;
    readonly units: number;
  }[];
  readonly categoryStockDistribution: readonly {
    readonly categoryId: string;
    readonly categoryName: string;
    readonly productCount: number;
    readonly totalUnits: number;
    readonly lowStockCount: number;
    readonly outOfStockCount: number;
    readonly sellingValue: number;
  }[];
  readonly lowStockProducts: readonly StockAlertItemDto[];
  readonly outOfStockProducts: readonly StockAlertItemDto[];
}

export interface PaymentAnalyticsResponseDto {
  readonly range: DateRangeMetadataDto;
  readonly accountingRules: AccountingRulesMetadataDto;
  readonly cacheHit: boolean;
  readonly generatedAt: string;
  readonly summary: {
    readonly totalAttempts: number;
    readonly capturedCount: number;
    readonly failedCount: number;
    readonly cancelledOrExpiredCount: number;
    readonly refundedOrPartialCount: number;
    readonly successRatePercentage: number;
    readonly failureRatePercentage: number;
    readonly capturedAmount: number;
    readonly refundedAmount: number;
    readonly netCapturedAmount: number;
  };
  readonly methodBreakdown: readonly {
    readonly method: string;
    readonly attempts: number;
    readonly capturedCount: number;
    readonly failedCount: number;
    readonly capturedAmount: number;
    readonly refundedAmount: number;
  }[];
  readonly statusBreakdown: readonly {
    readonly status: string;
    readonly count: number;
    readonly amount: number;
  }[];
  readonly failureReasons: readonly {
    readonly code: string;
    readonly reason: string;
    readonly count: number;
  }[];
  readonly timeline: readonly {
    readonly bucket: string;
    readonly label: string;
    readonly capturedCount: number;
    readonly failedCount: number;
    readonly capturedAmount: number;
    readonly refundedAmount: number;
  }[];
}

export interface ReviewAnalyticsResponseDto {
  readonly range: DateRangeMetadataDto;
  readonly cacheHit: boolean;
  readonly generatedAt: string;
  readonly summary: {
    readonly totalReviews: number;
    readonly reviewsInRange: ComparisonMetricDto;
    readonly averageRating: number;
    readonly verifiedPurchaseCount: number;
    readonly verifiedPurchasePercentage: number;
    readonly pendingModerationCount: number;
    readonly flaggedReviewsCount: number;
    readonly hiddenOrRejectedCount: number;
    readonly totalQuestions: number;
    readonly pendingQuestionsCount: number;
    readonly totalAnswers: number;
  };
  readonly ratingDistribution: readonly {
    readonly rating: number;
    readonly count: number;
    readonly sharePercentage: number;
  }[];
  readonly statusBreakdown: readonly { readonly status: string; readonly count: number }[];
  readonly topRatedProducts: readonly {
    readonly productId: string;
    readonly name: string;
    readonly slug: string;
    readonly ratingAverage: number;
    readonly ratingCount: number;
  }[];
  readonly lowestRatedProducts: readonly {
    readonly productId: string;
    readonly name: string;
    readonly slug: string;
    readonly ratingAverage: number;
    readonly ratingCount: number;
  }[];
}

export interface ReportColumnDefinitionDto {
  readonly key: string;
  readonly label: string;
  readonly format: 'text' | 'currency' | 'number' | 'date' | 'status';
}

export type ReportRowRecord = Readonly<Record<string, string | number | boolean | null>>;

export interface ReportResponseDto {
  readonly reportType: ReportType;
  readonly title: string;
  readonly description: string;
  readonly range: DateRangeMetadataDto;
  readonly accountingRules: AccountingRulesMetadataDto;
  readonly columns: readonly ReportColumnDefinitionDto[];
  readonly rows: readonly ReportRowRecord[];
  readonly summaryTotals: Readonly<Record<string, string | number>>;
  readonly pagination: PaginationMeta;
  readonly exportLimits: {
    readonly maxExportRows: number;
    readonly warningRowThreshold: number;
    readonly format: 'csv';
  };
  readonly generatedAt: string;
}
