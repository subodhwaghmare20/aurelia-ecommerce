import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map } from 'rxjs';
import { environment } from '../../../../../environments/environment';
import type { CouponStatus } from '../../../promotions/models/promotion.models';
import type {
  AdminCouponDto,
  AdminCouponRedemptionDto,
  PaginationMeta,
} from '../models/admin-promotion.model';

interface ApiEnvelope<T> {
  readonly success: boolean;
  readonly message: string;
  readonly data: T;
}

@Injectable({ providedIn: 'root' })
export class AdminCouponService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiBaseUrl}/admin/coupons`;

  public listCoupons(
    filters: {
      readonly search?: string;
      readonly status?: string;
      readonly discountType?: string;
      readonly sort?: string;
      readonly page?: number;
      readonly limit?: number;
    } = {},
  ) {
    let params = new HttpParams();
    if (filters.search) params = params.set('search', filters.search);
    if (filters.status) params = params.set('status', filters.status);
    if (filters.discountType) params = params.set('discountType', filters.discountType);
    if (filters.sort) params = params.set('sort', filters.sort);
    if (filters.page) params = params.set('page', String(filters.page));
    if (filters.limit) params = params.set('limit', String(filters.limit));

    return this.http
      .get<
        ApiEnvelope<{
          readonly coupons: readonly AdminCouponDto[];
          readonly pagination: PaginationMeta;
        }>
      >(this.baseUrl, { params, withCredentials: true })
      .pipe(map((res) => res.data));
  }

  public getCouponById(id: string) {
    return this.http
      .get<ApiEnvelope<{ readonly coupon: AdminCouponDto }>>(`${this.baseUrl}/${id}`, {
        withCredentials: true,
      })
      .pipe(map((res) => res.data.coupon));
  }

  public createCoupon(payload: Record<string, unknown>) {
    return this.http
      .post<
        ApiEnvelope<{
          readonly coupon: AdminCouponDto;
          readonly coupons: readonly AdminCouponDto[];
        }>
      >(this.baseUrl, payload, { withCredentials: true })
      .pipe(map((res) => res.data));
  }

  public updateCoupon(id: string, payload: Record<string, unknown>) {
    return this.http
      .patch<ApiEnvelope<{ readonly coupon: AdminCouponDto }>>(`${this.baseUrl}/${id}`, payload, {
        withCredentials: true,
      })
      .pipe(map((res) => res.data.coupon));
  }

  public updateCouponStatus(id: string, status: CouponStatus) {
    return this.http
      .patch<ApiEnvelope<{ readonly coupon: AdminCouponDto }>>(
        `${this.baseUrl}/${id}/status`,
        { status },
        { withCredentials: true },
      )
      .pipe(map((res) => res.data.coupon));
  }

  public archiveCoupon(id: string) {
    return this.http
      .delete<ApiEnvelope<{ readonly coupon: AdminCouponDto }>>(`${this.baseUrl}/${id}`, {
        withCredentials: true,
      })
      .pipe(map((res) => res.data.coupon));
  }

  public listRedemptions(couponId: string, page = 1, limit = 20) {
    const params = new HttpParams().set('page', String(page)).set('limit', String(limit));
    return this.http
      .get<
        ApiEnvelope<{
          readonly redemptions: readonly AdminCouponRedemptionDto[];
          readonly pagination: PaginationMeta;
        }>
      >(`${this.baseUrl}/${couponId}/redemptions`, { params, withCredentials: true })
      .pipe(map((res) => res.data));
  }
}
