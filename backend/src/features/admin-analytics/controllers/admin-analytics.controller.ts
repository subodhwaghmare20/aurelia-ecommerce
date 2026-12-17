import type { NextFunction, Request, Response } from 'express';
import { authorizationService } from '../../../authorization/services/authorization.service';
import {
  buildAuthorizedSubject,
  recordSecurityAuditEvent,
} from '../../../authorization/utils/authorization.utils';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import { sendSuccessResponse } from '../../../utils/api-response.util';
import type { Permission } from '../../../authorization/constants/permissions';
import { adminAnalyticsService } from '../services/admin-analytics.service';
import { adminReportsService } from '../services/admin-reports.service';
import type { ReportType } from '../types/analytics.types';
import { analyticsCache } from '../utils/analytics-cache.util';
import {
  parseAnalyticsQuery,
  parseReportQuery,
  parseReportType,
} from '../validators/analytics.validator';

const REPORT_REQUIRED_RESOURCE_PERMISSION: Readonly<Record<ReportType, Permission>> = {
  sales: 'payments:read',
  orders: 'orders:read',
  products: 'products:read',
  customers: 'customers:read',
  payments: 'payments:read',
};

function assertReportResourcePermission(req: Request, reportType: ReportType): void {
  const subject = buildAuthorizedSubject(req);
  if (!subject) {
    throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
  }
  const requiredResourcePermission = REPORT_REQUIRED_RESOURCE_PERMISSION[reportType];
  if (!authorizationService.hasPermission(subject, requiredResourcePermission)) {
    void recordSecurityAuditEvent(req, {
      eventType: 'permission_denied',
      actorUserId: subject.id,
      action: `report(${reportType}):requires(${requiredResourcePermission})`,
      targetResource: req.originalUrl,
      outcome: 'blocked',
      reason: 'Actor lacks resource permission for requested report type',
    });
    throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Access denied: insufficient permissions for report');
  }
}

export const adminAnalyticsController = {
  getDashboardSummary: async (req: Request, res: Response): Promise<void> => {
    const queryOptions = parseAnalyticsQuery(req.query);
    const data = await adminAnalyticsService.getDashboardSummary(queryOptions);
    sendSuccessResponse(res, data, 'Admin dashboard summary fetched successfully', HTTP_STATUS.OK);
  },

  getRevenueAnalytics: async (req: Request, res: Response): Promise<void> => {
    const queryOptions = parseAnalyticsQuery(req.query);
    const data = await adminAnalyticsService.getRevenueAnalytics(queryOptions);
    sendSuccessResponse(res, data, 'Revenue analytics fetched successfully', HTTP_STATUS.OK);
  },

  getOrderAnalytics: async (req: Request, res: Response): Promise<void> => {
    const queryOptions = parseAnalyticsQuery(req.query);
    const data = await adminAnalyticsService.getOrderAnalytics(queryOptions);
    sendSuccessResponse(res, data, 'Order analytics fetched successfully', HTTP_STATUS.OK);
  },

  getProductAnalytics: async (req: Request, res: Response): Promise<void> => {
    const queryOptions = parseAnalyticsQuery(req.query);
    const data = await adminAnalyticsService.getProductAnalytics(queryOptions);
    sendSuccessResponse(res, data, 'Product analytics fetched successfully', HTTP_STATUS.OK);
  },

  getCustomerAnalytics: async (req: Request, res: Response): Promise<void> => {
    const queryOptions = parseAnalyticsQuery(req.query);
    const data = await adminAnalyticsService.getCustomerAnalytics(queryOptions);
    sendSuccessResponse(res, data, 'Customer analytics fetched successfully', HTTP_STATUS.OK);
  },

  getInventoryAnalytics: async (req: Request, res: Response): Promise<void> => {
    const queryOptions = parseAnalyticsQuery(req.query);
    const data = await adminAnalyticsService.getInventoryAnalytics(queryOptions);
    sendSuccessResponse(res, data, 'Inventory analytics fetched successfully', HTTP_STATUS.OK);
  },

  getPaymentAnalytics: async (req: Request, res: Response): Promise<void> => {
    const queryOptions = parseAnalyticsQuery(req.query);
    const data = await adminAnalyticsService.getPaymentAnalytics(queryOptions);
    sendSuccessResponse(res, data, 'Payment analytics fetched successfully', HTTP_STATUS.OK);
  },

  getReviewAnalytics: async (req: Request, res: Response): Promise<void> => {
    const queryOptions = parseAnalyticsQuery(req.query);
    const data = await adminAnalyticsService.getReviewAnalytics(queryOptions);
    sendSuccessResponse(res, data, 'Review analytics fetched successfully', HTTP_STATUS.OK);
  },

  getReport: async (
    req: Request,
    res: Response,
    _next: NextFunction,
    fixedType?: ReportType,
  ): Promise<void> => {
    const reportType = fixedType ?? parseReportType(req.params['reportType']);
    assertReportResourcePermission(req, reportType);
    const options = parseReportQuery(reportType, req.query);
    const data = await adminReportsService.getReport(options);
    sendSuccessResponse(res, data, `${data.title} generated successfully`, HTTP_STATUS.OK);
  },

  exportReportCsv: async (req: Request, res: Response): Promise<void> => {
    const reportType = parseReportType(req.params['reportType']);
    assertReportResourcePermission(req, reportType);
    const options = parseReportQuery(reportType, req.query);
    await adminReportsService.streamReportCsvExport(options, req, res);
  },

  invalidateCache: (_req: Request, res: Response): void => {
    analyticsCache.clear();
    sendSuccessResponse(res, { cleared: true }, 'Analytics cache cleared', HTTP_STATUS.OK);
  },
};
