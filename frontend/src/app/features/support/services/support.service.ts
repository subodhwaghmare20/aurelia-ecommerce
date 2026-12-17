import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { finalize, map, tap, type Observable } from 'rxjs';
import { API_CONFIG } from '../../../core/config/api.config';
import type { ApiSuccessResponse } from '../../../core/models/api-response.model';
import type { PaginationMeta } from '../../../core/models/catalog.model';
import type {
  InAppNotificationDto,
  SupportTicketCategory,
  SupportTicketCustomerDto,
  SupportTicketPriority,
  SupportTicketStatus,
} from '../models/support-returns.models';

@Injectable({ providedIn: 'root' })
export class CustomerSupportService {
  private readonly http = inject(HttpClient);
  private readonly apiConfig = inject(API_CONFIG);

  private readonly supportUrl = `${this.apiConfig.baseUrl}/support/tickets`;
  private readonly notificationsUrl = `${this.apiConfig.baseUrl}/users/me/notifications`;

  public readonly tickets = signal<readonly SupportTicketCustomerDto[]>([]);
  public readonly currentTicket = signal<SupportTicketCustomerDto | null>(null);
  public readonly pagination = signal<PaginationMeta | null>(null);
  public readonly notifications = signal<readonly InAppNotificationDto[]>([]);
  public readonly unreadNotificationCount = signal(0);
  public readonly loading = signal(false);
  public readonly submitting = signal(false);

  public loadMyTickets(
    filters: {
      page?: number;
      limit?: number;
      status?: SupportTicketStatus | '';
      category?: SupportTicketCategory | '';
      search?: string;
    } = {},
  ): Observable<{ tickets: readonly SupportTicketCustomerDto[]; pagination: PaginationMeta }> {
    this.loading.set(true);
    let params = new HttpParams()
      .set('page', String(filters.page ?? 1))
      .set('limit', String(filters.limit ?? 15));
    if (filters.status) params = params.set('status', filters.status);
    if (filters.category) params = params.set('category', filters.category);
    if (filters.search?.trim()) params = params.set('search', filters.search.trim());

    return this.http
      .get<ApiSuccessResponse<{ tickets: SupportTicketCustomerDto[]; pagination: PaginationMeta }>>(
        this.supportUrl,
        { params, withCredentials: true },
      )
      .pipe(
        map((res) => res.data),
        tap((data) => {
          this.tickets.set(data.tickets);
          this.pagination.set(data.pagination);
        }),
        finalize(() => this.loading.set(false)),
      );
  }

  public getTicket(ticketId: string): Observable<SupportTicketCustomerDto> {
    this.loading.set(true);
    return this.http
      .get<ApiSuccessResponse<{ ticket: SupportTicketCustomerDto }>>(
        `${this.supportUrl}/${encodeURIComponent(ticketId)}`,
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.ticket),
        tap((ticket) => this.currentTicket.set(ticket)),
        finalize(() => this.loading.set(false)),
      );
  }

  public createTicket(input: {
    readonly subject: string;
    readonly description: string;
    readonly category: SupportTicketCategory;
    readonly priority: SupportTicketPriority;
    readonly orderNumber?: string;
    readonly files?: readonly File[];
  }): Observable<SupportTicketCustomerDto> {
    this.submitting.set(true);
    const body =
      input.files && input.files.length > 0
        ? this.buildTicketFormData(input)
        : {
            subject: input.subject,
            description: input.description,
            category: input.category,
            priority: input.priority,
            ...(input.orderNumber?.trim() ? { orderNumber: input.orderNumber.trim() } : {}),
          };

    return this.http
      .post<ApiSuccessResponse<{ ticket: SupportTicketCustomerDto }>>(this.supportUrl, body, {
        withCredentials: true,
      })
      .pipe(
        map((res) => res.data.ticket),
        tap((ticket) => this.currentTicket.set(ticket)),
        finalize(() => this.submitting.set(false)),
      );
  }

  public replyToTicket(
    ticketId: string,
    message: string,
    files: readonly File[] = [],
  ): Observable<SupportTicketCustomerDto> {
    this.submitting.set(true);
    let body: FormData | { message: string } = { message };
    if (files.length > 0) {
      const fd = new FormData();
      fd.append('message', message);
      for (const f of files) fd.append('attachments', f, f.name);
      body = fd;
    }

    return this.http
      .post<ApiSuccessResponse<{ ticket: SupportTicketCustomerDto }>>(
        `${this.supportUrl}/${encodeURIComponent(ticketId)}/messages`,
        body,
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.ticket),
        tap((ticket) => this.currentTicket.set(ticket)),
        finalize(() => this.submitting.set(false)),
      );
  }

  public closeTicket(ticketId: string): Observable<SupportTicketCustomerDto> {
    this.submitting.set(true);
    return this.http
      .patch<ApiSuccessResponse<{ ticket: SupportTicketCustomerDto }>>(
        `${this.supportUrl}/${encodeURIComponent(ticketId)}/close`,
        {},
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.ticket),
        tap((ticket) => this.currentTicket.set(ticket)),
        finalize(() => this.submitting.set(false)),
      );
  }

  public reopenTicket(ticketId: string): Observable<SupportTicketCustomerDto> {
    this.submitting.set(true);
    return this.http
      .patch<ApiSuccessResponse<{ ticket: SupportTicketCustomerDto }>>(
        `${this.supportUrl}/${encodeURIComponent(ticketId)}/reopen`,
        {},
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.ticket),
        tap((ticket) => this.currentTicket.set(ticket)),
        finalize(() => this.submitting.set(false)),
      );
  }

  public loadInAppNotifications(
    page = 1,
    limit = 15,
  ): Observable<{
    readonly items: readonly InAppNotificationDto[];
    readonly unreadCount: number;
  }> {
    return this.http
      .get<
        ApiSuccessResponse<{
          items: InAppNotificationDto[];
          unreadCount: number;
          pagination: PaginationMeta;
        }>
      >(this.notificationsUrl, {
        params: new HttpParams().set('page', String(page)).set('limit', String(limit)),
        withCredentials: true,
      })
      .pipe(
        map((res) => res.data),
        tap((data) => {
          this.notifications.set(data.items);
          this.unreadNotificationCount.set(data.unreadCount);
        }),
      );
  }

  public markNotificationRead(notificationId: string): Observable<void> {
    return this.http
      .patch<ApiSuccessResponse<{ updated: boolean }>>(
        `${this.notificationsUrl}/${encodeURIComponent(notificationId)}/read`,
        {},
        { withCredentials: true },
      )
      .pipe(
        map(() => undefined),
        tap(() => {
          this.notifications.update((list) =>
            list.map((n) => (n.id === notificationId ? { ...n, isRead: true } : n)),
          );
          this.unreadNotificationCount.update((c) => Math.max(0, c - 1));
        }),
      );
  }

  private buildTicketFormData(input: {
    readonly subject: string;
    readonly description: string;
    readonly category: SupportTicketCategory;
    readonly priority: SupportTicketPriority;
    readonly orderNumber?: string;
    readonly files?: readonly File[];
  }): FormData {
    const fd = new FormData();
    fd.append('subject', input.subject);
    fd.append('description', input.description);
    fd.append('category', input.category);
    fd.append('priority', input.priority);
    if (input.orderNumber?.trim()) fd.append('orderNumber', input.orderNumber.trim());
    for (const file of input.files ?? []) {
      fd.append('attachments', file, file.name);
    }
    return fd;
  }
}
