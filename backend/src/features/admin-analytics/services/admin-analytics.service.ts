import type { PipelineStage } from 'mongoose';
import { OrderModel } from '../../orders/models/order.model';
import { PaymentModel } from '../../payments/models/payment.model';
import { ProductAnswerModel } from '../../reviews/models/product-answer.model';
import { ProductQuestionModel } from '../../reviews/models/product-question.model';
import { ProductReviewModel } from '../../reviews/models/product-review.model';
import { WishlistItemModel } from '../../wishlist/models/wishlist-item.model';
import { ProductModel } from '../../../modules/products/models/product.model';
import { UserModel } from '../../../modules/users/models/user.model';
import {
  CANCELLED_OR_RETURNED_ORDER_STATUSES,
  COMPLETED_ORDER_STATUSES,
  PENDING_FULFILLMENT_QUEUE_STATUSES,
  QUALIFYING_REVENUE_PAYMENT_STATUSES,
} from '../config/analytics-rules.config';
import type {
  CategoryBreakdownPointDto,
  CustomerAnalyticsResponseDto,
  DashboardRecentOrderDto,
  DashboardSummaryResponseDto,
  InventoryAnalyticsResponseDto,
  OrderAnalyticsResponseDto,
  PaymentAnalyticsResponseDto,
  ProductAnalyticsResponseDto,
  ResolvedDateRange,
  RevenueAnalyticsResponseDto,
  RevenueTimelinePointDto,
  ReviewAnalyticsResponseDto,
  StockAlertItemDto,
  TopProductMetricDto,
  TrendPointDto,
} from '../types/analytics.types';
import type { AnalyticsQueryOptions } from '../validators/analytics.validator';
import {
  buildAccountingRulesMetadata,
  buildComparisonMetric,
  buildOrderEnvironmentFilterStages,
  buildPaymentEnvironmentFilter,
  paiseToRupeesRounded,
  round2,
  toObjectId,
} from '../utils/analytics-aggregation.helpers';
import { analyticsCache, buildAnalyticsCacheKey } from '../utils/analytics-cache.util';
import {
  generateDateBucketSeries,
  getMongoDateBucketFormat,
  serializeDateRange,
} from '../utils/date-range.util';

interface PaymentAggregateTotals {
  readonly grossPaise: number;
  readonly refundedPaise: number;
  readonly netPaise: number;
  readonly count: number;
}

interface OrderAggregateTotals {
  readonly totalOrders: number;
  readonly completedOrders: number;
  readonly cancelledOrders: number;
  readonly returnedOrders: number;
  readonly qualifyingPaidOrders: number;
  readonly qualifyingGrandTotalPaise: number;
}

export class AdminAnalyticsService {
  private async aggregatePaymentTotals(
    startDate: Date,
    endDate: Date,
    includeTestPayments: boolean,
  ): Promise<PaymentAggregateTotals> {
    const envFilter = buildPaymentEnvironmentFilter(includeTestPayments);
    const [row] = await PaymentModel.aggregate<{
      grossPaise: number;
      refundedPaise: number;
      count: number;
    }>([
      {
        $addFields: {
          effectivePaidAt: { $ifNull: ['$paidAt', '$createdAt'] },
        },
      },
      {
        $match: {
          ...envFilter,
          verificationStatus: 'verified',
          status: { $in: [...QUALIFYING_REVENUE_PAYMENT_STATUSES] },
          effectivePaidAt: { $gte: startDate, $lte: endDate },
        },
      },
      {
        $group: {
          _id: null,
          grossPaise: { $sum: '$amountMinor' },
          refundedPaise: { $sum: '$refundedAmountMinor' },
          count: { $sum: 1 },
        },
      },
    ]).exec();

    const grossPaise = row?.grossPaise ?? 0;
    const refundedPaise = row?.refundedPaise ?? 0;
    return {
      grossPaise,
      refundedPaise,
      netPaise: Math.max(0, grossPaise - refundedPaise),
      count: row?.count ?? 0,
    };
  }

  private async aggregateOrderTotals(
    startDate: Date,
    endDate: Date,
    includeTestPayments: boolean,
  ): Promise<OrderAggregateTotals> {
    const envStages = buildOrderEnvironmentFilterStages(includeTestPayments);
    const [row] = await OrderModel.aggregate<OrderAggregateTotals>([
      {
        $match: {
          createdAt: { $gte: startDate, $lte: endDate },
        },
      },
      ...envStages,
      {
        $group: {
          _id: null,
          totalOrders: { $sum: 1 },
          completedOrders: {
            $sum: {
              $cond: [{ $in: ['$fulfillmentStatus', [...COMPLETED_ORDER_STATUSES]] }, 1, 0],
            },
          },
          cancelledOrders: {
            $sum: {
              $cond: [{ $eq: ['$fulfillmentStatus', 'cancelled'] }, 1, 0],
            },
          },
          returnedOrders: {
            $sum: {
              $cond: [{ $eq: ['$fulfillmentStatus', 'returned'] }, 1, 0],
            },
          },
          qualifyingPaidOrders: {
            $sum: {
              $cond: [
                {
                  $and: [
                    {
                      $not: [
                        { $in: ['$fulfillmentStatus', [...CANCELLED_OR_RETURNED_ORDER_STATUSES]] },
                      ],
                    },
                    { $in: ['$paymentSnapshot.status', ['captured', 'partially_refunded']] },
                  ],
                },
                1,
                0,
              ],
            },
          },
          qualifyingGrandTotalPaise: {
            $sum: {
              $cond: [
                {
                  $and: [
                    {
                      $not: [
                        { $in: ['$fulfillmentStatus', [...CANCELLED_OR_RETURNED_ORDER_STATUSES]] },
                      ],
                    },
                    { $in: ['$paymentSnapshot.status', ['captured', 'partially_refunded']] },
                  ],
                },
                '$pricing.grandTotalPaise',
                0,
              ],
            },
          },
        },
      },
    ]).exec();

    return {
      totalOrders: row?.totalOrders ?? 0,
      completedOrders: row?.completedOrders ?? 0,
      cancelledOrders: row?.cancelledOrders ?? 0,
      returnedOrders: row?.returnedOrders ?? 0,
      qualifyingPaidOrders: row?.qualifyingPaidOrders ?? 0,
      qualifyingGrandTotalPaise: row?.qualifyingGrandTotalPaise ?? 0,
    };
  }

  private async aggregateRevenueTimeline(
    range: ResolvedDateRange,
    includeTestPayments: boolean,
  ): Promise<readonly RevenueTimelinePointDto[]> {
    const envFilter = buildPaymentEnvironmentFilter(includeTestPayments);
    const dateFormat = getMongoDateBucketFormat(range.granularity);

    const rows = await PaymentModel.aggregate<{
      _id: string;
      grossPaise: number;
      refundedPaise: number;
      count: number;
    }>([
      {
        $addFields: {
          effectivePaidAt: { $ifNull: ['$paidAt', '$createdAt'] },
        },
      },
      {
        $match: {
          ...envFilter,
          verificationStatus: 'verified',
          status: { $in: [...QUALIFYING_REVENUE_PAYMENT_STATUSES] },
          effectivePaidAt: { $gte: range.startDate, $lte: range.endDate },
        },
      },
      {
        $group: {
          _id: {
            $dateToString: {
              format: dateFormat,
              date: '$effectivePaidAt',
              timezone: range.timezone,
            },
          },
          grossPaise: { $sum: '$amountMinor' },
          refundedPaise: { $sum: '$refundedAmountMinor' },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]).exec();

    const byBucket = new Map(rows.map((r) => [r._id, r]));
    return generateDateBucketSeries(range).map((slot) => {
      const hit = byBucket.get(slot.bucket);
      const grossPaise = hit?.grossPaise ?? 0;
      const refundedPaise = hit?.refundedPaise ?? 0;
      return {
        bucket: slot.bucket,
        label: slot.label,
        grossRevenue: paiseToRupeesRounded(grossPaise),
        refundedAmount: paiseToRupeesRounded(refundedPaise),
        netRevenue: paiseToRupeesRounded(Math.max(0, grossPaise - refundedPaise)),
        paymentCount: hit?.count ?? 0,
      };
    });
  }

  private async aggregateOrderTimeline(
    range: ResolvedDateRange,
    includeTestPayments: boolean,
  ): Promise<readonly TrendPointDto[]> {
    const envStages = buildOrderEnvironmentFilterStages(includeTestPayments);
    const dateFormat = getMongoDateBucketFormat(range.granularity);

    const rows = await OrderModel.aggregate<{
      _id: string;
      count: number;
      totalPaise: number;
    }>([
      { $match: { createdAt: { $gte: range.startDate, $lte: range.endDate } } },
      ...envStages,
      {
        $group: {
          _id: {
            $dateToString: {
              format: dateFormat,
              date: '$createdAt',
              timezone: range.timezone,
            },
          },
          count: { $sum: 1 },
          totalPaise: { $sum: '$pricing.grandTotalPaise' },
        },
      },
      { $sort: { _id: 1 } },
    ]).exec();

    const byBucket = new Map(rows.map((r) => [r._id, r]));
    return generateDateBucketSeries(range).map((slot) => {
      const hit = byBucket.get(slot.bucket);
      return {
        bucket: slot.bucket,
        label: slot.label,
        value: hit?.count ?? 0,
        count: hit?.count ?? 0,
      };
    });
  }

  private async aggregateProductSalesMetrics(
    startDate: Date,
    endDate: Date,
    includeTestPayments: boolean,
    filters: { categoryId?: string | null; brandId?: string | null } = {},
  ): Promise<{
    products: readonly TopProductMetricDto[];
    categories: readonly CategoryBreakdownPointDto[];
    brands: readonly CategoryBreakdownPointDto[];
  }> {
    const envStages = buildOrderEnvironmentFilterStages(includeTestPayments);
    const categoryObjId = toObjectId(filters.categoryId ?? null);
    const brandObjId = toObjectId(filters.brandId ?? null);

    const postProductMatch: Record<string, unknown> = {};
    if (categoryObjId) {
      postProductMatch['productDoc.category'] = categoryObjId;
    }
    if (brandObjId) {
      postProductMatch['productDoc.brand'] = brandObjId;
    }

    const baseStages: PipelineStage[] = [
      {
        $match: {
          createdAt: { $gte: startDate, $lte: endDate },
          fulfillmentStatus: { $nin: [...CANCELLED_OR_RETURNED_ORDER_STATUSES] },
          'paymentSnapshot.status': { $in: ['captured', 'partially_refunded'] },
        },
      },
      ...envStages,
      { $unwind: '$items' },
      {
        $lookup: {
          from: 'products',
          localField: 'items.product',
          foreignField: '_id',
          as: 'productDoc',
        },
      },
      {
        $unwind: {
          path: '$productDoc',
          preserveNullAndEmptyArrays: true,
        },
      },
      ...(Object.keys(postProductMatch).length > 0 ? [{ $match: postProductMatch }] : []),
    ];

    const [productRows, categoryRows, brandRows] = await Promise.all([
      OrderModel.aggregate<{
        _id: unknown;
        name: string;
        slug: string;
        sku: string;
        categoryName: string;
        brandName: string;
        unitsSold: number;
        revenuePaise: number;
        stockCount: number;
        availability: string;
        ratingAverage: number;
        ratingCount: number;
      }>([
        ...baseStages,
        {
          $lookup: {
            from: 'categories',
            localField: 'productDoc.category',
            foreignField: '_id',
            as: 'categoryDoc',
          },
        },
        {
          $lookup: {
            from: 'brands',
            localField: 'productDoc.brand',
            foreignField: '_id',
            as: 'brandDoc',
          },
        },
        {
          $group: {
            _id: '$items.product',
            name: { $first: { $ifNull: ['$productDoc.name', '$items.productName'] } },
            slug: { $first: { $ifNull: ['$productDoc.slug', '$items.productSlug'] } },
            sku: { $first: { $ifNull: ['$productDoc.sku', '$items.sku'] } },
            categoryName: {
              $first: { $ifNull: [{ $arrayElemAt: ['$categoryDoc.name', 0] }, 'Uncategorized'] },
            },
            brandName: {
              $first: { $ifNull: [{ $arrayElemAt: ['$brandDoc.name', 0] }, 'Unbranded'] },
            },
            unitsSold: { $sum: '$items.quantity' },
            revenuePaise: { $sum: '$items.lineTotalPaise' },
            stockCount: { $first: { $ifNull: ['$productDoc.stockCount', 0] } },
            availability: { $first: { $ifNull: ['$productDoc.availability', 'unknown'] } },
            ratingAverage: { $first: { $ifNull: ['$productDoc.rating.average', 0] } },
            ratingCount: { $first: { $ifNull: ['$productDoc.rating.count', 0] } },
          },
        },
        { $sort: { revenuePaise: -1, unitsSold: -1 } },
        { $limit: 50 },
      ]).exec(),
      OrderModel.aggregate<{
        _id: unknown;
        name: string;
        revenuePaise: number;
        unitsSold: number;
        orderIds: unknown[];
      }>([
        ...baseStages,
        {
          $lookup: {
            from: 'categories',
            localField: 'productDoc.category',
            foreignField: '_id',
            as: 'categoryDoc',
          },
        },
        {
          $group: {
            _id: { $ifNull: [{ $arrayElemAt: ['$categoryDoc._id', 0] }, 'uncategorized'] },
            name: {
              $first: { $ifNull: [{ $arrayElemAt: ['$categoryDoc.name', 0] }, 'Uncategorized'] },
            },
            revenuePaise: { $sum: '$items.lineTotalPaise' },
            unitsSold: { $sum: '$items.quantity' },
            orderIds: { $addToSet: '$_id' },
          },
        },
        { $sort: { revenuePaise: -1 } },
      ]).exec(),
      OrderModel.aggregate<{
        _id: unknown;
        name: string;
        revenuePaise: number;
        unitsSold: number;
        orderIds: unknown[];
      }>([
        ...baseStages,
        {
          $lookup: {
            from: 'brands',
            localField: 'productDoc.brand',
            foreignField: '_id',
            as: 'brandDoc',
          },
        },
        {
          $group: {
            _id: { $ifNull: [{ $arrayElemAt: ['$brandDoc._id', 0] }, 'unbranded'] },
            name: {
              $first: { $ifNull: [{ $arrayElemAt: ['$brandDoc.name', 0] }, 'Unbranded'] },
            },
            revenuePaise: { $sum: '$items.lineTotalPaise' },
            unitsSold: { $sum: '$items.quantity' },
            orderIds: { $addToSet: '$_id' },
          },
        },
        { $sort: { revenuePaise: -1 } },
      ]).exec(),
    ]);

    const totalCategoryRevenuePaise = categoryRows.reduce((acc, r) => acc + r.revenuePaise, 0);
    const totalBrandRevenuePaise = brandRows.reduce((acc, r) => acc + r.revenuePaise, 0);

    return {
      products: productRows.map((p) => ({
        productId: String(p._id),
        name: p.name,
        slug: p.slug,
        sku: p.sku,
        categoryName: p.categoryName,
        brandName: p.brandName,
        unitsSold: p.unitsSold,
        revenue: paiseToRupeesRounded(p.revenuePaise),
        averageSellingPrice:
          p.unitsSold > 0 ? paiseToRupeesRounded(p.revenuePaise / p.unitsSold) : 0,
        stockCount: p.stockCount,
        availability: p.availability,
        ratingAverage: round2(p.ratingAverage),
        ratingCount: p.ratingCount,
      })),
      categories: categoryRows.map((c) => ({
        id: String(c._id),
        name: c.name,
        revenue: paiseToRupeesRounded(c.revenuePaise),
        unitsSold: c.unitsSold,
        orderCount: c.orderIds.length,
        sharePercentage:
          totalCategoryRevenuePaise > 0
            ? round2((c.revenuePaise / totalCategoryRevenuePaise) * 100)
            : 0,
      })),
      brands: brandRows.map((b) => ({
        id: String(b._id),
        name: b.name,
        revenue: paiseToRupeesRounded(b.revenuePaise),
        unitsSold: b.unitsSold,
        orderCount: b.orderIds.length,
        sharePercentage:
          totalBrandRevenuePaise > 0 ? round2((b.revenuePaise / totalBrandRevenuePaise) * 100) : 0,
      })),
    };
  }

  private async countRepeatCustomers(
    startDate: Date | null,
    endDate: Date | null,
    includeTestPayments: boolean,
  ): Promise<{ repeatCustomers: number; singleOrderCustomers: number }> {
    const envStages = buildOrderEnvironmentFilterStages(includeTestPayments);
    const matchStage: Record<string, unknown> = {
      fulfillmentStatus: { $nin: [...CANCELLED_OR_RETURNED_ORDER_STATUSES] },
      'paymentSnapshot.status': { $in: ['captured', 'partially_refunded'] },
    };
    if (startDate && endDate) {
      matchStage['createdAt'] = { $gte: startDate, $lte: endDate };
    }

    const [grouped] = await OrderModel.aggregate<{
      repeatCustomers: number;
      singleOrderCustomers: number;
    }>([
      { $match: matchStage },
      ...envStages,
      { $group: { _id: '$user', orderCount: { $sum: 1 } } },
      {
        $group: {
          _id: null,
          repeatCustomers: { $sum: { $cond: [{ $gte: ['$orderCount', 2] }, 1, 0] } },
          singleOrderCustomers: { $sum: { $cond: [{ $eq: ['$orderCount', 1] }, 1, 0] } },
        },
      },
    ]).exec();

    return {
      repeatCustomers: grouped?.repeatCustomers ?? 0,
      singleOrderCustomers: grouped?.singleOrderCustomers ?? 0,
    };
  }

  async getDashboardSummary(options: AnalyticsQueryOptions): Promise<DashboardSummaryResponseDto> {
    const cacheKey = buildAnalyticsCacheKey('dashboard_summary', {
      preset: options.range.preset,
      start: options.range.startDate.toISOString(),
      end: options.range.endDate.toISOString(),
      granularity: options.range.granularity,
      tz: options.range.timezone,
      includeTest: options.includeTestPayments,
      lowStock: options.lowStockThreshold,
    });

    if (!options.bypassCache) {
      const cached = analyticsCache.get<DashboardSummaryResponseDto>(cacheKey);
      if (cached) {
        return { ...cached, cacheHit: true };
      }
    }

    const { range, includeTestPayments, lowStockThreshold } = options;
    const envFilter = buildPaymentEnvironmentFilter(includeTestPayments);
    const envStages = buildOrderEnvironmentFilterStages(includeTestPayments);

    const [
      currentPay,
      prevPay,
      currentOrders,
      prevOrders,
      revenueTrend,
      ordersTrend,
      totalCustomers,
      prevTotalCustomers,
      newCustomers,
      prevNewCustomers,
      repeatNow,
      repeatPrev,
      activeProducts,
      lowStockProductsCount,
      outOfStockProductsCount,
      pendingOrdersCount,
      failedPaymentsCount,
      pendingReviewsCount,
      flaggedReviewsCount,
      pendingQuestionsCount,
      reviewStats,
      ordersByStatusRaw,
      paymentStatusRaw,
      productSales,
      recentOrdersRaw,
      lowStockItemsRaw,
    ] = await Promise.all([
      this.aggregatePaymentTotals(range.startDate, range.endDate, includeTestPayments),
      this.aggregatePaymentTotals(
        range.previousStartDate,
        range.previousEndDate,
        includeTestPayments,
      ),
      this.aggregateOrderTotals(range.startDate, range.endDate, includeTestPayments),
      this.aggregateOrderTotals(
        range.previousStartDate,
        range.previousEndDate,
        includeTestPayments,
      ),
      this.aggregateRevenueTimeline(range, includeTestPayments),
      this.aggregateOrderTimeline(range, includeTestPayments),
      UserModel.countDocuments({ roles: 'customer', createdAt: { $lte: range.endDate } }).exec(),
      UserModel.countDocuments({
        roles: 'customer',
        createdAt: { $lte: range.previousEndDate },
      }).exec(),
      UserModel.countDocuments({
        roles: 'customer',
        createdAt: { $gte: range.startDate, $lte: range.endDate },
      }).exec(),
      UserModel.countDocuments({
        roles: 'customer',
        createdAt: { $gte: range.previousStartDate, $lte: range.previousEndDate },
      }).exec(),
      this.countRepeatCustomers(range.startDate, range.endDate, includeTestPayments),
      this.countRepeatCustomers(
        range.previousStartDate,
        range.previousEndDate,
        includeTestPayments,
      ),
      ProductModel.countDocuments({ status: 'active' }).exec(),
      ProductModel.countDocuments({
        status: { $ne: 'archived' },
        stockCount: { $gt: 0, $lte: lowStockThreshold },
      }).exec(),
      ProductModel.countDocuments({
        status: { $ne: 'archived' },
        $or: [{ stockCount: 0 }, { availability: 'out_of_stock' }],
      }).exec(),
      OrderModel.countDocuments({
        fulfillmentStatus: { $in: [...PENDING_FULFILLMENT_QUEUE_STATUSES] },
      }).exec(),
      PaymentModel.countDocuments({
        ...envFilter,
        status: 'failed',
        createdAt: { $gte: range.startDate, $lte: range.endDate },
      }).exec(),
      ProductReviewModel.countDocuments({ status: 'pending', isDeleted: false }).exec(),
      ProductReviewModel.countDocuments({ status: 'flagged', isDeleted: false }).exec(),
      ProductQuestionModel.countDocuments({ status: 'pending', isDeleted: false }).exec(),
      ProductReviewModel.aggregate<{ avgRating: number; approvedCount: number }>([
        { $match: { status: 'approved', isDeleted: false } },
        {
          $group: {
            _id: null,
            avgRating: { $avg: '$rating' },
            approvedCount: { $sum: 1 },
          },
        },
      ]).exec(),
      OrderModel.aggregate<{ _id: string; count: number }>([
        { $match: { createdAt: { $gte: range.startDate, $lte: range.endDate } } },
        ...envStages,
        { $group: { _id: '$fulfillmentStatus', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]).exec(),
      PaymentModel.aggregate<{ _id: string; count: number; amountMinor: number }>([
        {
          $match: {
            ...envFilter,
            createdAt: { $gte: range.startDate, $lte: range.endDate },
          },
        },
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
            amountMinor: { $sum: '$amountMinor' },
          },
        },
        { $sort: { count: -1 } },
      ]).exec(),
      this.aggregateProductSalesMetrics(range.startDate, range.endDate, includeTestPayments),
      OrderModel.aggregate<{
        _id: unknown;
        orderNumber: string;
        fulfillmentStatus: string;
        paymentStatus: string;
        paymentMethod: string | null;
        itemCount: number;
        grandTotalPaise: number;
        currency: string;
        createdAt: Date;
        customerFirstName: string | null;
        customerLastName: string | null;
        customerEmail: string | null;
      }>([
        { $match: { createdAt: { $gte: range.startDate, $lte: range.endDate } } },
        ...envStages,
        { $sort: { createdAt: -1 } },
        { $limit: 8 },
        {
          $lookup: {
            from: 'users',
            localField: 'user',
            foreignField: '_id',
            pipeline: [{ $project: { firstName: 1, lastName: 1, email: 1 } }],
            as: 'customerDoc',
          },
        },
        {
          $project: {
            orderNumber: 1,
            fulfillmentStatus: 1,
            paymentStatus: '$paymentSnapshot.status',
            paymentMethod: '$paymentSnapshot.method',
            itemCount: { $size: '$items' },
            grandTotalPaise: '$pricing.grandTotalPaise',
            currency: '$pricing.currency',
            createdAt: 1,
            customerFirstName: { $arrayElemAt: ['$customerDoc.firstName', 0] },
            customerLastName: { $arrayElemAt: ['$customerDoc.lastName', 0] },
            customerEmail: { $arrayElemAt: ['$customerDoc.email', 0] },
          },
        },
      ]).exec(),
      ProductModel.find({
        status: { $ne: 'archived' },
        stockCount: { $lte: lowStockThreshold },
      })
        .select('name slug sku stockCount availability pricing.sellingPrice')
        .sort({ stockCount: 1, name: 1 })
        .limit(8)
        .lean()
        .exec(),
    ]);

    const currentAov =
      currentOrders.qualifyingPaidOrders > 0
        ? paiseToRupeesRounded(
            currentOrders.qualifyingGrandTotalPaise / currentOrders.qualifyingPaidOrders,
          )
        : 0;
    const prevAov =
      prevOrders.qualifyingPaidOrders > 0
        ? paiseToRupeesRounded(
            prevOrders.qualifyingGrandTotalPaise / prevOrders.qualifyingPaidOrders,
          )
        : 0;

    const recentOrders: DashboardRecentOrderDto[] = recentOrdersRaw.map((ord) => ({
      id: String(ord._id),
      orderNumber: ord.orderNumber,
      customerName:
        `${ord.customerFirstName ?? ''} ${ord.customerLastName ?? ''}`.trim() || 'Customer',
      customerEmail: ord.customerEmail ?? '',
      fulfillmentStatus: ord.fulfillmentStatus,
      paymentStatus: ord.paymentStatus,
      paymentMethod: ord.paymentMethod ?? null,
      itemCount: ord.itemCount,
      grandTotal: paiseToRupeesRounded(ord.grandTotalPaise),
      currency: ord.currency || 'INR',
      createdAt: new Date(ord.createdAt).toISOString(),
    }));

    const lowStockAlerts: StockAlertItemDto[] = lowStockItemsRaw.map((p) => ({
      productId: String(p._id),
      name: p.name,
      slug: p.slug,
      sku: p.sku,
      stockCount: p.stockCount,
      availability: p.availability,
      sellingPrice: round2(p.pricing?.sellingPrice ?? 0),
    }));

    const firstReviewStats = reviewStats[0];
    const response: DashboardSummaryResponseDto = {
      range: serializeDateRange(range),
      accountingRules: buildAccountingRulesMetadata(range.timezone, includeTestPayments),
      cacheHit: false,
      generatedAt: new Date().toISOString(),
      kpis: {
        totalRevenue: buildComparisonMetric(
          paiseToRupeesRounded(currentPay.netPaise),
          paiseToRupeesRounded(prevPay.netPaise),
        ),
        grossRevenue: buildComparisonMetric(
          paiseToRupeesRounded(currentPay.grossPaise),
          paiseToRupeesRounded(prevPay.grossPaise),
        ),
        refundedAmount: buildComparisonMetric(
          paiseToRupeesRounded(currentPay.refundedPaise),
          paiseToRupeesRounded(prevPay.refundedPaise),
        ),
        totalOrders: buildComparisonMetric(currentOrders.totalOrders, prevOrders.totalOrders),
        completedOrders: buildComparisonMetric(
          currentOrders.completedOrders,
          prevOrders.completedOrders,
        ),
        cancelledOrders: buildComparisonMetric(
          currentOrders.cancelledOrders,
          prevOrders.cancelledOrders,
        ),
        averageOrderValue: buildComparisonMetric(currentAov, prevAov),
        totalCustomers: buildComparisonMetric(totalCustomers, prevTotalCustomers),
        newCustomers: buildComparisonMetric(newCustomers, prevNewCustomers),
        repeatPurchaseCustomers: buildComparisonMetric(
          repeatNow.repeatCustomers,
          repeatPrev.repeatCustomers,
        ),
        activeProducts,
        lowStockProductsCount,
        outOfStockProductsCount,
        pendingOrdersCount,
        failedPaymentsCount,
        pendingReviewsCount,
        pendingQuestionsCount,
      },
      revenueTrend,
      ordersTrend,
      ordersByStatus: ordersByStatusRaw.map((row) => ({
        status: row._id,
        count: row.count,
      })),
      paymentStatusSummary: paymentStatusRaw.map((row) => ({
        status: row._id,
        count: row.count,
        amount: paiseToRupeesRounded(row.amountMinor),
      })),
      categorySalesDistribution: productSales.categories.slice(0, 8),
      topSellingProducts: productSales.products.slice(0, 8),
      recentOrders,
      lowStockAlerts,
      reviewSignals: {
        averageRating: round2(firstReviewStats?.avgRating ?? 0),
        totalApprovedReviews: firstReviewStats?.approvedCount ?? 0,
        pendingModerationReviews: pendingReviewsCount,
        flaggedReviews: flaggedReviewsCount,
        pendingQuestions: pendingQuestionsCount,
      },
    };

    analyticsCache.set(cacheKey, response);
    return response;
  }

  async getRevenueAnalytics(options: AnalyticsQueryOptions): Promise<RevenueAnalyticsResponseDto> {
    const cacheKey = buildAnalyticsCacheKey('revenue_analytics', {
      preset: options.range.preset,
      start: options.range.startDate.toISOString(),
      end: options.range.endDate.toISOString(),
      granularity: options.range.granularity,
      tz: options.range.timezone,
      includeTest: options.includeTestPayments,
      cat: options.categoryId,
      brand: options.brandId,
    });

    if (!options.bypassCache) {
      const cached = analyticsCache.get<RevenueAnalyticsResponseDto>(cacheKey);
      if (cached) {
        return { ...cached, cacheHit: true };
      }
    }

    const { range, includeTestPayments } = options;
    const envFilter = buildPaymentEnvironmentFilter(includeTestPayments);
    const envStages = buildOrderEnvironmentFilterStages(includeTestPayments);

    const [currentPay, prevPay, timeline, methodRows, orderFinancialRows, productSales] =
      await Promise.all([
        this.aggregatePaymentTotals(range.startDate, range.endDate, includeTestPayments),
        this.aggregatePaymentTotals(
          range.previousStartDate,
          range.previousEndDate,
          includeTestPayments,
        ),
        this.aggregateRevenueTimeline(range, includeTestPayments),
        PaymentModel.aggregate<{
          _id: string | null;
          grossPaise: number;
          refundedPaise: number;
          count: number;
        }>([
          {
            $addFields: { effectivePaidAt: { $ifNull: ['$paidAt', '$createdAt'] } },
          },
          {
            $match: {
              ...envFilter,
              verificationStatus: 'verified',
              status: { $in: [...QUALIFYING_REVENUE_PAYMENT_STATUSES] },
              effectivePaidAt: { $gte: range.startDate, $lte: range.endDate },
            },
          },
          {
            $group: {
              _id: { $ifNull: ['$providerMethod', 'unspecified'] },
              grossPaise: { $sum: '$amountMinor' },
              refundedPaise: { $sum: '$refundedAmountMinor' },
              count: { $sum: 1 },
            },
          },
          { $sort: { grossPaise: -1 } },
        ]).exec(),
        OrderModel.aggregate<{
          itemDiscountsPaise: number;
          couponDiscountPaise: number;
          shippingChargesPaise: number;
          taxAmountPaise: number;
          netMerchandisePaise: number;
        }>([
          {
            $match: {
              createdAt: { $gte: range.startDate, $lte: range.endDate },
              fulfillmentStatus: { $nin: [...CANCELLED_OR_RETURNED_ORDER_STATUSES] },
              'paymentSnapshot.status': { $in: ['captured', 'partially_refunded'] },
            },
          },
          ...envStages,
          {
            $group: {
              _id: null,
              itemDiscountsPaise: { $sum: '$pricing.itemDiscountsPaise' },
              couponDiscountPaise: { $sum: '$pricing.couponDiscountPaise' },
              shippingChargesPaise: { $sum: '$pricing.shippingChargesPaise' },
              taxAmountPaise: { $sum: '$pricing.taxAmountPaise' },
              netMerchandisePaise: { $sum: '$pricing.netMerchandisePaise' },
            },
          },
        ]).exec(),
        this.aggregateProductSalesMetrics(range.startDate, range.endDate, includeTestPayments, {
          categoryId: options.categoryId,
          brandId: options.brandId,
        }),
      ]);

    const ordFin = orderFinancialRows[0];
    const totalMethodGross = methodRows.reduce((s, m) => s + m.grossPaise, 0);

    const response: RevenueAnalyticsResponseDto = {
      range: serializeDateRange(range),
      accountingRules: buildAccountingRulesMetadata(range.timezone, includeTestPayments),
      cacheHit: false,
      generatedAt: new Date().toISOString(),
      summary: {
        grossRevenue: buildComparisonMetric(
          paiseToRupeesRounded(currentPay.grossPaise),
          paiseToRupeesRounded(prevPay.grossPaise),
        ),
        refundedAmount: buildComparisonMetric(
          paiseToRupeesRounded(currentPay.refundedPaise),
          paiseToRupeesRounded(prevPay.refundedPaise),
        ),
        netRevenue: buildComparisonMetric(
          paiseToRupeesRounded(currentPay.netPaise),
          paiseToRupeesRounded(prevPay.netPaise),
        ),
        discountImpactTotal: paiseToRupeesRounded(
          (ordFin?.itemDiscountsPaise ?? 0) + (ordFin?.couponDiscountPaise ?? 0),
        ),
        itemDiscountsTotal: paiseToRupeesRounded(ordFin?.itemDiscountsPaise ?? 0),
        couponDiscountsTotal: paiseToRupeesRounded(ordFin?.couponDiscountPaise ?? 0),
        shippingCollectedTotal: paiseToRupeesRounded(ordFin?.shippingChargesPaise ?? 0),
        taxCollectedTotal: paiseToRupeesRounded(ordFin?.taxAmountPaise ?? 0),
        netMerchandiseTotal: paiseToRupeesRounded(ordFin?.netMerchandisePaise ?? 0),
      },
      timeline,
      paymentMethodRevenue: methodRows.map((m) => ({
        method: m._id || 'unspecified',
        grossRevenue: paiseToRupeesRounded(m.grossPaise),
        refundedAmount: paiseToRupeesRounded(m.refundedPaise),
        netRevenue: paiseToRupeesRounded(Math.max(0, m.grossPaise - m.refundedPaise)),
        count: m.count,
        sharePercentage: totalMethodGross > 0 ? round2((m.grossPaise / totalMethodGross) * 100) : 0,
      })),
      categoryBreakdown: productSales.categories,
      brandBreakdown: productSales.brands,
    };

    analyticsCache.set(cacheKey, response);
    return response;
  }

  async getOrderAnalytics(options: AnalyticsQueryOptions): Promise<OrderAnalyticsResponseDto> {
    const cacheKey = buildAnalyticsCacheKey('order_analytics', {
      preset: options.range.preset,
      start: options.range.startDate.toISOString(),
      end: options.range.endDate.toISOString(),
      granularity: options.range.granularity,
      tz: options.range.timezone,
      includeTest: options.includeTestPayments,
    });

    if (!options.bypassCache) {
      const cached = analyticsCache.get<OrderAnalyticsResponseDto>(cacheKey);
      if (cached) {
        return { ...cached, cacheHit: true };
      }
    }

    const { range, includeTestPayments } = options;
    const envStages = buildOrderEnvironmentFilterStages(includeTestPayments);
    const dateFormat = getMongoDateBucketFormat(range.granularity);

    const [current, previous, statusRows, shippingRows, fulfillmentRow, timelineRaw] =
      await Promise.all([
        this.aggregateOrderTotals(range.startDate, range.endDate, includeTestPayments),
        this.aggregateOrderTotals(
          range.previousStartDate,
          range.previousEndDate,
          includeTestPayments,
        ),
        OrderModel.aggregate<{ _id: string; count: number; totalPaise: number }>([
          { $match: { createdAt: { $gte: range.startDate, $lte: range.endDate } } },
          ...envStages,
          {
            $group: {
              _id: '$fulfillmentStatus',
              count: { $sum: 1 },
              totalPaise: { $sum: '$pricing.grandTotalPaise' },
            },
          },
          { $sort: { count: -1 } },
        ]).exec(),
        OrderModel.aggregate<{ _id: string; count: number; shippingPaise: number }>([
          { $match: { createdAt: { $gte: range.startDate, $lte: range.endDate } } },
          ...envStages,
          {
            $group: {
              _id: '$shippingMethod',
              count: { $sum: 1 },
              shippingPaise: { $sum: '$pricing.shippingChargesPaise' },
            },
          },
          { $sort: { count: -1 } },
        ]).exec(),
        OrderModel.aggregate<{ avgHours: number }>([
          {
            $match: {
              createdAt: { $gte: range.startDate, $lte: range.endDate },
              fulfillmentStatus: 'delivered',
              deliveredAt: { $ne: null },
            },
          },
          ...envStages,
          {
            $project: {
              hours: { $divide: [{ $subtract: ['$deliveredAt', '$createdAt'] }, 3_600_000] },
            },
          },
          { $group: { _id: null, avgHours: { $avg: '$hours' } } },
        ]).exec(),
        OrderModel.aggregate<{
          _id: string;
          totalOrders: number;
          completedOrders: number;
          cancelledOrders: number;
          qualifyingCount: number;
          qualifyingTotalPaise: number;
        }>([
          { $match: { createdAt: { $gte: range.startDate, $lte: range.endDate } } },
          ...envStages,
          {
            $group: {
              _id: {
                $dateToString: {
                  format: dateFormat,
                  date: '$createdAt',
                  timezone: range.timezone,
                },
              },
              totalOrders: { $sum: 1 },
              completedOrders: {
                $sum: {
                  $cond: [{ $in: ['$fulfillmentStatus', [...COMPLETED_ORDER_STATUSES]] }, 1, 0],
                },
              },
              cancelledOrders: {
                $sum: { $cond: [{ $eq: ['$fulfillmentStatus', 'cancelled'] }, 1, 0] },
              },
              qualifyingCount: {
                $sum: {
                  $cond: [
                    {
                      $and: [
                        {
                          $not: [
                            {
                              $in: [
                                '$fulfillmentStatus',
                                [...CANCELLED_OR_RETURNED_ORDER_STATUSES],
                              ],
                            },
                          ],
                        },
                        { $in: ['$paymentSnapshot.status', ['captured', 'partially_refunded']] },
                      ],
                    },
                    1,
                    0,
                  ],
                },
              },
              qualifyingTotalPaise: {
                $sum: {
                  $cond: [
                    {
                      $and: [
                        {
                          $not: [
                            {
                              $in: [
                                '$fulfillmentStatus',
                                [...CANCELLED_OR_RETURNED_ORDER_STATUSES],
                              ],
                            },
                          ],
                        },
                        { $in: ['$paymentSnapshot.status', ['captured', 'partially_refunded']] },
                      ],
                    },
                    '$pricing.grandTotalPaise',
                    0,
                  ],
                },
              },
            },
          },
          { $sort: { _id: 1 } },
        ]).exec(),
      ]);

    const currAov =
      current.qualifyingPaidOrders > 0
        ? paiseToRupeesRounded(current.qualifyingGrandTotalPaise / current.qualifyingPaidOrders)
        : 0;
    const prevAov =
      previous.qualifyingPaidOrders > 0
        ? paiseToRupeesRounded(previous.qualifyingGrandTotalPaise / previous.qualifyingPaidOrders)
        : 0;

    const totalForShare = statusRows.reduce((s, r) => s + r.count, 0);
    const deliveredCount = statusRows.find((r) => r._id === 'delivered')?.count ?? 0;

    const byBucket = new Map(timelineRaw.map((t) => [t._id, t]));
    const timeline = generateDateBucketSeries(range).map((slot) => {
      const hit = byBucket.get(slot.bucket);
      return {
        bucket: slot.bucket,
        label: slot.label,
        totalOrders: hit?.totalOrders ?? 0,
        completedOrders: hit?.completedOrders ?? 0,
        cancelledOrders: hit?.cancelledOrders ?? 0,
        aov:
          hit && hit.qualifyingCount > 0
            ? paiseToRupeesRounded(hit.qualifyingTotalPaise / hit.qualifyingCount)
            : 0,
      };
    });

    const response: OrderAnalyticsResponseDto = {
      range: serializeDateRange(range),
      cacheHit: false,
      generatedAt: new Date().toISOString(),
      summary: {
        totalOrders: buildComparisonMetric(current.totalOrders, previous.totalOrders),
        completedOrders: buildComparisonMetric(current.completedOrders, previous.completedOrders),
        cancelledOrders: buildComparisonMetric(current.cancelledOrders, previous.cancelledOrders),
        returnedOrders: buildComparisonMetric(current.returnedOrders, previous.returnedOrders),
        averageOrderValue: buildComparisonMetric(currAov, prevAov),
        cancellationRatePercentage:
          current.totalOrders > 0
            ? round2((current.cancelledOrders / current.totalOrders) * 100)
            : 0,
        deliveryCompletionRatePercentage:
          current.totalOrders > 0 ? round2((deliveredCount / current.totalOrders) * 100) : 0,
        avgFulfillmentHours:
          fulfillmentRow[0]?.avgHours !== undefined ? round2(fulfillmentRow[0].avgHours) : null,
      },
      statusBreakdown: statusRows.map((row) => ({
        status: row._id,
        count: row.count,
        totalValue: paiseToRupeesRounded(row.totalPaise),
        sharePercentage: totalForShare > 0 ? round2((row.count / totalForShare) * 100) : 0,
      })),
      shippingMethodBreakdown: shippingRows.map((row) => ({
        method: row._id,
        count: row.count,
        shippingRevenue: paiseToRupeesRounded(row.shippingPaise),
      })),
      timeline,
    };

    analyticsCache.set(cacheKey, response);
    return response;
  }

  async getProductAnalytics(options: AnalyticsQueryOptions): Promise<ProductAnalyticsResponseDto> {
    const cacheKey = buildAnalyticsCacheKey('product_analytics', {
      preset: options.range.preset,
      start: options.range.startDate.toISOString(),
      end: options.range.endDate.toISOString(),
      includeTest: options.includeTestPayments,
      lowStock: options.lowStockThreshold,
      cat: options.categoryId,
      brand: options.brandId,
    });

    if (!options.bypassCache) {
      const cached = analyticsCache.get<ProductAnalyticsResponseDto>(cacheKey);
      if (cached) {
        return { ...cached, cacheHit: true };
      }
    }

    const { range, includeTestPayments, lowStockThreshold, categoryId, brandId } = options;
    const catalogFilter: Record<string, unknown> = { status: { $ne: 'archived' } };
    if (categoryId) {
      catalogFilter['category'] = toObjectId(categoryId);
    }
    if (brandId) {
      catalogFilter['brand'] = toObjectId(brandId);
    }

    const [sales, catalogProducts, lowStockRaw, outOfStockRaw, ratedProductsRaw] =
      await Promise.all([
        this.aggregateProductSalesMetrics(range.startDate, range.endDate, includeTestPayments, {
          categoryId,
          brandId,
        }),
        ProductModel.find(catalogFilter)
          .select(
            'name slug sku stockCount availability pricing.sellingPrice rating category brand',
          )
          .populate('category', 'name')
          .populate('brand', 'name')
          .limit(200)
          .lean()
          .exec(),
        ProductModel.find({
          ...catalogFilter,
          stockCount: { $gt: 0, $lte: lowStockThreshold },
        })
          .select('name slug sku stockCount availability pricing.sellingPrice')
          .sort({ stockCount: 1 })
          .limit(20)
          .lean()
          .exec(),
        ProductModel.find({
          ...catalogFilter,
          $or: [{ stockCount: 0 }, { availability: 'out_of_stock' }],
        })
          .select('name slug sku stockCount availability pricing.sellingPrice')
          .sort({ updatedAt: -1 })
          .limit(20)
          .lean()
          .exec(),
        ProductModel.find({ ...catalogFilter, 'rating.count': { $gt: 0 } })
          .select('name slug sku rating')
          .sort({ 'rating.average': -1, 'rating.count': -1 })
          .limit(15)
          .lean()
          .exec(),
      ]);

    const soldByProductId = new Map(sales.products.map((p) => [p.productId, p]));

    const slowMovingProducts: TopProductMetricDto[] = catalogProducts
      .map((p) => {
        const sold = soldByProductId.get(String(p._id));
        const categoryName =
          p.category && typeof p.category === 'object' && 'name' in p.category
            ? String((p.category as { name: string }).name)
            : 'Uncategorized';
        const brandName =
          p.brand && typeof p.brand === 'object' && 'name' in p.brand
            ? String((p.brand as { name: string }).name)
            : 'Unbranded';
        return {
          productId: String(p._id),
          name: p.name,
          slug: p.slug,
          sku: p.sku,
          categoryName,
          brandName,
          unitsSold: sold?.unitsSold ?? 0,
          revenue: sold?.revenue ?? 0,
          averageSellingPrice: round2(p.pricing?.sellingPrice ?? 0),
          stockCount: p.stockCount,
          availability: p.availability,
          ratingAverage: round2(p.rating?.average ?? 0),
          ratingCount: p.rating?.count ?? 0,
        };
      })
      .sort((a, b) => a.unitsSold - b.unitsSold || b.stockCount - a.stockCount)
      .slice(0, 10);

    const topByUnits = [...sales.products]
      .sort((a, b) => b.unitsSold - a.unitsSold || b.revenue - a.revenue)
      .slice(0, 10);

    const response: ProductAnalyticsResponseDto = {
      range: serializeDateRange(range),
      cacheHit: false,
      generatedAt: new Date().toISOString(),
      topByRevenue: sales.products.slice(0, 10),
      topByUnits,
      slowMovingProducts,
      outOfStockProducts: outOfStockRaw.map((p) => ({
        productId: String(p._id),
        name: p.name,
        slug: p.slug,
        sku: p.sku,
        stockCount: p.stockCount,
        availability: p.availability,
        sellingPrice: round2(p.pricing?.sellingPrice ?? 0),
      })),
      lowStockProducts: lowStockRaw.map((p) => ({
        productId: String(p._id),
        name: p.name,
        slug: p.slug,
        sku: p.sku,
        stockCount: p.stockCount,
        availability: p.availability,
        sellingPrice: round2(p.pricing?.sellingPrice ?? 0),
      })),
      ratingLeaderboard: ratedProductsRaw.map((p) => ({
        productId: String(p._id),
        name: p.name,
        slug: p.slug,
        sku: p.sku,
        ratingAverage: round2(p.rating?.average ?? 0),
        ratingCount: p.rating?.count ?? 0,
        unitsSoldInRange: soldByProductId.get(String(p._id))?.unitsSold ?? 0,
      })),
      categoryPerformance: sales.categories,
      brandPerformance: sales.brands,
      viewTracking: {
        available: false,
        reason:
          'Global product view counters are not stored on the product schema (only per-user capped recently-viewed history exists).',
      },
    };

    analyticsCache.set(cacheKey, response);
    return response;
  }

  async getCustomerAnalytics(
    options: AnalyticsQueryOptions,
  ): Promise<CustomerAnalyticsResponseDto> {
    const cacheKey = buildAnalyticsCacheKey('customer_analytics', {
      preset: options.range.preset,
      start: options.range.startDate.toISOString(),
      end: options.range.endDate.toISOString(),
      granularity: options.range.granularity,
      tz: options.range.timezone,
      includeTest: options.includeTestPayments,
    });

    if (!options.bypassCache) {
      const cached = analyticsCache.get<CustomerAnalyticsResponseDto>(cacheKey);
      if (cached) {
        return { ...cached, cacheHit: true };
      }
    }

    const { range, includeTestPayments } = options;
    const envStages = buildOrderEnvironmentFilterStages(includeTestPayments);
    const dateFormat = getMongoDateBucketFormat(range.granularity);

    const [
      totalCustomers,
      activeCustomers,
      suspendedOrDeactivatedCustomers,
      verifiedCustomers,
      newRegNow,
      newRegPrev,
      repeatStatsAllTime,
      acquisitionRaw,
      topCustomersRaw,
      totalWishlistItems,
      wishlistUsersRaw,
    ] = await Promise.all([
      UserModel.countDocuments({ roles: 'customer' }).exec(),
      UserModel.countDocuments({ roles: 'customer', accountStatus: 'active' }).exec(),
      UserModel.countDocuments({
        roles: 'customer',
        accountStatus: { $in: ['suspended', 'disabled'] },
      }).exec(),
      UserModel.countDocuments({ roles: 'customer', emailVerified: true }).exec(),
      UserModel.countDocuments({
        roles: 'customer',
        createdAt: { $gte: range.startDate, $lte: range.endDate },
      }).exec(),
      UserModel.countDocuments({
        roles: 'customer',
        createdAt: { $gte: range.previousStartDate, $lte: range.previousEndDate },
      }).exec(),
      this.countRepeatCustomers(null, null, includeTestPayments),
      UserModel.aggregate<{ _id: string; count: number }>([
        {
          $match: {
            roles: 'customer',
            createdAt: { $gte: range.startDate, $lte: range.endDate },
          },
        },
        {
          $group: {
            _id: {
              $dateToString: {
                format: dateFormat,
                date: '$createdAt',
                timezone: range.timezone,
              },
            },
            count: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ]).exec(),
      OrderModel.aggregate<{
        _id: unknown;
        orderCount: number;
        totalSpentPaise: number;
        lastOrderAt: Date | null;
        firstName: string | null;
        lastName: string | null;
        email: string | null;
      }>([
        {
          $match: {
            createdAt: { $gte: range.startDate, $lte: range.endDate },
            fulfillmentStatus: { $nin: [...CANCELLED_OR_RETURNED_ORDER_STATUSES] },
            'paymentSnapshot.status': { $in: ['captured', 'partially_refunded'] },
          },
        },
        ...envStages,
        {
          $group: {
            _id: '$user',
            orderCount: { $sum: 1 },
            totalSpentPaise: { $sum: '$pricing.grandTotalPaise' },
            lastOrderAt: { $max: '$createdAt' },
          },
        },
        { $sort: { totalSpentPaise: -1, orderCount: -1 } },
        { $limit: 10 },
        {
          $lookup: {
            from: 'users',
            localField: '_id',
            foreignField: '_id',
            pipeline: [{ $project: { firstName: 1, lastName: 1, email: 1 } }],
            as: 'customerDoc',
          },
        },
        {
          $project: {
            orderCount: 1,
            totalSpentPaise: 1,
            lastOrderAt: 1,
            firstName: { $arrayElemAt: ['$customerDoc.firstName', 0] },
            lastName: { $arrayElemAt: ['$customerDoc.lastName', 0] },
            email: { $arrayElemAt: ['$customerDoc.email', 0] },
          },
        },
      ]).exec(),
      WishlistItemModel.countDocuments({}).exec(),
      WishlistItemModel.distinct('user').exec(),
    ]);

    const purchasingCustomers =
      repeatStatsAllTime.repeatCustomers + repeatStatsAllTime.singleOrderCustomers;
    const byBucket = new Map(acquisitionRaw.map((a) => [a._id, a]));

    const response: CustomerAnalyticsResponseDto = {
      range: serializeDateRange(range),
      accountingRules: buildAccountingRulesMetadata(range.timezone, includeTestPayments),
      cacheHit: false,
      generatedAt: new Date().toISOString(),
      summary: {
        totalCustomers,
        activeCustomers,
        suspendedOrDeactivatedCustomers,
        verifiedCustomers,
        newRegistrations: buildComparisonMetric(newRegNow, newRegPrev),
        returningCustomers: repeatStatsAllTime.repeatCustomers,
        singleOrderCustomers: repeatStatsAllTime.singleOrderCustomers,
        returningRatePercentage:
          purchasingCustomers > 0
            ? round2((repeatStatsAllTime.repeatCustomers / purchasingCustomers) * 100)
            : null,
      },
      acquisitionTimeline: generateDateBucketSeries(range).map((slot) => {
        const count = byBucket.get(slot.bucket)?.count ?? 0;
        return {
          bucket: slot.bucket,
          label: slot.label,
          value: count,
          count,
        };
      }),
      topCustomers: topCustomersRaw.map((c) => ({
        customerId: String(c._id),
        name: `${c.firstName ?? ''} ${c.lastName ?? ''}`.trim() || 'Customer',
        email: c.email ?? '',
        orderCount: c.orderCount,
        totalSpent: paiseToRupeesRounded(c.totalSpentPaise),
        lastOrderAt: c.lastOrderAt ? new Date(c.lastOrderAt).toISOString() : null,
      })),
      engagementSignals: {
        totalWishlistItems,
        customersWithWishlist: wishlistUsersRaw.length,
      },
    };

    analyticsCache.set(cacheKey, response);
    return response;
  }

  async getInventoryAnalytics(
    options: AnalyticsQueryOptions,
  ): Promise<InventoryAnalyticsResponseDto> {
    const cacheKey = buildAnalyticsCacheKey('inventory_analytics', {
      lowStock: options.lowStockThreshold,
      cat: options.categoryId,
      brand: options.brandId,
    });

    if (!options.bypassCache) {
      const cached = analyticsCache.get<InventoryAnalyticsResponseDto>(cacheKey);
      if (cached) {
        return { ...cached, cacheHit: true };
      }
    }

    const { lowStockThreshold, categoryId, brandId } = options;
    const matchFilter: Record<string, unknown> = { status: { $ne: 'archived' } };
    if (categoryId) {
      matchFilter['category'] = toObjectId(categoryId);
    }
    if (brandId) {
      matchFilter['brand'] = toObjectId(brandId);
    }

    const [valuationAgg, availabilityRows, categoryStockRaw, lowStockRaw, outOfStockRaw] =
      await Promise.all([
        ProductModel.aggregate<{
          totalProducts: number;
          totalUnits: number;
          inStockCount: number;
          lowStockCount: number;
          outOfStockCount: number;
          sellingValue: number;
          costValue: number;
          costCoveredCount: number;
        }>([
          { $match: matchFilter },
          {
            $group: {
              _id: null,
              totalProducts: { $sum: 1 },
              totalUnits: { $sum: '$stockCount' },
              inStockCount: {
                $sum: {
                  $cond: [{ $gt: ['$stockCount', lowStockThreshold] }, 1, 0],
                },
              },
              lowStockCount: {
                $sum: {
                  $cond: [
                    {
                      $and: [
                        { $gt: ['$stockCount', 0] },
                        { $lte: ['$stockCount', lowStockThreshold] },
                      ],
                    },
                    1,
                    0,
                  ],
                },
              },
              outOfStockCount: {
                $sum: {
                  $cond: [
                    {
                      $or: [
                        { $eq: ['$stockCount', 0] },
                        { $eq: ['$availability', 'out_of_stock'] },
                      ],
                    },
                    1,
                    0,
                  ],
                },
              },
              sellingValue: {
                $sum: { $multiply: ['$stockCount', '$pricing.sellingPrice'] },
              },
              costValue: {
                $sum: {
                  $multiply: ['$stockCount', { $ifNull: ['$pricing.costPrice', 0] }],
                },
              },
              costCoveredCount: {
                $sum: {
                  $cond: [{ $gt: [{ $ifNull: ['$pricing.costPrice', 0] }, 0] }, 1, 0],
                },
              },
            },
          },
        ]).exec(),
        ProductModel.aggregate<{ _id: string; count: number; units: number }>([
          { $match: matchFilter },
          {
            $group: {
              _id: '$availability',
              count: { $sum: 1 },
              units: { $sum: '$stockCount' },
            },
          },
          { $sort: { count: -1 } },
        ]).exec(),
        ProductModel.aggregate<{
          _id: unknown;
          categoryName: string;
          productCount: number;
          totalUnits: number;
          lowStockCount: number;
          outOfStockCount: number;
          sellingValue: number;
        }>([
          { $match: matchFilter },
          {
            $lookup: {
              from: 'categories',
              localField: 'category',
              foreignField: '_id',
              as: 'categoryDoc',
            },
          },
          {
            $group: {
              _id: { $ifNull: [{ $arrayElemAt: ['$categoryDoc._id', 0] }, 'uncategorized'] },
              categoryName: {
                $first: {
                  $ifNull: [{ $arrayElemAt: ['$categoryDoc.name', 0] }, 'Uncategorized'],
                },
              },
              productCount: { $sum: 1 },
              totalUnits: { $sum: '$stockCount' },
              lowStockCount: {
                $sum: {
                  $cond: [
                    {
                      $and: [
                        { $gt: ['$stockCount', 0] },
                        { $lte: ['$stockCount', lowStockThreshold] },
                      ],
                    },
                    1,
                    0,
                  ],
                },
              },
              outOfStockCount: {
                $sum: { $cond: [{ $eq: ['$stockCount', 0] }, 1, 0] },
              },
              sellingValue: {
                $sum: { $multiply: ['$stockCount', '$pricing.sellingPrice'] },
              },
            },
          },
          { $sort: { totalUnits: -1 } },
        ]).exec(),
        ProductModel.find({
          ...matchFilter,
          stockCount: { $gt: 0, $lte: lowStockThreshold },
        })
          .select('name slug sku stockCount availability pricing.sellingPrice')
          .sort({ stockCount: 1, name: 1 })
          .limit(25)
          .lean()
          .exec(),
        ProductModel.find({
          ...matchFilter,
          $or: [{ stockCount: 0 }, { availability: 'out_of_stock' }],
        })
          .select('name slug sku stockCount availability pricing.sellingPrice')
          .sort({ name: 1 })
          .limit(25)
          .lean()
          .exec(),
      ]);

    const val = valuationAgg[0];
    const totalSellingValue = round2(val?.sellingValue ?? 0);
    const hasCostData = (val?.costCoveredCount ?? 0) > 0;
    const totalCostValue = hasCostData ? round2(val?.costValue ?? 0) : null;
    const estimatedGrossMarginValue =
      totalCostValue !== null ? round2(totalSellingValue - totalCostValue) : null;

    const response: InventoryAnalyticsResponseDto = {
      generatedAt: new Date().toISOString(),
      cacheHit: false,
      lowStockThreshold,
      summary: {
        totalTrackedProducts: val?.totalProducts ?? 0,
        inStockCount: val?.inStockCount ?? 0,
        lowStockCount: val?.lowStockCount ?? 0,
        outOfStockCount: val?.outOfStockCount ?? 0,
        totalStockUnits: val?.totalUnits ?? 0,
      },
      valuation: {
        totalSellingValue,
        totalCostValue,
        estimatedGrossMarginValue,
        costPriceCoverageCount: val?.costCoveredCount ?? 0,
        totalProductCount: val?.totalProducts ?? 0,
        valuationNote: hasCostData
          ? `Cost valuation reflects ${val?.costCoveredCount ?? 0} of ${val?.totalProducts ?? 0} non-archived products with recorded pricing.costPrice.`
          : 'Cost valuation is unavailable because pricing.costPrice is not populated on current products.',
      },
      availabilityBreakdown: availabilityRows.map((r) => ({
        availability: r._id,
        count: r.count,
        units: r.units,
      })),
      categoryStockDistribution: categoryStockRaw.map((c) => ({
        categoryId: String(c._id),
        categoryName: c.categoryName,
        productCount: c.productCount,
        totalUnits: c.totalUnits,
        lowStockCount: c.lowStockCount,
        outOfStockCount: c.outOfStockCount,
        sellingValue: round2(c.sellingValue),
      })),
      lowStockProducts: lowStockRaw.map((p) => ({
        productId: String(p._id),
        name: p.name,
        slug: p.slug,
        sku: p.sku,
        stockCount: p.stockCount,
        availability: p.availability,
        sellingPrice: round2(p.pricing?.sellingPrice ?? 0),
      })),
      outOfStockProducts: outOfStockRaw.map((p) => ({
        productId: String(p._id),
        name: p.name,
        slug: p.slug,
        sku: p.sku,
        stockCount: p.stockCount,
        availability: p.availability,
        sellingPrice: round2(p.pricing?.sellingPrice ?? 0),
      })),
    };

    analyticsCache.set(cacheKey, response);
    return response;
  }

  async getPaymentAnalytics(options: AnalyticsQueryOptions): Promise<PaymentAnalyticsResponseDto> {
    const cacheKey = buildAnalyticsCacheKey('payment_analytics', {
      preset: options.range.preset,
      start: options.range.startDate.toISOString(),
      end: options.range.endDate.toISOString(),
      granularity: options.range.granularity,
      tz: options.range.timezone,
      includeTest: options.includeTestPayments,
    });

    if (!options.bypassCache) {
      const cached = analyticsCache.get<PaymentAnalyticsResponseDto>(cacheKey);
      if (cached) {
        return { ...cached, cacheHit: true };
      }
    }

    const { range, includeTestPayments } = options;
    const envFilter = buildPaymentEnvironmentFilter(includeTestPayments);
    const dateFormat = getMongoDateBucketFormat(range.granularity);

    const [summaryRaw, methodRaw, statusRaw, failureRaw, timelineRaw] = await Promise.all([
      PaymentModel.aggregate<{
        totalAttempts: number;
        capturedCount: number;
        failedCount: number;
        cancelledOrExpiredCount: number;
        refundedOrPartialCount: number;
        capturedPaise: number;
        refundedPaise: number;
      }>([
        {
          $match: {
            ...envFilter,
            createdAt: { $gte: range.startDate, $lte: range.endDate },
          },
        },
        {
          $group: {
            _id: null,
            totalAttempts: { $sum: 1 },
            capturedCount: {
              $sum: {
                $cond: [{ $in: ['$status', [...QUALIFYING_REVENUE_PAYMENT_STATUSES]] }, 1, 0],
              },
            },
            failedCount: { $sum: { $cond: [{ $eq: ['$status', 'failed'] }, 1, 0] } },
            cancelledOrExpiredCount: {
              $sum: { $cond: [{ $in: ['$status', ['cancelled', 'expired']] }, 1, 0] },
            },
            refundedOrPartialCount: {
              $sum: { $cond: [{ $in: ['$status', ['refunded', 'partially_refunded']] }, 1, 0] },
            },
            capturedPaise: {
              $sum: {
                $cond: [
                  { $in: ['$status', [...QUALIFYING_REVENUE_PAYMENT_STATUSES]] },
                  '$amountMinor',
                  0,
                ],
              },
            },
            refundedPaise: {
              $sum: {
                $cond: [
                  { $in: ['$status', [...QUALIFYING_REVENUE_PAYMENT_STATUSES]] },
                  '$refundedAmountMinor',
                  0,
                ],
              },
            },
          },
        },
      ]).exec(),
      PaymentModel.aggregate<{
        _id: string;
        attempts: number;
        capturedCount: number;
        failedCount: number;
        capturedPaise: number;
        refundedPaise: number;
      }>([
        {
          $match: {
            ...envFilter,
            createdAt: { $gte: range.startDate, $lte: range.endDate },
          },
        },
        {
          $group: {
            _id: { $ifNull: ['$providerMethod', 'unspecified'] },
            attempts: { $sum: 1 },
            capturedCount: {
              $sum: {
                $cond: [{ $in: ['$status', [...QUALIFYING_REVENUE_PAYMENT_STATUSES]] }, 1, 0],
              },
            },
            failedCount: { $sum: { $cond: [{ $eq: ['$status', 'failed'] }, 1, 0] } },
            capturedPaise: {
              $sum: {
                $cond: [
                  { $in: ['$status', [...QUALIFYING_REVENUE_PAYMENT_STATUSES]] },
                  '$amountMinor',
                  0,
                ],
              },
            },
            refundedPaise: { $sum: '$refundedAmountMinor' },
          },
        },
        { $sort: { attempts: -1 } },
      ]).exec(),
      PaymentModel.aggregate<{ _id: string; count: number; amountMinor: number }>([
        {
          $match: {
            ...envFilter,
            createdAt: { $gte: range.startDate, $lte: range.endDate },
          },
        },
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
            amountMinor: { $sum: '$amountMinor' },
          },
        },
        { $sort: { count: -1 } },
      ]).exec(),
      PaymentModel.aggregate<{ _id: { code: string; reason: string }; count: number }>([
        {
          $match: {
            ...envFilter,
            status: 'failed',
            createdAt: { $gte: range.startDate, $lte: range.endDate },
          },
        },
        {
          $group: {
            _id: {
              code: { $ifNull: ['$failureCode', 'GATEWAY_ERROR'] },
              reason: { $ifNull: ['$failureReason', 'Payment did not complete'] },
            },
            count: { $sum: 1 },
          },
        },
        { $sort: { count: -1 } },
        { $limit: 10 },
      ]).exec(),
      PaymentModel.aggregate<{
        _id: string;
        capturedCount: number;
        failedCount: number;
        capturedPaise: number;
        refundedPaise: number;
      }>([
        {
          $match: {
            ...envFilter,
            createdAt: { $gte: range.startDate, $lte: range.endDate },
          },
        },
        {
          $group: {
            _id: {
              $dateToString: {
                format: dateFormat,
                date: '$createdAt',
                timezone: range.timezone,
              },
            },
            capturedCount: {
              $sum: {
                $cond: [{ $in: ['$status', [...QUALIFYING_REVENUE_PAYMENT_STATUSES]] }, 1, 0],
              },
            },
            failedCount: { $sum: { $cond: [{ $eq: ['$status', 'failed'] }, 1, 0] } },
            capturedPaise: {
              $sum: {
                $cond: [
                  { $in: ['$status', [...QUALIFYING_REVENUE_PAYMENT_STATUSES]] },
                  '$amountMinor',
                  0,
                ],
              },
            },
            refundedPaise: { $sum: '$refundedAmountMinor' },
          },
        },
        { $sort: { _id: 1 } },
      ]).exec(),
    ]);

    const s = summaryRaw[0];
    const attempts = s?.totalAttempts ?? 0;
    const captured = s?.capturedCount ?? 0;
    const failed = s?.failedCount ?? 0;
    const byBucket = new Map(timelineRaw.map((t) => [t._id, t]));

    const response: PaymentAnalyticsResponseDto = {
      range: serializeDateRange(range),
      accountingRules: buildAccountingRulesMetadata(range.timezone, includeTestPayments),
      cacheHit: false,
      generatedAt: new Date().toISOString(),
      summary: {
        totalAttempts: attempts,
        capturedCount: captured,
        failedCount: failed,
        cancelledOrExpiredCount: s?.cancelledOrExpiredCount ?? 0,
        refundedOrPartialCount: s?.refundedOrPartialCount ?? 0,
        successRatePercentage: attempts > 0 ? round2((captured / attempts) * 100) : 0,
        failureRatePercentage: attempts > 0 ? round2((failed / attempts) * 100) : 0,
        capturedAmount: paiseToRupeesRounded(s?.capturedPaise ?? 0),
        refundedAmount: paiseToRupeesRounded(s?.refundedPaise ?? 0),
        netCapturedAmount: paiseToRupeesRounded(
          Math.max(0, (s?.capturedPaise ?? 0) - (s?.refundedPaise ?? 0)),
        ),
      },
      methodBreakdown: methodRaw.map((m) => ({
        method: m._id || 'unspecified',
        attempts: m.attempts,
        capturedCount: m.capturedCount,
        failedCount: m.failedCount,
        capturedAmount: paiseToRupeesRounded(m.capturedPaise),
        refundedAmount: paiseToRupeesRounded(m.refundedPaise),
      })),
      statusBreakdown: statusRaw.map((st) => ({
        status: st._id,
        count: st.count,
        amount: paiseToRupeesRounded(st.amountMinor),
      })),
      failureReasons: failureRaw.map((f) => ({
        code: f._id.code,
        reason: f._id.reason,
        count: f.count,
      })),
      timeline: generateDateBucketSeries(range).map((slot) => {
        const hit = byBucket.get(slot.bucket);
        return {
          bucket: slot.bucket,
          label: slot.label,
          capturedCount: hit?.capturedCount ?? 0,
          failedCount: hit?.failedCount ?? 0,
          capturedAmount: paiseToRupeesRounded(hit?.capturedPaise ?? 0),
          refundedAmount: paiseToRupeesRounded(hit?.refundedPaise ?? 0),
        };
      }),
    };

    analyticsCache.set(cacheKey, response);
    return response;
  }

  async getReviewAnalytics(options: AnalyticsQueryOptions): Promise<ReviewAnalyticsResponseDto> {
    const cacheKey = buildAnalyticsCacheKey('review_analytics', {
      preset: options.range.preset,
      start: options.range.startDate.toISOString(),
      end: options.range.endDate.toISOString(),
    });

    if (!options.bypassCache) {
      const cached = analyticsCache.get<ReviewAnalyticsResponseDto>(cacheKey);
      if (cached) {
        return { ...cached, cacheHit: true };
      }
    }

    const { range } = options;

    const [
      totalReviews,
      reviewsInRange,
      reviewsPrevRange,
      overallRatingStats,
      ratingDistRaw,
      statusRaw,
      topRatedRaw,
      lowestRatedRaw,
      totalQuestions,
      pendingQuestionsCount,
      totalAnswers,
    ] = await Promise.all([
      ProductReviewModel.countDocuments({ isDeleted: false }).exec(),
      ProductReviewModel.countDocuments({
        isDeleted: false,
        createdAt: { $gte: range.startDate, $lte: range.endDate },
      }).exec(),
      ProductReviewModel.countDocuments({
        isDeleted: false,
        createdAt: { $gte: range.previousStartDate, $lte: range.previousEndDate },
      }).exec(),
      ProductReviewModel.aggregate<{
        avgRating: number;
        verifiedCount: number;
      }>([
        { $match: { isDeleted: false, status: 'approved' } },
        {
          $group: {
            _id: null,
            avgRating: { $avg: '$rating' },
            verifiedCount: { $sum: { $cond: ['$verifiedPurchase', 1, 0] } },
          },
        },
      ]).exec(),
      ProductReviewModel.aggregate<{ _id: number; count: number }>([
        { $match: { isDeleted: false, status: 'approved' } },
        { $group: { _id: '$rating', count: { $sum: 1 } } },
        { $sort: { _id: -1 } },
      ]).exec(),
      ProductReviewModel.aggregate<{ _id: string; count: number }>([
        { $match: { isDeleted: false } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]).exec(),
      ProductModel.find({ status: { $ne: 'archived' }, 'rating.count': { $gt: 0 } })
        .select('name slug rating')
        .sort({ 'rating.average': -1, 'rating.count': -1 })
        .limit(8)
        .lean()
        .exec(),
      ProductModel.find({ status: { $ne: 'archived' }, 'rating.count': { $gt: 0 } })
        .select('name slug rating')
        .sort({ 'rating.average': 1, 'rating.count': -1 })
        .limit(8)
        .lean()
        .exec(),
      ProductQuestionModel.countDocuments({ isDeleted: false }).exec(),
      ProductQuestionModel.countDocuments({ isDeleted: false, status: 'pending' }).exec(),
      ProductAnswerModel.countDocuments({ isDeleted: false }).exec(),
    ]);

    const statusMap = new Map(statusRaw.map((s) => [s._id, s.count]));
    const approvedCount = statusMap.get('approved') ?? 0;
    const totalApprovedForRatings = ratingDistRaw.reduce((sum, r) => sum + r.count, 0);
    const verifiedPurchaseCount = overallRatingStats[0]?.verifiedCount ?? 0;

    const ratingDistMap = new Map(ratingDistRaw.map((r) => [r._id, r.count]));
    const ratingDistribution = [5, 4, 3, 2, 1].map((rating) => {
      const count = ratingDistMap.get(rating) ?? 0;
      return {
        rating,
        count,
        sharePercentage:
          totalApprovedForRatings > 0 ? round2((count / totalApprovedForRatings) * 100) : 0,
      };
    });

    const response: ReviewAnalyticsResponseDto = {
      range: serializeDateRange(range),
      cacheHit: false,
      generatedAt: new Date().toISOString(),
      summary: {
        totalReviews,
        reviewsInRange: buildComparisonMetric(reviewsInRange, reviewsPrevRange),
        averageRating: round2(overallRatingStats[0]?.avgRating ?? 0),
        verifiedPurchaseCount,
        verifiedPurchasePercentage:
          approvedCount > 0 ? round2((verifiedPurchaseCount / approvedCount) * 100) : 0,
        pendingModerationCount: statusMap.get('pending') ?? 0,
        flaggedReviewsCount: statusMap.get('flagged') ?? 0,
        hiddenOrRejectedCount: (statusMap.get('hidden') ?? 0) + (statusMap.get('rejected') ?? 0),
        totalQuestions,
        pendingQuestionsCount,
        totalAnswers,
      },
      ratingDistribution,
      statusBreakdown: statusRaw.map((s) => ({ status: s._id, count: s.count })),
      topRatedProducts: topRatedRaw.map((p) => ({
        productId: String(p._id),
        name: p.name,
        slug: p.slug,
        ratingAverage: round2(p.rating?.average ?? 0),
        ratingCount: p.rating?.count ?? 0,
      })),
      lowestRatedProducts: lowestRatedRaw.map((p) => ({
        productId: String(p._id),
        name: p.name,
        slug: p.slug,
        ratingAverage: round2(p.rating?.average ?? 0),
        ratingCount: p.rating?.count ?? 0,
      })),
    };

    analyticsCache.set(cacheKey, response);
    return response;
  }
}

export const adminAnalyticsService = new AdminAnalyticsService();
