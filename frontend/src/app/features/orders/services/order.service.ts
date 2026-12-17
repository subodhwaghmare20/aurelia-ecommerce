import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { catchError, finalize, map, of, tap, throwError, type Observable } from 'rxjs';
import { API_CONFIG } from '../../../core/config/api.config';
import type { ApiErrorResponse, ApiSuccessResponse } from '../../../core/models/api-response.model';
import type { PaginationMeta } from '../../../core/models/catalog.model';
import { StorefrontPreviewService } from '../../../core/services/storefront-preview.service';
import { CartService } from '../../cart/services/cart.service';
import type {
  OrderDto,
  OrderListFilterParams,
  OrderListItemDto,
  OrderListResponseData,
  OrderTrackingResponseData,
} from '../models/order.model';

export interface PlaceOrderRequest {
  readonly checkoutSessionId: string;
  readonly paymentId?: string;
  readonly idempotencyKey?: string;
}

@Injectable({ providedIn: 'root' })
export class OrderService {
  private readonly http = inject(HttpClient);
  private readonly apiConfig = inject(API_CONFIG);
  private readonly cartService = inject(CartService);
  private readonly toastService = inject(StorefrontPreviewService);

  private readonly ordersEndpoint = `${this.apiConfig.baseUrl}/orders`;
  private readonly userOrdersEndpoint = `${this.apiConfig.baseUrl}/users/me/orders`;

  public readonly currentOrder = signal<OrderDto | null>(null);
  public readonly orderList = signal<readonly OrderListItemDto[]>([]);
  public readonly pagination = signal<PaginationMeta | null>(null);
  public readonly trackingData = signal<OrderTrackingResponseData | null>(null);
  public readonly isLoading = signal(false);
  public readonly isSubmitting = signal(false);
  public readonly errorMessage = signal<string | null>(null);
  public readonly errorStatus = signal<number | null>(null);

  public placeOrder(payload: PlaceOrderRequest): Observable<OrderDto> {
    this.isSubmitting.set(true);
    this.errorMessage.set(null);
    this.errorStatus.set(null);

    return this.http
      .post<ApiSuccessResponse<{ order: OrderDto; alreadyCreated: boolean }>>(
        this.ordersEndpoint,
        payload,
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.order),
        tap((order) => {
          this.currentOrder.set(order);
          this.toastService.showToast(`Order ${order.orderNumber} confirmed.`);
          // Refresh CartService so purchased cart count clears live across header and widgets
          this.cartService
            .loadCart()
            .pipe(catchError(() => of(null)))
            .subscribe();
        }),
        catchError((err: unknown) => {
          const msg = this.extractError(err, 'Unable to place your order right now.');
          this.errorMessage.set(msg);
          this.errorStatus.set(err instanceof HttpErrorResponse ? err.status : null);
          return throwError(() => err);
        }),
        finalize(() => this.isSubmitting.set(false)),
      );
  }

  public loadOrders(filters: OrderListFilterParams = {}): Observable<OrderListResponseData> {
    this.isLoading.set(true);
    this.errorMessage.set(null);
    this.errorStatus.set(null);

    let params = new HttpParams()
      .set('page', String(filters.page ?? 1))
      .set('limit', String(filters.limit ?? 10))
      .set('sort', filters.sort ?? 'newest');

    if (filters.status) {
      params = params.set('status', filters.status);
    }
    if (filters.search?.trim()) {
      params = params.set('search', filters.search.trim());
    }
    if (filters.dateFrom) {
      params = params.set('dateFrom', filters.dateFrom);
    }
    if (filters.dateTo) {
      params = params.set('dateTo', filters.dateTo);
    }

    return this.http
      .get<ApiSuccessResponse<OrderListResponseData>>(this.userOrdersEndpoint, {
        params,
        withCredentials: true,
      })
      .pipe(
        map((res) => res.data),
        tap((data) => {
          this.orderList.set(data.items);
          this.pagination.set(data.pagination);
        }),
        catchError((err: unknown) => {
          this.errorMessage.set(this.extractError(err, 'Unable to load order history.'));
          this.errorStatus.set(err instanceof HttpErrorResponse ? err.status : null);
          return throwError(() => err);
        }),
        finalize(() => this.isLoading.set(false)),
      );
  }

  public getOrderDetails(orderIdentifier: string): Observable<OrderDto> {
    this.isLoading.set(true);
    this.errorMessage.set(null);
    this.errorStatus.set(null);

    return this.http
      .get<ApiSuccessResponse<{ order: OrderDto }>>(
        `${this.userOrdersEndpoint}/${encodeURIComponent(orderIdentifier)}`,
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.order),
        tap((order) => {
          this.currentOrder.set(order);
        }),
        catchError((err: unknown) => {
          this.errorMessage.set(this.extractError(err, 'Unable to load order details.'));
          this.errorStatus.set(err instanceof HttpErrorResponse ? err.status : null);
          return throwError(() => err);
        }),
        finalize(() => this.isLoading.set(false)),
      );
  }

  public getOrderTracking(orderIdentifier: string): Observable<OrderTrackingResponseData> {
    return this.http
      .get<ApiSuccessResponse<OrderTrackingResponseData>>(
        `${this.userOrdersEndpoint}/${encodeURIComponent(orderIdentifier)}/tracking`,
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data),
        tap((data) => this.trackingData.set(data)),
      );
  }

  public cancelOrder(orderIdentifier: string, reason: string): Observable<OrderDto> {
    this.isSubmitting.set(true);
    this.errorMessage.set(null);

    return this.http
      .post<ApiSuccessResponse<{ order: OrderDto }>>(
        `${this.userOrdersEndpoint}/${encodeURIComponent(orderIdentifier)}/cancel`,
        { reason },
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.order),
        tap((updated) => {
          this.currentOrder.set(updated);
          this.orderList.update((items) =>
            items.map((item) =>
              item.orderNumber === updated.orderNumber
                ? {
                    ...item,
                    fulfillmentStatus: updated.fulfillmentStatus,
                    paymentStatus: updated.payment.status,
                    cancellable: updated.cancellation.eligible,
                    updatedAt: updated.updatedAt,
                  }
                : item,
            ),
          );
          this.toastService.showToast(`Order ${updated.orderNumber} cancelled.`);
        }),
        catchError((err: unknown) => {
          this.errorMessage.set(this.extractError(err, 'Unable to cancel this order.'));
          return throwError(() => err);
        }),
        finalize(() => this.isSubmitting.set(false)),
      );
  }

  public reset(): void {
    this.currentOrder.set(null);
    this.orderList.set([]);
    this.pagination.set(null);
    this.trackingData.set(null);
    this.isLoading.set(false);
    this.isSubmitting.set(false);
    this.errorMessage.set(null);
    this.errorStatus.set(null);
  }

  private extractError(err: unknown, fallback: string): string {
    if (err instanceof HttpErrorResponse) {
      const payload = err.error as Partial<ApiErrorResponse> | null;
      if (payload?.message) {
        return payload.message;
      }
    }
    return fallback;
  }
}
