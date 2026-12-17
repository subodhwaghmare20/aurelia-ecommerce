import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, type Observable } from 'rxjs';
import { API_CONFIG } from '../../../../core/config/api.config';
import type { ApiSuccessResponse } from '../../../../core/models/api-response.model';
import type {
  AdminProductDetail,
  AdminProductListQuery,
  AdminProductListResult,
  AdminProductStatusAction,
  AdminProductWritePayload,
  BulkProductActionType,
  DeleteProductOutcome,
} from '../models/admin-product.model';

@Injectable({ providedIn: 'root' })
export class AdminProductService {
  private readonly http = inject(HttpClient);
  private readonly apiConfig = inject(API_CONFIG);
  private readonly baseUrl = `${this.apiConfig.baseUrl}/admin/products`;

  public listProducts(query: AdminProductListQuery): Observable<AdminProductListResult> {
    let params = new HttpParams();
    const pairs: [string, string | number | null | undefined][] = [
      ['page', query.page],
      ['limit', query.limit],
      ['sort', query.sort],
      ['search', query.search],
      ['categoryId', query.categoryId],
      ['brandId', query.brandId],
      ['status', query.status],
      ['publicationStatus', query.publicationStatus],
      ['availability', query.availability],
      ['minPrice', query.minPrice],
      ['maxPrice', query.maxPrice],
      ['createdFrom', query.createdFrom],
      ['createdTo', query.createdTo],
    ];

    for (const [k, v] of pairs) {
      if (v !== undefined && v !== null && String(v).trim().length > 0) {
        params = params.set(k, String(v).trim());
      }
    }

    return this.http
      .get<ApiSuccessResponse<AdminProductListResult>>(this.baseUrl, {
        params,
        withCredentials: true,
      })
      .pipe(map((res) => res.data));
  }

  public getProductById(productId: string): Observable<AdminProductDetail> {
    return this.http
      .get<ApiSuccessResponse<{ product: AdminProductDetail }>>(`${this.baseUrl}/${productId}`, {
        withCredentials: true,
      })
      .pipe(map((res) => res.data.product));
  }

  public createProduct(payload: AdminProductWritePayload): Observable<AdminProductDetail> {
    return this.http
      .post<ApiSuccessResponse<{ product: AdminProductDetail }>>(this.baseUrl, payload, {
        withCredentials: true,
      })
      .pipe(map((res) => res.data.product));
  }

  public updateProduct(
    productId: string,
    payload: AdminProductWritePayload,
  ): Observable<AdminProductDetail> {
    return this.http
      .patch<ApiSuccessResponse<{ product: AdminProductDetail }>>(
        `${this.baseUrl}/${productId}`,
        payload,
        { withCredentials: true },
      )
      .pipe(map((res) => res.data.product));
  }

  public updateStatus(
    productId: string,
    action: AdminProductStatusAction,
  ): Observable<AdminProductDetail> {
    return this.http
      .patch<ApiSuccessResponse<{ product: AdminProductDetail }>>(
        `${this.baseUrl}/${productId}/status`,
        { action },
        { withCredentials: true },
      )
      .pipe(map((res) => res.data.product));
  }

  public duplicateProduct(
    productId: string,
    options: { sku?: string; slug?: string; name?: string; copyImages?: boolean } = {},
    idempotencyKey?: string,
  ): Observable<AdminProductDetail> {
    const headers: Record<string, string> = {};
    if (idempotencyKey) {
      headers['X-Idempotency-Key'] = idempotencyKey;
    }

    return this.http
      .post<ApiSuccessResponse<{ product: AdminProductDetail }>>(
        `${this.baseUrl}/${productId}/duplicate`,
        { copyImages: options.copyImages ?? true, ...options },
        { withCredentials: true, headers },
      )
      .pipe(map((res) => res.data.product));
  }

  public deleteProduct(productId: string): Observable<DeleteProductOutcome> {
    return this.http
      .delete<ApiSuccessResponse<DeleteProductOutcome>>(`${this.baseUrl}/${productId}`, {
        withCredentials: true,
      })
      .pipe(map((res) => res.data));
  }

  public bulkAction(
    productIds: readonly string[],
    action: BulkProductActionType,
  ): Observable<{
    readonly action: BulkProductActionType;
    readonly processedCount: number;
    readonly archivedInsteadOfDeleted: number;
  }> {
    return this.http
      .patch<
        ApiSuccessResponse<{
          readonly action: BulkProductActionType;
          readonly processedCount: number;
          readonly archivedInsteadOfDeleted: number;
        }>
      >(`${this.baseUrl}/bulk`, { productIds, action }, { withCredentials: true })
      .pipe(map((res) => res.data));
  }
}
