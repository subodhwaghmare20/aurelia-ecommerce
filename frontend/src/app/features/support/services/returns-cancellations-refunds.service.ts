import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { finalize, map, tap, type Observable } from 'rxjs';
import { API_CONFIG } from '../../../core/config/api.config';
import type { ApiSuccessResponse } from '../../../core/models/api-response.model';
import type { PaginationMeta } from '../../../core/models/catalog.model';
import type {
  CancellationRequestDto,
  OrderReturnEligibilityDto,
  RefundDto,
  ReturnItemCondition,
  ReturnRequestCustomerDto,
  ReturnStatus,
} from '../models/support-returns.models';

@Injectable({ providedIn: 'root' })
export class CustomerReturnsRefundsService {
  private readonly http = inject(HttpClient);
  private readonly apiConfig = inject(API_CONFIG);

  private readonly returnsUrl = `${this.apiConfig.baseUrl}/returns`;
  private readonly ordersUrl = `${this.apiConfig.baseUrl}/orders`;
  private readonly userUrl = `${this.apiConfig.baseUrl}/users/me`;

  public readonly returns = signal<readonly ReturnRequestCustomerDto[]>([]);
  public readonly currentReturn = signal<ReturnRequestCustomerDto | null>(null);
  public readonly returnsPagination = signal<PaginationMeta | null>(null);
  public readonly refunds = signal<readonly RefundDto[]>([]);
  public readonly refundsPagination = signal<PaginationMeta | null>(null);
  public readonly eligibility = signal<OrderReturnEligibilityDto | null>(null);
  public readonly orderCancellations = signal<readonly CancellationRequestDto[]>([]);
  public readonly loading = signal(false);
  public readonly submitting = signal(false);

  public getReturnEligibility(orderIdOrNumber: string): Observable<OrderReturnEligibilityDto> {
    this.loading.set(true);
    return this.http
      .get<ApiSuccessResponse<{ eligibility: OrderReturnEligibilityDto }>>(
        `${this.userUrl}/return-eligibility/${encodeURIComponent(orderIdOrNumber)}`,
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.eligibility),
        tap((elig) => this.eligibility.set(elig)),
        finalize(() => this.loading.set(false)),
      );
  }

  public loadMyReturns(
    filters: { page?: number; limit?: number; status?: ReturnStatus | '' } = {},
  ): Observable<{
    returns: readonly ReturnRequestCustomerDto[];
    pagination: PaginationMeta;
  }> {
    this.loading.set(true);
    let params = new HttpParams()
      .set('page', String(filters.page ?? 1))
      .set('limit', String(filters.limit ?? 15));
    if (filters.status) params = params.set('status', filters.status);

    return this.http
      .get<ApiSuccessResponse<{ returns: ReturnRequestCustomerDto[]; pagination: PaginationMeta }>>(
        this.returnsUrl,
        { params, withCredentials: true },
      )
      .pipe(
        map((res) => res.data),
        tap((data) => {
          this.returns.set(data.returns);
          this.returnsPagination.set(data.pagination);
        }),
        finalize(() => this.loading.set(false)),
      );
  }

  public getMyReturn(returnId: string): Observable<ReturnRequestCustomerDto> {
    this.loading.set(true);
    return this.http
      .get<ApiSuccessResponse<{ returnRequest: ReturnRequestCustomerDto }>>(
        `${this.returnsUrl}/${encodeURIComponent(returnId)}`,
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.returnRequest),
        tap((ret) => this.currentReturn.set(ret)),
        finalize(() => this.loading.set(false)),
      );
  }

  public submitReturnRequest(input: {
    readonly orderId: string;
    readonly items: readonly { readonly orderItemId: string; readonly quantity: number }[];
    readonly reasonCode: string;
    readonly detailedExplanation: string;
    readonly productCondition: ReturnItemCondition;
    readonly requestedResolution: 'refund' | 'replacement_review';
    readonly files?: readonly File[];
  }): Observable<ReturnRequestCustomerDto> {
    this.submitting.set(true);
    let body: FormData | Record<string, unknown>;
    if (input.files && input.files.length > 0) {
      const fd = new FormData();
      fd.append('orderId', input.orderId);
      fd.append('items', JSON.stringify(input.items));
      fd.append('reasonCode', input.reasonCode);
      fd.append('detailedExplanation', input.detailedExplanation);
      fd.append('productCondition', input.productCondition);
      fd.append('requestedResolution', input.requestedResolution);
      for (const file of input.files) fd.append('evidence', file, file.name);
      body = fd;
    } else {
      body = {
        orderId: input.orderId,
        items: input.items,
        reasonCode: input.reasonCode,
        detailedExplanation: input.detailedExplanation,
        productCondition: input.productCondition,
        requestedResolution: input.requestedResolution,
      };
    }

    return this.http
      .post<ApiSuccessResponse<{ returnRequest: ReturnRequestCustomerDto }>>(
        this.returnsUrl,
        body,
        {
          withCredentials: true,
        },
      )
      .pipe(
        map((res) => res.data.returnRequest),
        tap((ret) => this.currentReturn.set(ret)),
        finalize(() => this.submitting.set(false)),
      );
  }

  public cancelMyReturn(returnId: string, reason: string): Observable<ReturnRequestCustomerDto> {
    this.submitting.set(true);
    return this.http
      .post<ApiSuccessResponse<{ returnRequest: ReturnRequestCustomerDto }>>(
        `${this.returnsUrl}/${encodeURIComponent(returnId)}/cancel`,
        { reason },
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.returnRequest),
        tap((ret) => this.currentReturn.set(ret)),
        finalize(() => this.submitting.set(false)),
      );
  }

  public loadOrderCancellations(
    orderIdOrNumber: string,
  ): Observable<readonly CancellationRequestDto[]> {
    return this.http
      .get<ApiSuccessResponse<{ cancellationRequests: CancellationRequestDto[] }>>(
        `${this.ordersUrl}/${encodeURIComponent(orderIdOrNumber)}/cancellation-requests`,
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.cancellationRequests),
        tap((list) => this.orderCancellations.set(list)),
      );
  }

  public submitOrderCancellationRequest(
    orderIdOrNumber: string,
    input: {
      readonly reason: string;
      readonly items?: readonly { readonly orderItemId: string; readonly quantity: number }[];
    },
  ): Observable<CancellationRequestDto> {
    this.submitting.set(true);
    return this.http
      .post<ApiSuccessResponse<{ cancellationRequest: CancellationRequestDto }>>(
        `${this.ordersUrl}/${encodeURIComponent(orderIdOrNumber)}/cancellation-requests`,
        input,
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.cancellationRequest),
        tap((created) => this.orderCancellations.update((curr) => [created, ...curr])),
        finalize(() => this.submitting.set(false)),
      );
  }

  public loadMyRefunds(
    page = 1,
    limit = 15,
    status = '',
  ): Observable<{
    readonly refunds: readonly RefundDto[];
    readonly pagination: PaginationMeta;
  }> {
    this.loading.set(true);
    let params = new HttpParams().set('page', String(page)).set('limit', String(limit));
    if (status) params = params.set('status', status);

    return this.http
      .get<ApiSuccessResponse<{ refunds: RefundDto[]; pagination: PaginationMeta }>>(
        `${this.userUrl}/refunds`,
        { params, withCredentials: true },
      )
      .pipe(
        map((res) => res.data),
        tap((data) => {
          this.refunds.set(data.refunds);
          this.refundsPagination.set(data.pagination);
        }),
        finalize(() => this.loading.set(false)),
      );
  }
}
