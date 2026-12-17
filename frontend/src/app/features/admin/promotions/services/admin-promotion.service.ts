import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map } from 'rxjs';
import { environment } from '../../../../../environments/environment';
import type { CouponStatus } from '../../../promotions/models/promotion.models';
import type {
  AdminPromotionCampaignDto,
  PaginationMeta,
  PromotionAnalyticsResponse,
} from '../models/admin-promotion.model';

interface ApiEnvelope<T> {
  readonly success: boolean;
  readonly message: string;
  readonly data: T;
}

@Injectable({ providedIn: 'root' })
export class AdminPromotionService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiBaseUrl}/admin/promotions`;

  public listCampaigns(
    filters: {
      readonly search?: string;
      readonly status?: string;
      readonly page?: number;
      readonly limit?: number;
    } = {},
  ) {
    let params = new HttpParams();
    if (filters.search) params = params.set('search', filters.search);
    if (filters.status) params = params.set('status', filters.status);
    if (filters.page) params = params.set('page', String(filters.page));
    if (filters.limit) params = params.set('limit', String(filters.limit));

    return this.http
      .get<
        ApiEnvelope<{
          readonly promotions: readonly AdminPromotionCampaignDto[];
          readonly pagination: PaginationMeta;
        }>
      >(this.baseUrl, { params, withCredentials: true })
      .pipe(map((res) => res.data));
  }

  public getCampaignById(id: string) {
    return this.http
      .get<ApiEnvelope<{ readonly promotion: AdminPromotionCampaignDto }>>(
        `${this.baseUrl}/${id}`,
        {
          withCredentials: true,
        },
      )
      .pipe(map((res) => res.data.promotion));
  }

  public createCampaign(payload: Record<string, unknown>) {
    return this.http
      .post<ApiEnvelope<{ readonly promotion: AdminPromotionCampaignDto }>>(this.baseUrl, payload, {
        withCredentials: true,
      })
      .pipe(map((res) => res.data.promotion));
  }

  public updateCampaign(id: string, payload: Record<string, unknown>) {
    return this.http
      .patch<ApiEnvelope<{ readonly promotion: AdminPromotionCampaignDto }>>(
        `${this.baseUrl}/${id}`,
        payload,
        { withCredentials: true },
      )
      .pipe(map((res) => res.data.promotion));
  }

  public updateCampaignStatus(id: string, status: CouponStatus) {
    return this.http
      .patch<ApiEnvelope<{ readonly promotion: AdminPromotionCampaignDto }>>(
        `${this.baseUrl}/${id}/status`,
        { status },
        { withCredentials: true },
      )
      .pipe(map((res) => res.data.promotion));
  }

  public archiveCampaign(id: string) {
    return this.http
      .delete<ApiEnvelope<{ readonly promotion: AdminPromotionCampaignDto }>>(
        `${this.baseUrl}/${id}`,
        { withCredentials: true },
      )
      .pipe(map((res) => res.data.promotion));
  }

  public uploadBanner(id: string, file: File, altText?: string) {
    const formData = new FormData();
    formData.append('image', file);
    if (altText) formData.append('alt', altText);
    return this.http
      .post<ApiEnvelope<{ readonly promotion: AdminPromotionCampaignDto }>>(
        `${this.baseUrl}/${id}/banner`,
        formData,
        { withCredentials: true },
      )
      .pipe(map((res) => res.data.promotion));
  }

  public getAnalytics() {
    return this.http
      .get<ApiEnvelope<PromotionAnalyticsResponse>>(`${this.baseUrl}/analytics`, {
        withCredentials: true,
      })
      .pipe(map((res) => res.data));
  }
}
