import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, type Observable } from 'rxjs';
import { API_CONFIG } from '../../../../core/config/api.config';
import type { ApiSuccessResponse } from '../../../../core/models/api-response.model';
import type { NotificationPagination } from '../../../notifications/models/notification.models';
import type {
  AdminAuditIntegrityReport,
  AdminAuditLogItem,
  AdminSecurityEventItem,
  AdminSecurityOverview,
  AdminSecuritySessionItem,
  AdminSecuritySettingsSummary,
  AdminSecurityTrendPoint,
  SecurityEventStatus,
} from '../models/security.models';

@Injectable({ providedIn: 'root' })
export class AdminSecurityApiService {
  private readonly http = inject(HttpClient);
  private readonly apiConfig = inject(API_CONFIG);
  private readonly adminBaseUrl = `${this.apiConfig.baseUrl}/admin`;

  public getOverview(): Observable<AdminSecurityOverview> {
    return this.http
      .get<ApiSuccessResponse<AdminSecurityOverview>>(`${this.adminBaseUrl}/security/overview`, {
        withCredentials: true,
      })
      .pipe(map((res) => res.data));
  }

  public getTrends(days = 7): Observable<readonly AdminSecurityTrendPoint[]> {
    return this.http
      .get<ApiSuccessResponse<{ readonly series: readonly AdminSecurityTrendPoint[] }>>(
        `${this.adminBaseUrl}/security/trends?days=${days}`,
        { withCredentials: true },
      )
      .pipe(map((res) => res.data.series));
  }

  public listEvents(query: {
    readonly status?: string;
    readonly severity?: string;
    readonly search?: string;
    readonly page?: number;
    readonly limit?: number;
  }): Observable<{
    readonly items: readonly AdminSecurityEventItem[];
    readonly pagination: NotificationPagination;
  }> {
    const params = new URLSearchParams();
    params.set('page', String(query.page ?? 1));
    params.set('limit', String(query.limit ?? 20));
    if (query.status && query.status !== 'all') params.set('status', query.status);
    if (query.severity && query.severity !== 'all') params.set('severity', query.severity);
    if (query.search?.trim()) params.set('search', query.search.trim());

    return this.http
      .get<
        ApiSuccessResponse<{
          readonly items: readonly AdminSecurityEventItem[];
          readonly pagination: NotificationPagination;
        }>
      >(`${this.adminBaseUrl}/security/events?${params.toString()}`, { withCredentials: true })
      .pipe(map((res) => res.data));
  }

  public updateEventStatus(
    eventId: string,
    payload: { readonly status: SecurityEventStatus; readonly resolutionSummary?: string },
  ): Observable<AdminSecurityEventItem> {
    return this.http
      .patch<ApiSuccessResponse<{ readonly event: AdminSecurityEventItem }>>(
        `${this.adminBaseUrl}/security/events/${encodeURIComponent(eventId)}/status`,
        payload,
        { withCredentials: true },
      )
      .pipe(map((res) => res.data.event));
  }

  public addEventNote(eventId: string, note: string): Observable<AdminSecurityEventItem> {
    return this.http
      .post<ApiSuccessResponse<{ readonly event: AdminSecurityEventItem }>>(
        `${this.adminBaseUrl}/security/events/${encodeURIComponent(eventId)}/notes`,
        { note },
        { withCredentials: true },
      )
      .pipe(map((res) => res.data.event));
  }

  public listAuditLogs(query: {
    readonly search?: string;
    readonly outcome?: string;
    readonly actorType?: string;
    readonly eventType?: string;
    readonly page?: number;
    readonly limit?: number;
  }): Observable<{
    readonly items: readonly AdminAuditLogItem[];
    readonly pagination: NotificationPagination;
  }> {
    const params = new URLSearchParams();
    params.set('page', String(query.page ?? 1));
    params.set('limit', String(query.limit ?? 25));
    if (query.search?.trim()) params.set('search', query.search.trim());
    if (query.outcome && query.outcome !== 'all') params.set('outcome', query.outcome);
    if (query.actorType && query.actorType !== 'all') params.set('actorType', query.actorType);
    if (query.eventType && query.eventType !== 'all') params.set('eventType', query.eventType);

    return this.http
      .get<
        ApiSuccessResponse<{
          readonly items: readonly AdminAuditLogItem[];
          readonly pagination: NotificationPagination;
        }>
      >(`${this.adminBaseUrl}/audit-logs?${params.toString()}`, { withCredentials: true })
      .pipe(map((res) => res.data));
  }

  public verifyAuditIntegrity(limit = 500): Observable<AdminAuditIntegrityReport> {
    return this.http
      .get<ApiSuccessResponse<AdminAuditIntegrityReport>>(
        `${this.adminBaseUrl}/audit-logs/verify-integrity?limit=${limit}`,
        { withCredentials: true },
      )
      .pipe(map((res) => res.data));
  }

  public listSessions(query: {
    readonly activeOnly?: boolean;
    readonly page?: number;
    readonly limit?: number;
  }): Observable<{
    readonly items: readonly AdminSecuritySessionItem[];
    readonly pagination: NotificationPagination;
  }> {
    const params = new URLSearchParams();
    params.set('activeOnly', String(query.activeOnly ?? true));
    params.set('page', String(query.page ?? 1));
    params.set('limit', String(query.limit ?? 20));

    return this.http
      .get<
        ApiSuccessResponse<{
          readonly items: readonly AdminSecuritySessionItem[];
          readonly pagination: NotificationPagination;
        }>
      >(`${this.adminBaseUrl}/security/sessions?${params.toString()}`, { withCredentials: true })
      .pipe(map((res) => res.data));
  }

  public revokeSession(sessionId: string): Observable<{ readonly revoked: boolean }> {
    return this.http
      .delete<ApiSuccessResponse<{ readonly revoked: boolean }>>(
        `${this.adminBaseUrl}/security/sessions/${encodeURIComponent(sessionId)}`,
        { withCredentials: true },
      )
      .pipe(map((res) => res.data));
  }

  public getSettingsSummary(): Observable<AdminSecuritySettingsSummary> {
    return this.http
      .get<ApiSuccessResponse<AdminSecuritySettingsSummary>>(
        `${this.adminBaseUrl}/security/settings`,
        { withCredentials: true },
      )
      .pipe(map((res) => res.data));
  }
}
