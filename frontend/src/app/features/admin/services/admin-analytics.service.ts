import { DOCUMENT } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, type Observable } from 'rxjs';
import { API_CONFIG } from '../../../core/config/api.config';
import type { ApiSuccessResponse } from '../../../core/models/api-response.model';
import { PlatformService } from '../../../core/services/platform.service';
import type {
  CsvExportDownloadResult,
  CustomerAnalyticsResponse,
  DashboardSummaryResponse,
  DateRangeFilterState,
  InventoryAnalyticsResponse,
  OrderAnalyticsResponse,
  PaymentAnalyticsResponse,
  PerformanceMetricsSnapshot,
  ProductAnalyticsResponse,
  ReportQueryParams,
  ReportResponse,
  ReportType,
  RevenueAnalyticsResponse,
  ReviewAnalyticsResponse,
} from '../models/admin-analytics.models';

@Injectable({ providedIn: 'root' })
export class AdminAnalyticsService {
  private readonly http = inject(HttpClient);
  private readonly apiConfig = inject(API_CONFIG);
  private readonly platformService = inject(PlatformService);
  private readonly document = inject(DOCUMENT);

  private readonly adminBaseUrl = `${this.apiConfig.baseUrl}/admin`;

  private buildParams(
    filter: Partial<DateRangeFilterState & ReportQueryParams>,
    refresh = false,
  ): HttpParams {
    let params = new HttpParams();
    const entries: [string, string | number | boolean | undefined][] = [
      ['preset', filter.preset],
      ['startDate', filter.startDate],
      ['endDate', filter.endDate],
      ['granularity', filter.granularity],
      ['includeTest', filter.includeTest],
      ['lowStockThreshold', filter.lowStockThreshold],
      ['page', filter.page],
      ['limit', filter.limit],
      ['sortBy', filter.sortBy],
      ['sortOrder', filter.sortOrder],
      ['status', filter.status],
      ['paymentMethod', filter.paymentMethod],
      ['search', filter.search],
      ['refresh', refresh ? 'true' : undefined],
    ];

    for (const [key, val] of entries) {
      if (val !== undefined && val !== null && String(val).trim().length > 0) {
        params = params.set(key, String(val).trim());
      }
    }
    return params;
  }

  public getDashboardSummary(
    filter: DateRangeFilterState,
    refresh = false,
  ): Observable<DashboardSummaryResponse> {
    return this.http
      .get<ApiSuccessResponse<DashboardSummaryResponse>>(`${this.adminBaseUrl}/dashboard/summary`, {
        params: this.buildParams(filter, refresh),
        withCredentials: true,
      })
      .pipe(map((res) => res.data));
  }

  public getRevenueAnalytics(
    filter: DateRangeFilterState,
    refresh = false,
  ): Observable<RevenueAnalyticsResponse> {
    return this.http
      .get<ApiSuccessResponse<RevenueAnalyticsResponse>>(`${this.adminBaseUrl}/analytics/revenue`, {
        params: this.buildParams(filter, refresh),
        withCredentials: true,
      })
      .pipe(map((res) => res.data));
  }

  public getOrderAnalytics(
    filter: DateRangeFilterState,
    refresh = false,
  ): Observable<OrderAnalyticsResponse> {
    return this.http
      .get<ApiSuccessResponse<OrderAnalyticsResponse>>(`${this.adminBaseUrl}/analytics/orders`, {
        params: this.buildParams(filter, refresh),
        withCredentials: true,
      })
      .pipe(map((res) => res.data));
  }

  public getProductAnalytics(
    filter: DateRangeFilterState,
    refresh = false,
  ): Observable<ProductAnalyticsResponse> {
    return this.http
      .get<ApiSuccessResponse<ProductAnalyticsResponse>>(
        `${this.adminBaseUrl}/analytics/products`,
        {
          params: this.buildParams(filter, refresh),
          withCredentials: true,
        },
      )
      .pipe(map((res) => res.data));
  }

  public getCustomerAnalytics(
    filter: DateRangeFilterState,
    refresh = false,
  ): Observable<CustomerAnalyticsResponse> {
    return this.http
      .get<ApiSuccessResponse<CustomerAnalyticsResponse>>(
        `${this.adminBaseUrl}/analytics/customers`,
        {
          params: this.buildParams(filter, refresh),
          withCredentials: true,
        },
      )
      .pipe(map((res) => res.data));
  }

  public getInventoryAnalytics(
    filter: DateRangeFilterState,
    refresh = false,
  ): Observable<InventoryAnalyticsResponse> {
    return this.http
      .get<ApiSuccessResponse<InventoryAnalyticsResponse>>(
        `${this.adminBaseUrl}/analytics/inventory`,
        {
          params: this.buildParams(filter, refresh),
          withCredentials: true,
        },
      )
      .pipe(map((res) => res.data));
  }

  public getPaymentAnalytics(
    filter: DateRangeFilterState,
    refresh = false,
  ): Observable<PaymentAnalyticsResponse> {
    return this.http
      .get<ApiSuccessResponse<PaymentAnalyticsResponse>>(
        `${this.adminBaseUrl}/analytics/payments`,
        {
          params: this.buildParams(filter, refresh),
          withCredentials: true,
        },
      )
      .pipe(map((res) => res.data));
  }

  public getReviewAnalytics(
    filter: DateRangeFilterState,
    refresh = false,
  ): Observable<ReviewAnalyticsResponse> {
    return this.http
      .get<ApiSuccessResponse<ReviewAnalyticsResponse>>(`${this.adminBaseUrl}/analytics/reviews`, {
        params: this.buildParams(filter, refresh),
        withCredentials: true,
      })
      .pipe(map((res) => res.data));
  }

  public getPerformanceMetrics(): Observable<PerformanceMetricsSnapshot> {
    return this.http
      .get<ApiSuccessResponse<PerformanceMetricsSnapshot>>(
        `${this.adminBaseUrl}/performance/metrics`,
        { withCredentials: true },
      )
      .pipe(map((res) => res.data));
  }

  public invalidatePublicCache(): Observable<{ clearedEntries: number }> {
    return this.http
      .post<ApiSuccessResponse<{ clearedEntries: number }>>(
        `${this.adminBaseUrl}/performance/cache/invalidate`,
        {},
        { withCredentials: true },
      )
      .pipe(map((res) => res.data));
  }

  public getReport(reportType: ReportType, query: ReportQueryParams): Observable<ReportResponse> {
    return this.http
      .get<ApiSuccessResponse<ReportResponse>>(`${this.adminBaseUrl}/reports/${reportType}`, {
        params: this.buildParams(query),
        withCredentials: true,
      })
      .pipe(map((res) => res.data));
  }

  public downloadReportCsv(
    reportType: ReportType,
    query: ReportQueryParams,
  ): Observable<CsvExportDownloadResult> {
    return this.http
      .get(`${this.adminBaseUrl}/reports/${reportType}/export`, {
        params: this.buildParams({ ...query, page: undefined, limit: undefined }),
        withCredentials: true,
        observe: 'response',
        responseType: 'blob',
      })
      .pipe(
        map((response) => {
          const disposition = response.headers.get('Content-Disposition') ?? '';
          const match = /filename="([^"]+)"/i.exec(disposition);
          const fallbackName = `${reportType}-report-${new Date().toISOString().slice(0, 10)}.csv`;
          const filename = match?.[1] ?? fallbackName;

          const rowCountRaw = response.headers.get('X-Export-Row-Count');
          const totalRaw = response.headers.get('X-Export-Total-Matched');
          const truncated = response.headers.get('X-Export-Truncated') === 'true';

          return {
            blob: response.body ?? new Blob([], { type: 'text/csv;charset=utf-8' }),
            filename,
            rowCount: rowCountRaw ? Number.parseInt(rowCountRaw, 10) : null,
            totalMatched: totalRaw ? Number.parseInt(totalRaw, 10) : null,
            truncated,
          };
        }),
      );
  }

  public triggerBrowserDownload(blob: Blob, filename: string): void {
    if (!this.platformService.isBrowser) {
      return;
    }
    const url = URL.createObjectURL(blob);
    const link = this.document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    this.document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
