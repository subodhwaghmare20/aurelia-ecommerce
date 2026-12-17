import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, type Observable } from 'rxjs';
import { API_CONFIG } from '../../../../core/config/api.config';
import type { ApiSuccessResponse } from '../../../../core/models/api-response.model';
import type {
  AdminNotificationDeliveryItem,
  AdminNotificationStats,
  AdminNotificationTemplateItem,
  NotificationPagination,
} from '../../../notifications/models/notification.models';

@Injectable({ providedIn: 'root' })
export class AdminNotificationApiService {
  private readonly http = inject(HttpClient);
  private readonly apiConfig = inject(API_CONFIG);

  private readonly adminBaseUrl = `${this.apiConfig.baseUrl}/admin`;

  public getStats(): Observable<AdminNotificationStats> {
    return this.http
      .get<ApiSuccessResponse<AdminNotificationStats>>(`${this.adminBaseUrl}/notifications/stats`, {
        withCredentials: true,
      })
      .pipe(map((res) => res.data));
  }

  public listDeliveries(query: {
    readonly status?: string;
    readonly channel?: string;
    readonly search?: string;
    readonly page?: number;
    readonly limit?: number;
  }): Observable<{
    readonly items: readonly AdminNotificationDeliveryItem[];
    readonly pagination: NotificationPagination;
  }> {
    const params = new URLSearchParams();
    params.set('page', String(query.page ?? 1));
    params.set('limit', String(query.limit ?? 20));
    if (query.status && query.status !== 'all') params.set('status', query.status);
    if (query.channel && query.channel !== 'all') params.set('channel', query.channel);
    if (query.search?.trim()) params.set('search', query.search.trim());

    return this.http
      .get<
        ApiSuccessResponse<{
          readonly items: readonly AdminNotificationDeliveryItem[];
          readonly pagination: NotificationPagination;
        }>
      >(`${this.adminBaseUrl}/notification-deliveries?${params.toString()}`, {
        withCredentials: true,
      })
      .pipe(map((res) => res.data));
  }

  public retryDelivery(deliveryId: string): Observable<AdminNotificationDeliveryItem> {
    return this.http
      .post<ApiSuccessResponse<{ readonly delivery: AdminNotificationDeliveryItem }>>(
        `${this.adminBaseUrl}/notification-deliveries/${encodeURIComponent(deliveryId)}/retry`,
        {},
        { withCredentials: true },
      )
      .pipe(map((res) => res.data.delivery));
  }

  public cancelDelivery(
    deliveryId: string,
    reason?: string,
  ): Observable<AdminNotificationDeliveryItem> {
    return this.http
      .post<ApiSuccessResponse<{ readonly delivery: AdminNotificationDeliveryItem }>>(
        `${this.adminBaseUrl}/notification-deliveries/${encodeURIComponent(deliveryId)}/cancel`,
        { reason },
        { withCredentials: true },
      )
      .pipe(map((res) => res.data.delivery));
  }

  public listTemplates(filters?: {
    readonly category?: string;
    readonly search?: string;
  }): Observable<readonly AdminNotificationTemplateItem[]> {
    const params = new URLSearchParams();
    if (filters?.category && filters.category !== 'all') params.set('category', filters.category);
    if (filters?.search?.trim()) params.set('search', filters.search.trim());
    const qs = params.toString();

    return this.http
      .get<ApiSuccessResponse<{ readonly templates: readonly AdminNotificationTemplateItem[] }>>(
        `${this.adminBaseUrl}/notification-templates${qs ? `?${qs}` : ''}`,
        { withCredentials: true },
      )
      .pipe(map((res) => res.data.templates));
  }

  public updateTemplate(
    templateId: string,
    payload: {
      readonly isEnabled?: boolean;
      readonly channels?: { readonly inApp?: boolean; readonly email?: boolean };
    },
  ): Observable<AdminNotificationTemplateItem> {
    return this.http
      .patch<ApiSuccessResponse<{ readonly template: AdminNotificationTemplateItem }>>(
        `${this.adminBaseUrl}/notification-templates/${encodeURIComponent(templateId)}`,
        payload,
        { withCredentials: true },
      )
      .pipe(map((res) => res.data.template));
  }
}
