import type { Request, Response } from 'express';
import type { PipelineStage } from 'mongoose';
import { recordSecurityAuditEvent } from '../../../authorization/utils/authorization.utils';
import type { AuthenticatedRequest } from '../../../middlewares/auth.middleware';
import { ProductModel } from '../../../modules/products/models/product.model';
import { UserModel } from '../../../modules/users/models/user.model';
import type { PaginationMeta } from '../../../utils/pagination.util';
import { OrderModel } from '../../orders/models/order.model';
import { PaymentModel } from '../../payments/models/payment.model';
import {
  ANALYTICS_CSV_BATCH_SIZE,
  ANALYTICS_MAX_EXPORT_ROWS,
  CANCELLED_OR_RETURNED_ORDER_STATUSES,
  EXPORT_WARNING_ROW_THRESHOLD,
  QUALIFYING_REVENUE_PAYMENT_STATUSES,
} from '../config/analytics-rules.config';
import type {
  ReportColumnDefinitionDto,
  ReportResponseDto,
  ReportRowRecord,
  ReportType,
} from '../types/analytics.types';
import {
  buildAccountingRulesMetadata,
  buildOrderEnvironmentFilterStages,
  buildPaymentEnvironmentFilter,
  escapeRegex,
  paiseToRupeesRounded,
  round2,
  toObjectId,
} from '../utils/analytics-aggregation.helpers';
import { formatCsvDataRow, formatCsvHeaderRow } from '../utils/csv-export.util';
import {
  generateDateBucketSeries,
  getMongoDateBucketFormat,
  serializeDateRange,
} from '../utils/date-range.util';
import type { ReportQueryOptions } from '../validators/analytics.validator';

interface BuiltReportData {
  readonly title: string;
  readonly description: string;
  readonly columns: readonly ReportColumnDefinitionDto[];
  readonly summaryTotals: Readonly<Record<string, string | number>>;
  readonly rows: readonly ReportRowRecord[];
  readonly totalRows: number;
}

const REPORT_METADATA: Readonly<
  Record<
    ReportType,
    {
      readonly title: string;
      readonly description: string;
      readonly columns: readonly ReportColumnDefinitionDto[];
    }
  >
> = {
  sales: {
    title: 'Sales & Revenue Summary Report',
    description:
      'Time-bucketed verified revenue, refunds, net revenue, discounts, shipping, and tax metrics.',
    columns: [
      { key: 'bucket', label: 'Period Bucket', format: 'text' },
      { key: 'ordersCount', label: 'Paid Orders', format: 'number' },
      { key: 'grossRevenue', label: 'Gross Revenue (INR)', format: 'currency' },
      { key: 'refundedAmount', label: 'Refunds (INR)', format: 'currency' },
      { key: 'netRevenue', label: 'Net Revenue (INR)', format: 'currency' },
      { key: 'discountsTotal', label: 'Discounts (INR)', format: 'currency' },
      { key: 'shippingTotal', label: 'Shipping (INR)', format: 'currency' },
      { key: 'taxTotal', label: 'Tax (INR)', format: 'currency' },
    ],
  },
  orders: {
    title: 'Orders Report',
    description: 'Order ledger with customer name, fulfillment status, payment status, and totals.',
    columns: [
      { key: 'orderNumber', label: 'Order Number', format: 'text' },
      { key: 'createdAt', label: 'Order Date', format: 'date' },
      { key: 'customerName', label: 'Customer', format: 'text' },
      { key: 'customerEmail', label: 'Customer Email', format: 'text' },
      { key: 'fulfillmentStatus', label: 'Fulfillment Status', format: 'status' },
      { key: 'paymentStatus', label: 'Payment Status', format: 'status' },
      { key: 'paymentMethod', label: 'Payment Method', format: 'text' },
      { key: 'itemCount', label: 'Items', format: 'number' },
      { key: 'grandTotal', label: 'Grand Total (INR)', format: 'currency' },
    ],
  },
  products: {
    title: 'Product Performance & Inventory Report',
    description: 'Catalog units sold, sales revenue, average rating, stock count, and status.',
    columns: [
      { key: 'sku', label: 'SKU', format: 'text' },
      { key: 'name', label: 'Product Name', format: 'text' },
      { key: 'categoryName', label: 'Category', format: 'text' },
      { key: 'brandName', label: 'Brand', format: 'text' },
      { key: 'sellingPrice', label: 'Selling Price (INR)', format: 'currency' },
      { key: 'unitsSold', label: 'Units Sold', format: 'number' },
      { key: 'revenue', label: 'Sales Revenue (INR)', format: 'currency' },
      { key: 'stockCount', label: 'Stock Units', format: 'number' },
      { key: 'availability', label: 'Availability', format: 'status' },
      { key: 'ratingAverage', label: 'Avg Rating', format: 'number' },
    ],
  },
  customers: {
    title: 'Customer Directory & Spend Report',
    description:
      'Safe customer analytics excluding sensitive credentials: account status, orders, and lifetime value.',
    columns: [
      { key: 'name', label: 'Customer Name', format: 'text' },
      { key: 'email', label: 'Email', format: 'text' },
      { key: 'accountStatus', label: 'Account Status', format: 'status' },
      { key: 'emailVerified', label: 'Email Verified', format: 'text' },
      { key: 'orderCount', label: 'Paid Orders', format: 'number' },
      { key: 'totalSpent', label: 'Total Spend (INR)', format: 'currency' },
      { key: 'lastOrderAt', label: 'Last Order Date', format: 'date' },
      { key: 'createdAt', label: 'Joined Date', format: 'date' },
    ],
  },
  payments: {
    title: 'Payments & Refunds Report',
    description:
      'Gateway transactions, verification state, payment methods, refunded amounts, and failure reasons.',
    columns: [
      { key: 'paymentReference', label: 'Payment Reference', format: 'text' },
      { key: 'createdAt', label: 'Created Date', format: 'date' },
      { key: 'customerEmail', label: 'Customer Email', format: 'text' },
      { key: 'provider', label: 'Provider', format: 'text' },
      { key: 'environment', label: 'Environment', format: 'status' },
      { key: 'providerMethod', label: 'Method', format: 'text' },
      { key: 'status', label: 'Payment Status', format: 'status' },
      { key: 'verificationStatus', label: 'Verification', format: 'status' },
      { key: 'amount', label: 'Amount (INR)', format: 'currency' },
      { key: 'refundedAmount', label: 'Refunded (INR)', format: 'currency' },
    ],
  },
};

function buildPaginationMeta(page: number, limit: number, total: number): PaginationMeta {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return {
    currentPage: page,
    totalPages,
    totalProducts: total,
    limit,
    hasNextPage: page < totalPages,
    hasPreviousPage: page > 1,
  };
}

export class AdminReportsService {
  private async querySalesReport(
    options: ReportQueryOptions,
    skip: number,
    limit: number,
  ): Promise<BuiltReportData> {
    const meta = REPORT_METADATA.sales;
    const { range, includeTestPayments } = options;
    const dateFormat = getMongoDateBucketFormat(range.granularity);
    const envFilter = buildPaymentEnvironmentFilter(includeTestPayments);
    const envStages = buildOrderEnvironmentFilterStages(includeTestPayments);

    const [paymentBuckets, orderBuckets] = await Promise.all([
      PaymentModel.aggregate<{
        _id: string;
        grossPaise: number;
        refundedPaise: number;
      }>([
        { $addFields: { effectivePaidAt: { $ifNull: ['$paidAt', '$createdAt'] } } },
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
          },
        },
      ]).exec(),
      OrderModel.aggregate<{
        _id: string;
        ordersCount: number;
        discountsPaise: number;
        shippingPaise: number;
        taxPaise: number;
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
            _id: {
              $dateToString: { format: dateFormat, date: '$createdAt', timezone: range.timezone },
            },
            ordersCount: { $sum: 1 },
            discountsPaise: {
              $sum: { $add: ['$pricing.itemDiscountsPaise', '$pricing.couponDiscountPaise'] },
            },
            shippingPaise: { $sum: '$pricing.shippingChargesPaise' },
            taxPaise: { $sum: '$pricing.taxAmountPaise' },
          },
        },
      ]).exec(),
    ]);

    const payMap = new Map(paymentBuckets.map((b) => [b._id, b]));
    const ordMap = new Map(orderBuckets.map((b) => [b._id, b]));

    const allRows = generateDateBucketSeries(range).map((slot) => {
      const p = payMap.get(slot.bucket);
      const o = ordMap.get(slot.bucket);
      const grossPaise = p?.grossPaise ?? 0;
      const refundedPaise = p?.refundedPaise ?? 0;
      return {
        bucket: slot.bucket,
        ordersCount: o?.ordersCount ?? 0,
        grossRevenue: paiseToRupeesRounded(grossPaise),
        refundedAmount: paiseToRupeesRounded(refundedPaise),
        netRevenue: paiseToRupeesRounded(Math.max(0, grossPaise - refundedPaise)),
        discountsTotal: paiseToRupeesRounded(o?.discountsPaise ?? 0),
        shippingTotal: paiseToRupeesRounded(o?.shippingPaise ?? 0),
        taxTotal: paiseToRupeesRounded(o?.taxPaise ?? 0),
      };
    });

    const dir = options.sortOrder === 'asc' ? 1 : -1;
    const sorted = [...allRows].sort((a, b) => {
      const av = a[options.sortBy as keyof typeof a] ?? '';
      const bv = b[options.sortBy as keyof typeof b] ?? '';
      if (typeof av === 'number' && typeof bv === 'number') {
        return (av - bv) * dir;
      }
      return String(av).localeCompare(String(bv)) * dir;
    });

    const summaryTotals = allRows.reduce(
      (acc, r) => ({
        ordersCount: acc.ordersCount + r.ordersCount,
        grossRevenue: round2(acc.grossRevenue + r.grossRevenue),
        refundedAmount: round2(acc.refundedAmount + r.refundedAmount),
        netRevenue: round2(acc.netRevenue + r.netRevenue),
        discountsTotal: round2(acc.discountsTotal + r.discountsTotal),
        shippingTotal: round2(acc.shippingTotal + r.shippingTotal),
        taxTotal: round2(acc.taxTotal + r.taxTotal),
      }),
      {
        ordersCount: 0,
        grossRevenue: 0,
        refundedAmount: 0,
        netRevenue: 0,
        discountsTotal: 0,
        shippingTotal: 0,
        taxTotal: 0,
      },
    );

    return {
      title: meta.title,
      description: meta.description,
      columns: meta.columns,
      summaryTotals,
      rows: sorted.slice(skip, skip + limit),
      totalRows: sorted.length,
    };
  }

  private async queryOrdersReport(
    options: ReportQueryOptions,
    skip: number,
    limit: number,
  ): Promise<BuiltReportData> {
    const meta = REPORT_METADATA.orders;
    const { range, includeTestPayments, status, paymentMethod, search, sortBy, sortOrder } =
      options;

    const baseMatch: Record<string, unknown> = {
      createdAt: { $gte: range.startDate, $lte: range.endDate },
    };
    if (status) {
      baseMatch['fulfillmentStatus'] = status;
    }
    if (paymentMethod) {
      baseMatch['paymentSnapshot.method'] = paymentMethod;
    }

    const envStages = buildOrderEnvironmentFilterStages(includeTestPayments);
    const searchStages: PipelineStage[] = [];
    if (search) {
      const regex = new RegExp(escapeRegex(search), 'i');
      searchStages.push({
        $match: {
          $or: [
            { orderNumber: regex },
            { 'customerDoc.email': regex },
            { 'customerDoc.firstName': regex },
            { 'customerDoc.lastName': regex },
          ],
        },
      });
    }

    const sortDir = sortOrder === 'asc' ? 1 : -1;
    const sortMap: Readonly<Record<string, Record<string, 1 | -1>>> = {
      createdAt: { createdAt: sortDir },
      grandTotal: { 'pricing.grandTotalPaise': sortDir, createdAt: -1 },
      orderNumber: { orderNumber: sortDir },
      fulfillmentStatus: { fulfillmentStatus: sortDir, createdAt: -1 },
    };

    const [result] = await OrderModel.aggregate<{
      rows: {
        orderNumber: string;
        createdAt: Date;
        fulfillmentStatus: string;
        paymentStatus: string;
        paymentMethod: string | null;
        itemCount: number;
        grandTotalPaise: number;
        firstName: string | null;
        lastName: string | null;
        email: string | null;
      }[];
      totals: { totalRows: number; totalGrandPaise: number; totalItems: number }[];
    }>([
      { $match: baseMatch },
      ...envStages,
      {
        $lookup: {
          from: 'users',
          localField: 'user',
          foreignField: '_id',
          pipeline: [{ $project: { firstName: 1, lastName: 1, email: 1 } }],
          as: 'customerDoc',
        },
      },
      ...searchStages,
      {
        $facet: {
          rows: [
            { $sort: sortMap[sortBy] ?? { createdAt: -1 } },
            { $skip: skip },
            { $limit: limit },
            {
              $project: {
                _id: 0,
                orderNumber: 1,
                createdAt: 1,
                fulfillmentStatus: 1,
                paymentStatus: '$paymentSnapshot.status',
                paymentMethod: { $ifNull: ['$paymentSnapshot.method', 'unspecified'] },
                itemCount: { $size: '$items' },
                grandTotalPaise: '$pricing.grandTotalPaise',
                firstName: { $arrayElemAt: ['$customerDoc.firstName', 0] },
                lastName: { $arrayElemAt: ['$customerDoc.lastName', 0] },
                email: { $arrayElemAt: ['$customerDoc.email', 0] },
              },
            },
          ],
          totals: [
            {
              $group: {
                _id: null,
                totalRows: { $sum: 1 },
                totalGrandPaise: { $sum: '$pricing.grandTotalPaise' },
                totalItems: { $sum: { $size: '$items' } },
              },
            },
          ],
        },
      },
    ]).exec();

    const tot = result?.totals[0];
    return {
      title: meta.title,
      description: meta.description,
      columns: meta.columns,
      summaryTotals: {
        ordersCount: tot?.totalRows ?? 0,
        totalItems: tot?.totalItems ?? 0,
        grandTotal: paiseToRupeesRounded(tot?.totalGrandPaise ?? 0),
      },
      rows: (result?.rows ?? []).map((r) => ({
        orderNumber: r.orderNumber,
        createdAt: new Date(r.createdAt).toISOString(),
        customerName: `${r.firstName ?? ''} ${r.lastName ?? ''}`.trim() || 'Customer',
        customerEmail: r.email ?? '',
        fulfillmentStatus: r.fulfillmentStatus,
        paymentStatus: r.paymentStatus,
        paymentMethod: r.paymentMethod ?? 'unspecified',
        itemCount: r.itemCount,
        grandTotal: paiseToRupeesRounded(r.grandTotalPaise),
      })),
      totalRows: tot?.totalRows ?? 0,
    };
  }

  private async queryProductsReport(
    options: ReportQueryOptions,
    skip: number,
    limit: number,
  ): Promise<BuiltReportData> {
    const meta = REPORT_METADATA.products;
    const { range, includeTestPayments, status, categoryId, brandId, search, sortBy, sortOrder } =
      options;

    const productMatch: Record<string, unknown> = {};
    if (status) {
      productMatch['availability'] = status;
    } else {
      productMatch['status'] = { $ne: 'archived' };
    }
    if (categoryId) {
      productMatch['category'] = toObjectId(categoryId);
    }
    if (brandId) {
      productMatch['brand'] = toObjectId(brandId);
    }
    if (search) {
      const regex = new RegExp(escapeRegex(search), 'i');
      productMatch['$or'] = [{ name: regex }, { sku: regex }];
    }

    const envStages = buildOrderEnvironmentFilterStages(includeTestPayments);
    const sortDir = sortOrder === 'asc' ? 1 : -1;
    const sortMap: Readonly<Record<string, Record<string, 1 | -1>>> = {
      revenue: { revenuePaise: sortDir, unitsSold: sortDir, name: 1 },
      unitsSold: { unitsSold: sortDir, revenuePaise: sortDir, name: 1 },
      name: { name: sortDir },
      stockCount: { stockCount: sortDir, name: 1 },
      ratingAverage: { ratingAverage: sortDir, name: 1 },
    };

    const [result] = await ProductModel.aggregate<{
      rows: {
        sku: string;
        name: string;
        categoryName: string;
        brandName: string;
        sellingPrice: number;
        unitsSold: number;
        revenuePaise: number;
        stockCount: number;
        availability: string;
        ratingAverage: number;
      }[];
      totals: {
        totalRows: number;
        totalUnitsSold: number;
        totalRevenuePaise: number;
        totalStock: number;
      }[];
    }>([
      { $match: productMatch },
      {
        $lookup: {
          from: 'categories',
          localField: 'category',
          foreignField: '_id',
          pipeline: [{ $project: { name: 1 } }],
          as: 'categoryDoc',
        },
      },
      {
        $lookup: {
          from: 'brands',
          localField: 'brand',
          foreignField: '_id',
          pipeline: [{ $project: { name: 1 } }],
          as: 'brandDoc',
        },
      },
      {
        $lookup: {
          from: 'orders',
          let: { prodId: '$_id' },
          pipeline: [
            {
              $match: {
                createdAt: { $gte: range.startDate, $lte: range.endDate },
                fulfillmentStatus: { $nin: [...CANCELLED_OR_RETURNED_ORDER_STATUSES] },
                'paymentSnapshot.status': { $in: ['captured', 'partially_refunded'] },
              },
            },
            ...envStages,
            { $unwind: '$items' },
            { $match: { $expr: { $eq: ['$items.product', '$$prodId'] } } },
            {
              $group: {
                _id: null,
                unitsSold: { $sum: '$items.quantity' },
                revenuePaise: { $sum: '$items.lineTotalPaise' },
              },
            },
          ],
          as: 'salesAgg',
        },
      },
      {
        $project: {
          _id: 0,
          sku: 1,
          name: 1,
          categoryName: {
            $ifNull: [{ $arrayElemAt: ['$categoryDoc.name', 0] }, 'Uncategorized'],
          },
          brandName: {
            $ifNull: [{ $arrayElemAt: ['$brandDoc.name', 0] }, 'Unbranded'],
          },
          sellingPrice: { $ifNull: ['$pricing.sellingPrice', 0] },
          unitsSold: { $ifNull: [{ $arrayElemAt: ['$salesAgg.unitsSold', 0] }, 0] },
          revenuePaise: { $ifNull: [{ $arrayElemAt: ['$salesAgg.revenuePaise', 0] }, 0] },
          stockCount: 1,
          availability: 1,
          ratingAverage: { $ifNull: ['$rating.average', 0] },
        },
      },
      {
        $facet: {
          rows: [
            { $sort: sortMap[sortBy] ?? { revenuePaise: -1 } },
            { $skip: skip },
            { $limit: limit },
          ],
          totals: [
            {
              $group: {
                _id: null,
                totalRows: { $sum: 1 },
                totalUnitsSold: { $sum: '$unitsSold' },
                totalRevenuePaise: { $sum: '$revenuePaise' },
                totalStock: { $sum: '$stockCount' },
              },
            },
          ],
        },
      },
    ]).exec();

    const tot = result?.totals[0];
    return {
      title: meta.title,
      description: meta.description,
      columns: meta.columns,
      summaryTotals: {
        productsCount: tot?.totalRows ?? 0,
        unitsSold: tot?.totalUnitsSold ?? 0,
        revenue: paiseToRupeesRounded(tot?.totalRevenuePaise ?? 0),
        totalStockUnits: tot?.totalStock ?? 0,
      },
      rows: (result?.rows ?? []).map((r) => ({
        sku: r.sku,
        name: r.name,
        categoryName: r.categoryName,
        brandName: r.brandName,
        sellingPrice: round2(r.sellingPrice),
        unitsSold: r.unitsSold,
        revenue: paiseToRupeesRounded(r.revenuePaise),
        stockCount: r.stockCount,
        availability: r.availability,
        ratingAverage: round2(r.ratingAverage),
      })),
      totalRows: tot?.totalRows ?? 0,
    };
  }

  private async queryCustomersReport(
    options: ReportQueryOptions,
    skip: number,
    limit: number,
  ): Promise<BuiltReportData> {
    const meta = REPORT_METADATA.customers;
    const { range, includeTestPayments, status, search, sortBy, sortOrder } = options;

    const userMatch: Record<string, unknown> = { roles: 'customer' };
    if (status) {
      userMatch['accountStatus'] = status;
    }
    if (search) {
      const regex = new RegExp(escapeRegex(search), 'i');
      userMatch['$or'] = [{ firstName: regex }, { lastName: regex }, { email: regex }];
    }

    const envStages = buildOrderEnvironmentFilterStages(includeTestPayments);
    const sortDir = sortOrder === 'asc' ? 1 : -1;
    const sortMap: Readonly<Record<string, Record<string, 1 | -1>>> = {
      totalSpent: { totalSpentPaise: sortDir, orderCount: sortDir, createdAt: -1 },
      orderCount: { orderCount: sortDir, totalSpentPaise: sortDir },
      createdAt: { createdAt: sortDir },
      name: { firstName: sortDir, lastName: sortDir },
    };

    const [result] = await UserModel.aggregate<{
      rows: {
        firstName: string;
        lastName: string;
        email: string;
        accountStatus: string;
        emailVerified: boolean;
        createdAt: Date;
        orderCount: number;
        totalSpentPaise: number;
        lastOrderAt: Date | null;
      }[];
      totals: { totalRows: number; totalSpentPaise: number; totalOrders: number }[];
    }>([
      { $match: userMatch },
      {
        $lookup: {
          from: 'orders',
          let: { userId: '$_id' },
          pipeline: [
            {
              $match: {
                $expr: { $eq: ['$user', '$$userId'] },
                createdAt: { $gte: range.startDate, $lte: range.endDate },
                fulfillmentStatus: { $nin: [...CANCELLED_OR_RETURNED_ORDER_STATUSES] },
                'paymentSnapshot.status': { $in: ['captured', 'partially_refunded'] },
              },
            },
            ...envStages,
            {
              $group: {
                _id: null,
                orderCount: { $sum: 1 },
                totalSpentPaise: { $sum: '$pricing.grandTotalPaise' },
                lastOrderAt: { $max: '$createdAt' },
              },
            },
          ],
          as: 'orderStats',
        },
      },
      {
        $project: {
          _id: 0,
          firstName: 1,
          lastName: 1,
          email: 1,
          accountStatus: 1,
          emailVerified: 1,
          createdAt: 1,
          orderCount: { $ifNull: [{ $arrayElemAt: ['$orderStats.orderCount', 0] }, 0] },
          totalSpentPaise: { $ifNull: [{ $arrayElemAt: ['$orderStats.totalSpentPaise', 0] }, 0] },
          lastOrderAt: { $ifNull: [{ $arrayElemAt: ['$orderStats.lastOrderAt', 0] }, null] },
        },
      },
      {
        $facet: {
          rows: [
            { $sort: sortMap[sortBy] ?? { totalSpentPaise: -1 } },
            { $skip: skip },
            { $limit: limit },
          ],
          totals: [
            {
              $group: {
                _id: null,
                totalRows: { $sum: 1 },
                totalSpentPaise: { $sum: '$totalSpentPaise' },
                totalOrders: { $sum: '$orderCount' },
              },
            },
          ],
        },
      },
    ]).exec();

    const tot = result?.totals[0];
    return {
      title: meta.title,
      description: meta.description,
      columns: meta.columns,
      summaryTotals: {
        customersCount: tot?.totalRows ?? 0,
        totalOrders: tot?.totalOrders ?? 0,
        totalSpent: paiseToRupeesRounded(tot?.totalSpentPaise ?? 0),
      },
      rows: (result?.rows ?? []).map((r) => ({
        name: `${r.firstName} ${r.lastName}`.trim(),
        email: r.email,
        accountStatus: r.accountStatus,
        emailVerified: r.emailVerified ? 'Yes' : 'No',
        orderCount: r.orderCount,
        totalSpent: paiseToRupeesRounded(r.totalSpentPaise),
        lastOrderAt: r.lastOrderAt ? new Date(r.lastOrderAt).toISOString() : '',
        createdAt: new Date(r.createdAt).toISOString(),
      })),
      totalRows: tot?.totalRows ?? 0,
    };
  }

  private async queryPaymentsReport(
    options: ReportQueryOptions,
    skip: number,
    limit: number,
  ): Promise<BuiltReportData> {
    const meta = REPORT_METADATA.payments;
    const { range, includeTestPayments, status, paymentMethod, search, sortBy, sortOrder } =
      options;

    const matchStage: Record<string, unknown> = {
      ...buildPaymentEnvironmentFilter(includeTestPayments),
      createdAt: { $gte: range.startDate, $lte: range.endDate },
    };
    if (status) {
      matchStage['status'] = status;
    }
    if (paymentMethod) {
      matchStage['providerMethod'] = paymentMethod;
    }

    const searchStages: PipelineStage[] = [];
    if (search) {
      const regex = new RegExp(escapeRegex(search), 'i');
      searchStages.push({
        $match: {
          $or: [
            { paymentReference: regex },
            { providerOrderId: regex },
            { 'customerDoc.email': regex },
          ],
        },
      });
    }

    const sortDir = sortOrder === 'asc' ? 1 : -1;
    const sortMap: Readonly<Record<string, Record<string, 1 | -1>>> = {
      createdAt: { createdAt: sortDir },
      amount: { amountMinor: sortDir, createdAt: -1 },
      status: { status: sortDir, createdAt: -1 },
    };

    const [result] = await PaymentModel.aggregate<{
      rows: {
        paymentReference: string;
        createdAt: Date;
        provider: string;
        environment: string;
        providerMethod: string | null;
        status: string;
        verificationStatus: string;
        amountMinor: number;
        refundedAmountMinor: number;
        email: string | null;
      }[];
      totals: {
        totalRows: number;
        totalAmountMinor: number;
        totalRefundedMinor: number;
      }[];
    }>([
      { $match: matchStage },
      {
        $lookup: {
          from: 'users',
          localField: 'user',
          foreignField: '_id',
          pipeline: [{ $project: { email: 1 } }],
          as: 'customerDoc',
        },
      },
      ...searchStages,
      {
        $facet: {
          rows: [
            { $sort: sortMap[sortBy] ?? { createdAt: -1 } },
            { $skip: skip },
            { $limit: limit },
            {
              $project: {
                _id: 0,
                paymentReference: 1,
                createdAt: 1,
                provider: 1,
                environment: 1,
                providerMethod: { $ifNull: ['$providerMethod', 'unspecified'] },
                status: 1,
                verificationStatus: 1,
                amountMinor: 1,
                refundedAmountMinor: 1,
                email: { $arrayElemAt: ['$customerDoc.email', 0] },
              },
            },
          ],
          totals: [
            {
              $group: {
                _id: null,
                totalRows: { $sum: 1 },
                totalAmountMinor: { $sum: '$amountMinor' },
                totalRefundedMinor: { $sum: '$refundedAmountMinor' },
              },
            },
          ],
        },
      },
    ]).exec();

    const tot = result?.totals[0];
    return {
      title: meta.title,
      description: meta.description,
      columns: meta.columns,
      summaryTotals: {
        paymentsCount: tot?.totalRows ?? 0,
        totalAmount: paiseToRupeesRounded(tot?.totalAmountMinor ?? 0),
        totalRefunded: paiseToRupeesRounded(tot?.totalRefundedMinor ?? 0),
      },
      rows: (result?.rows ?? []).map((r) => ({
        paymentReference: r.paymentReference,
        createdAt: new Date(r.createdAt).toISOString(),
        customerEmail: r.email ?? '',
        provider: r.provider,
        environment: r.environment,
        providerMethod: r.providerMethod ?? 'unspecified',
        status: r.status,
        verificationStatus: r.verificationStatus,
        amount: paiseToRupeesRounded(r.amountMinor),
        refundedAmount: paiseToRupeesRounded(r.refundedAmountMinor),
      })),
      totalRows: tot?.totalRows ?? 0,
    };
  }

  private async runReportSlice(
    options: ReportQueryOptions,
    skip: number,
    limit: number,
  ): Promise<BuiltReportData> {
    switch (options.reportType) {
      case 'sales':
        return this.querySalesReport(options, skip, limit);
      case 'orders':
        return this.queryOrdersReport(options, skip, limit);
      case 'products':
        return this.queryProductsReport(options, skip, limit);
      case 'customers':
        return this.queryCustomersReport(options, skip, limit);
      case 'payments':
        return this.queryPaymentsReport(options, skip, limit);
    }
  }

  async getReport(options: ReportQueryOptions): Promise<ReportResponseDto> {
    const skip = (options.page - 1) * options.limit;
    const built = await this.runReportSlice(options, skip, options.limit);

    return {
      reportType: options.reportType,
      title: built.title,
      description: built.description,
      range: serializeDateRange(options.range),
      accountingRules: buildAccountingRulesMetadata(
        options.range.timezone,
        options.includeTestPayments,
      ),
      columns: built.columns,
      rows: built.rows,
      summaryTotals: built.summaryTotals,
      pagination: buildPaginationMeta(options.page, options.limit, built.totalRows),
      exportLimits: {
        maxExportRows: ANALYTICS_MAX_EXPORT_ROWS,
        warningRowThreshold: EXPORT_WARNING_ROW_THRESHOLD,
        format: 'csv',
      },
      generatedAt: new Date().toISOString(),
    };
  }

  async streamReportCsvExport(
    options: ReportQueryOptions,
    req: Request,
    res: Response,
  ): Promise<void> {
    const authUser = (req as AuthenticatedRequest).auth?.user;
    const firstBatchSize = Math.min(ANALYTICS_CSV_BATCH_SIZE, options.maxExportRows);
    const firstBatch = await this.runReportSlice(options, 0, firstBatchSize);

    const totalMatched = firstBatch.totalRows;
    const exportCap = options.maxExportRows;
    const expectedRowCount = Math.min(totalMatched, exportCap);
    const truncated = totalMatched > exportCap;

    const dateStamp = new Date().toISOString().slice(0, 10);
    const safeFileName = `${options.reportType}-report-${dateStamp}.csv`;

    res.status(200);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFileName}"`);
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('X-Export-Row-Count', String(expectedRowCount));
    res.setHeader('X-Export-Total-Matched', String(totalMatched));
    res.setHeader('X-Export-Truncated', truncated ? 'true' : 'false');

    res.write(formatCsvHeaderRow(firstBatch.columns));

    let writtenRows = 0;
    for (const row of firstBatch.rows) {
      if (writtenRows >= exportCap) {
        break;
      }
      res.write(formatCsvDataRow(firstBatch.columns, row));
      writtenRows += 1;
    }

    let offset = firstBatch.rows.length;
    while (offset < expectedRowCount && writtenRows < exportCap) {
      const nextChunkSize = Math.min(ANALYTICS_CSV_BATCH_SIZE, exportCap - writtenRows);
      const nextBatch = await this.runReportSlice(options, offset, nextChunkSize);
      if (nextBatch.rows.length === 0) {
        break;
      }
      for (const row of nextBatch.rows) {
        if (writtenRows >= exportCap) {
          break;
        }
        res.write(formatCsvDataRow(nextBatch.columns, row));
        writtenRows += 1;
      }
      offset += nextBatch.rows.length;
    }

    await recordSecurityAuditEvent(req, {
      eventType: 'report_exported',
      actorUserId: authUser?.id ?? null,
      action: `export_csv_${options.reportType}`,
      targetResource: req.originalUrl,
      outcome: 'success',
      reason: `Exported ${writtenRows} CSV rows (matched=${totalMatched}, truncated=${truncated}, preset=${options.range.preset})`,
    });

    res.end();
  }
}

export const adminReportsService = new AdminReportsService();
