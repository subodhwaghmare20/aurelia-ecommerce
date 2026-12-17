import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, type Observable } from 'rxjs';
import { API_CONFIG } from '../../../../core/config/api.config';
import type { ApiSuccessResponse } from '../../../../core/models/api-response.model';
import type { PaginationMeta } from '../../../../core/models/catalog.model';
import type { OrderFulfillmentStatus } from '../../../orders/models/order.model';
import type {
  AdminOrderDetail,
  AdminOrderListResponse,
  AdminOrderManagerOption,
  AdminOrderQueueBucket,
  AdminOrderSortOption,
  OrderInternalNote,
  OrderNoteCategory,
} from '../models/admin-orders.model';

export interface AdminOrderQueryInput {
  readonly search?: string;
  readonly queue?: AdminOrderQueueBucket;
  readonly status?: string;
  readonly paymentStatus?: string;
  readonly paymentMethod?: string;
  readonly shippingMethod?: string;
  readonly warehouseId?: string;
  readonly minTotal?: string | number | null;
  readonly maxTotal?: string | number | null;
  readonly dateFrom?: string;
  readonly dateTo?: string;
  readonly sort?: AdminOrderSortOption;
  readonly page?: number;
  readonly limit?: number;
}

@Injectable({ providedIn: 'root' })
export class AdminOrdersService {
  private readonly http = inject(HttpClient);
  private readonly apiConfig = inject(API_CONFIG);
  private readonly baseUrl = `${this.apiConfig.baseUrl}/admin/orders`;

  public listOrders(query: AdminOrderQueryInput): Observable<AdminOrderListResponse> {
    const params = this.buildParams(query);
    return this.http
      .get<ApiSuccessResponse<AdminOrderListResponse>>(this.baseUrl, {
        params,
        withCredentials: true,
      })
      .pipe(map((res) => res.data));
  }

  public exportOrdersCsv(query: AdminOrderQueryInput): Observable<Blob> {
    const params = this.buildParams(query);
    return this.http.get(`${this.baseUrl}/export`, {
      params,
      responseType: 'blob',
      withCredentials: true,
    });
  }

  public listManagers(): Observable<readonly AdminOrderManagerOption[]> {
    return this.http
      .get<ApiSuccessResponse<{ readonly managers: readonly AdminOrderManagerOption[] }>>(
        `${this.baseUrl}/managers`,
        { withCredentials: true },
      )
      .pipe(map((res) => res.data.managers));
  }

  public getOrderDetail(orderIdentifier: string): Observable<AdminOrderDetail> {
    return this.http
      .get<ApiSuccessResponse<AdminOrderDetail>>(
        `${this.baseUrl}/${encodeURIComponent(orderIdentifier)}`,
        { withCredentials: true },
      )
      .pipe(map((res) => res.data));
  }

  public updateOrderStatus(
    orderId: string,
    payload: {
      readonly nextStatus: OrderFulfillmentStatus;
      readonly reason?: string;
      readonly warehouseId?: string;
    },
  ): Observable<AdminOrderDetail> {
    return this.http
      .patch<ApiSuccessResponse<AdminOrderDetail>>(
        `${this.baseUrl}/${encodeURIComponent(orderId)}/status`,
        payload,
        { withCredentials: true },
      )
      .pipe(map((res) => res.data));
  }

  public processCancellationDecision(
    orderId: string,
    payload: { readonly decision: 'approve' | 'reject'; readonly reason: string },
  ): Observable<AdminOrderDetail> {
    return this.http
      .post<ApiSuccessResponse<AdminOrderDetail>>(
        `${this.baseUrl}/${encodeURIComponent(orderId)}/cancellation-decision`,
        payload,
        { withCredentials: true },
      )
      .pipe(map((res) => res.data));
  }

  public bulkUpdateStatus(payload: {
    readonly orderIds: readonly string[];
    readonly nextStatus: 'confirmed' | 'processing' | 'packed';
    readonly warehouseId?: string;
    readonly reason?: string;
  }): Observable<{
    readonly updatedIds: readonly string[];
    readonly skipped: readonly { readonly orderId: string; readonly reason: string }[];
  }> {
    return this.http
      .patch<
        ApiSuccessResponse<{
          readonly updatedIds: readonly string[];
          readonly skipped: readonly { readonly orderId: string; readonly reason: string }[];
        }>
      >(`${this.baseUrl}/bulk/status`, payload, { withCredentials: true })
      .pipe(map((res) => res.data));
  }

  public assignOrder(
    orderId: string,
    assignedToUserId: string | null,
  ): Observable<AdminOrderDetail> {
    return this.http
      .patch<ApiSuccessResponse<AdminOrderDetail>>(
        `${this.baseUrl}/${encodeURIComponent(orderId)}/assignment`,
        { assignedToUserId },
        { withCredentials: true },
      )
      .pipe(map((res) => res.data));
  }

  public assignWarehouse(orderId: string, warehouseId: string): Observable<AdminOrderDetail> {
    return this.http
      .patch<ApiSuccessResponse<AdminOrderDetail>>(
        `${this.baseUrl}/${encodeURIComponent(orderId)}/warehouse`,
        { warehouseId },
        { withCredentials: true },
      )
      .pipe(map((res) => res.data));
  }

  public listNotes(
    orderId: string,
    page = 1,
    limit = 20,
  ): Observable<{
    readonly notes: readonly OrderInternalNote[];
    readonly pagination: PaginationMeta;
  }> {
    const params = new HttpParams().set('page', String(page)).set('limit', String(limit));
    return this.http
      .get<
        ApiSuccessResponse<{
          readonly notes: readonly OrderInternalNote[];
          readonly pagination: PaginationMeta;
        }>
      >(`${this.baseUrl}/${encodeURIComponent(orderId)}/notes`, {
        params,
        withCredentials: true,
      })
      .pipe(map((res) => res.data));
  }

  public addNote(
    orderId: string,
    payload: { readonly category: OrderNoteCategory; readonly content: string },
  ): Observable<OrderInternalNote> {
    return this.http
      .post<ApiSuccessResponse<{ readonly note: OrderInternalNote }>>(
        `${this.baseUrl}/${encodeURIComponent(orderId)}/notes`,
        payload,
        { withCredentials: true },
      )
      .pipe(map((res) => res.data.note));
  }

  private buildParams(query: AdminOrderQueryInput): HttpParams {
    let params = new HttpParams();
    const pairs: [string, string | number | null | undefined][] = [
      ['search', query.search],
      ['queue', query.queue && query.queue !== 'all' ? query.queue : undefined],
      ['status', query.status && query.status !== 'all' ? query.status : undefined],
      [
        'paymentStatus',
        query.paymentStatus && query.paymentStatus !== 'all' ? query.paymentStatus : undefined,
      ],
      ['paymentMethod', query.paymentMethod],
      [
        'shippingMethod',
        query.shippingMethod && query.shippingMethod !== 'all' ? query.shippingMethod : undefined,
      ],
      ['warehouseId', query.warehouseId],
      ['minTotal', query.minTotal],
      ['maxTotal', query.maxTotal],
      ['dateFrom', query.dateFrom],
      ['dateTo', query.dateTo],
      ['sort', query.sort],
      ['page', query.page],
      ['limit', query.limit],
    ];
    for (const [k, v] of pairs) {
      if (v !== undefined && v !== null && String(v).trim().length > 0) {
        params = params.set(k, String(v).trim());
      }
    }
    return params;
  }
}
