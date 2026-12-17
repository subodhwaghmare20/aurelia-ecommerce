export type DateRangePreset =
  'today' | 'yesterday' | '7d' | '30d' | 'this_month' | 'last_month' | 'this_year' | 'custom';

export type AnalyticsGranularity = 'hour' | 'day' | 'month';
export type ReportType = 'sales' | 'orders' | 'products' | 'customers' | 'payments';
export type ReportSortOrder = 'asc' | 'desc';

export interface DateRangeFilterState {
  readonly preset: DateRangePreset;
  readonly startDate?: string;
  readonly endDate?: string;
  readonly granularity?: AnalyticsGranularity;
  readonly includeTest?: boolean;
  readonly lowStockThreshold?: number;
}

export interface DateRangeMetadata {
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

export interface AccountingRulesMetadata {
  readonly timezone: string;
  readonly currency: string;
  readonly environmentScope: 'live_only' | 'all_environments';
  readonly excludeTestPayments: boolean;
  readonly grossRevenueRule: string;
  readonly netRevenueRule: string;
  readonly aovRule: string;
  readonly refundRule: string;
  readonly returningCustomerRule: string;
}

export interface ComparisonMetric {
  readonly current: number;
  readonly previous: number;
  readonly delta: number;
  readonly percentageChange: number | null;
  readonly trend: 'up' | 'down' | 'flat';
}

export interface TrendPoint {
  readonly bucket: string;
  readonly label: string;
  readonly value: number;
  readonly count: number;
}

export interface RevenueTimelinePoint {
  readonly bucket: string;
  readonly label: string;
  readonly grossRevenue: number;
  readonly refundedAmount: number;
  readonly netRevenue: number;
  readonly paymentCount: number;
}

export interface CategoryBreakdownPoint {
  readonly id: string;
  readonly name: string;
  readonly revenue: number;
  readonly unitsSold: number;
  readonly orderCount: number;
  readonly sharePercentage: number;
}

export interface TopProductMetric {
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

export interface DashboardRecentOrder {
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

export interface StockAlertItem {
  readonly productId: string;
  readonly name: string;
  readonly slug: string;
  readonly sku: string;
  readonly stockCount: number;
  readonly availability: string;
  readonly sellingPrice: number;
}

export interface DashboardSummaryResponse {
  readonly range: DateRangeMetadata;
  readonly accountingRules: AccountingRulesMetadata;
  readonly cacheHit: boolean;
  readonly generatedAt: string;
  readonly kpis: {
    readonly totalRevenue: ComparisonMetric;
    readonly grossRevenue: ComparisonMetric;
    readonly refundedAmount: ComparisonMetric;
    readonly totalOrders: ComparisonMetric;
    readonly completedOrders: ComparisonMetric;
    readonly cancelledOrders: ComparisonMetric;
    readonly averageOrderValue: ComparisonMetric;
    readonly totalCustomers: ComparisonMetric;
    readonly newCustomers: ComparisonMetric;
    readonly repeatPurchaseCustomers: ComparisonMetric;
    readonly activeProducts: number;
    readonly lowStockProductsCount: number;
    readonly outOfStockProductsCount: number;
    readonly pendingOrdersCount: number;
    readonly failedPaymentsCount: number;
    readonly pendingReviewsCount: number;
    readonly pendingQuestionsCount: number;
  };
  readonly revenueTrend: readonly RevenueTimelinePoint[];
  readonly ordersTrend: readonly TrendPoint[];
  readonly ordersByStatus: readonly { readonly status: string; readonly count: number }[];
  readonly paymentStatusSummary: readonly {
    readonly status: string;
    readonly count: number;
    readonly amount: number;
  }[];
  readonly categorySalesDistribution: readonly CategoryBreakdownPoint[];
  readonly topSellingProducts: readonly TopProductMetric[];
  readonly recentOrders: readonly DashboardRecentOrder[];
  readonly lowStockAlerts: readonly StockAlertItem[];
  readonly reviewSignals: {
    readonly averageRating: number;
    readonly totalApprovedReviews: number;
    readonly pendingModerationReviews: number;
    readonly flaggedReviews: number;
    readonly pendingQuestions: number;
  };
}

export interface RevenueAnalyticsResponse {
  readonly range: DateRangeMetadata;
  readonly accountingRules: AccountingRulesMetadata;
  readonly cacheHit: boolean;
  readonly generatedAt: string;
  readonly summary: {
    readonly grossRevenue: ComparisonMetric;
    readonly refundedAmount: ComparisonMetric;
    readonly netRevenue: ComparisonMetric;
    readonly discountImpactTotal: number;
    readonly itemDiscountsTotal: number;
    readonly couponDiscountsTotal: number;
    readonly shippingCollectedTotal: number;
    readonly taxCollectedTotal: number;
    readonly netMerchandiseTotal: number;
  };
  readonly timeline: readonly RevenueTimelinePoint[];
  readonly paymentMethodRevenue: readonly {
    readonly method: string;
    readonly grossRevenue: number;
    readonly refundedAmount: number;
    readonly netRevenue: number;
    readonly count: number;
    readonly sharePercentage: number;
  }[];
  readonly categoryBreakdown: readonly CategoryBreakdownPoint[];
  readonly brandBreakdown: readonly CategoryBreakdownPoint[];
}

export interface OrderAnalyticsResponse {
  readonly range: DateRangeMetadata;
  readonly cacheHit: boolean;
  readonly generatedAt: string;
  readonly summary: {
    readonly totalOrders: ComparisonMetric;
    readonly completedOrders: ComparisonMetric;
    readonly cancelledOrders: ComparisonMetric;
    readonly returnedOrders: ComparisonMetric;
    readonly averageOrderValue: ComparisonMetric;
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

export interface ProductAnalyticsResponse {
  readonly range: DateRangeMetadata;
  readonly cacheHit: boolean;
  readonly generatedAt: string;
  readonly topByRevenue: readonly TopProductMetric[];
  readonly topByUnits: readonly TopProductMetric[];
  readonly slowMovingProducts: readonly TopProductMetric[];
  readonly outOfStockProducts: readonly StockAlertItem[];
  readonly lowStockProducts: readonly StockAlertItem[];
  readonly ratingLeaderboard: readonly {
    readonly productId: string;
    readonly name: string;
    readonly slug: string;
    readonly sku: string;
    readonly ratingAverage: number;
    readonly ratingCount: number;
    readonly unitsSoldInRange: number;
  }[];
  readonly categoryPerformance: readonly CategoryBreakdownPoint[];
  readonly brandPerformance: readonly CategoryBreakdownPoint[];
  readonly viewTracking: {
    readonly available: false;
    readonly reason: string;
  };
}

export interface CustomerAnalyticsResponse {
  readonly range: DateRangeMetadata;
  readonly accountingRules: AccountingRulesMetadata;
  readonly cacheHit: boolean;
  readonly generatedAt: string;
  readonly summary: {
    readonly totalCustomers: number;
    readonly activeCustomers: number;
    readonly suspendedOrDeactivatedCustomers: number;
    readonly verifiedCustomers: number;
    readonly newRegistrations: ComparisonMetric;
    readonly returningCustomers: number;
    readonly singleOrderCustomers: number;
    readonly returningRatePercentage: number | null;
  };
  readonly acquisitionTimeline: readonly TrendPoint[];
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

export interface InventoryAnalyticsResponse {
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
  readonly lowStockProducts: readonly StockAlertItem[];
  readonly outOfStockProducts: readonly StockAlertItem[];
}

export interface PaymentAnalyticsResponse {
  readonly range: DateRangeMetadata;
  readonly accountingRules: AccountingRulesMetadata;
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

export interface ReviewAnalyticsResponse {
  readonly range: DateRangeMetadata;
  readonly cacheHit: boolean;
  readonly generatedAt: string;
  readonly summary: {
    readonly totalReviews: number;
    readonly reviewsInRange: ComparisonMetric;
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

export interface ReportColumnDefinition {
  readonly key: string;
  readonly label: string;
  readonly format: 'text' | 'currency' | 'number' | 'date' | 'status';
}

export type ReportRowRecord = Readonly<Record<string, string | number | boolean | null>>;

export interface ReportPaginationMeta {
  readonly currentPage: number;
  readonly totalPages: number;
  readonly totalProducts: number;
  readonly limit: number;
  readonly hasNextPage: boolean;
  readonly hasPreviousPage: boolean;
}

export interface ReportResponse {
  readonly reportType: ReportType;
  readonly title: string;
  readonly description: string;
  readonly range: DateRangeMetadata;
  readonly accountingRules: AccountingRulesMetadata;
  readonly columns: readonly ReportColumnDefinition[];
  readonly rows: readonly ReportRowRecord[];
  readonly summaryTotals: Readonly<Record<string, string | number>>;
  readonly pagination: ReportPaginationMeta;
  readonly exportLimits: {
    readonly maxExportRows: number;
    readonly warningRowThreshold: number;
    readonly format: 'csv';
  };
  readonly generatedAt: string;
}

export interface ReportQueryParams extends DateRangeFilterState {
  readonly page?: number;
  readonly limit?: number;
  readonly sortBy?: string;
  readonly sortOrder?: ReportSortOrder;
  readonly status?: string;
  readonly paymentMethod?: string;
  readonly search?: string;
}

export interface CsvExportDownloadResult {
  readonly blob: Blob;
  readonly filename: string;
  readonly rowCount: number | null;
  readonly totalMatched: number | null;
  readonly truncated: boolean;
}

export interface PerformanceMetricsSnapshot {
  readonly generatedAt: string;
  readonly uptimeSeconds: number;
  readonly memoryRssMb: number;
  readonly heapUsedMb: number;
  readonly slowRequestThresholdMs: number;
  readonly totalRequests: number;
  readonly totalServerErrors: number;
  readonly errorRatePercent: number;
  readonly routeMetrics: readonly {
    readonly routeGroup: string;
    readonly count: number;
    readonly errorCount: number;
    readonly avgDurationMs: number;
    readonly p95DurationMs: number;
    readonly maxDurationMs: number;
  }[];
  readonly slowRequests: readonly {
    readonly method: string;
    readonly routeGroup: string;
    readonly statusCode: number;
    readonly durationMs: number;
    readonly correlationId: string;
    readonly timestamp: string;
  }[];
  readonly cache: {
    readonly enabled: boolean;
    readonly ttlMs: number;
    readonly maxEntries: number;
    readonly entryCount: number;
    readonly hits: number;
    readonly misses: number;
    readonly invalidations: number;
    readonly evictions: number;
    readonly hitRatePercent: number;
  };
  readonly webVitals: readonly {
    readonly metric: 'LCP' | 'INP' | 'CLS' | 'FCP' | 'TTFB';
    readonly count: number;
    readonly avg: number;
    readonly p75: number;
    readonly max: number;
    readonly goodRatioPercent: number;
  }[];
}
