import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { finalize, map, tap, type Observable } from 'rxjs';
import { API_CONFIG } from '../../../../core/config/api.config';
import type { ApiSuccessResponse } from '../../../../core/models/api-response.model';
import type { PaginationMeta } from '../../../../core/models/catalog.model';
import type {
  AdminRefundsSummaryDto,
  AdminReturnsSummaryDto,
  AdminSupportSummaryDto,
  CancellationRequestDto,
  RefundDto,
  ReturnPolicyDto,
  ReturnRequestAdminDto,
  SupportAgentOption,
  SupportTicketAdminDto,
  SupportTicketPriority,
  SupportTicketStatus,
} from '../../../support/models/support-returns.models';

@Injectable({ providedIn: 'root' })
export class AdminSupportReturnsService {
  private readonly http = inject(HttpClient);
  private readonly apiConfig = inject(API_CONFIG);
  private readonly adminBase = `${this.apiConfig.baseUrl}/admin`;

  public readonly loading = signal(false);
  public readonly submitting = signal(false);

  // Support state
  public readonly tickets = signal<readonly SupportTicketAdminDto[]>([]);
  public readonly currentTicket = signal<SupportTicketAdminDto | null>(null);
  public readonly supportSummary = signal<AdminSupportSummaryDto | null>(null);
  public readonly agents = signal<readonly SupportAgentOption[]>([]);

  // Returns & Policy state
  public readonly returns = signal<readonly ReturnRequestAdminDto[]>([]);
  public readonly currentReturn = signal<ReturnRequestAdminDto | null>(null);
  public readonly returnsSummary = signal<AdminReturnsSummaryDto | null>(null);
  public readonly policies = signal<readonly ReturnPolicyDto[]>([]);

  // Cancellations state
  public readonly cancellations = signal<readonly CancellationRequestDto[]>([]);
  public readonly cancellationsSummary = signal<{
    readonly totalRequests: number;
    readonly pendingCount: number;
    readonly approvedCount: number;
    readonly rejectedCount: number;
  } | null>(null);

  // Refunds state
  public readonly refunds = signal<readonly RefundDto[]>([]);
  public readonly currentRefund = signal<RefundDto | null>(null);
  public readonly refundsSummary = signal<AdminRefundsSummaryDto | null>(null);

  // Support APIs
  public loadSupportTickets(
    filters: {
      page?: number;
      limit?: number;
      status?: string;
      priority?: string;
      category?: string;
      search?: string;
      dateFrom?: string;
      dateTo?: string;
    } = {},
  ): Observable<{
    tickets: readonly SupportTicketAdminDto[];
    pagination: PaginationMeta;
    summary: AdminSupportSummaryDto;
  }> {
    this.loading.set(true);
    let params = new HttpParams()
      .set('page', String(filters.page ?? 1))
      .set('limit', String(filters.limit ?? 15));
    if (filters.status) params = params.set('status', filters.status);
    if (filters.priority) params = params.set('priority', filters.priority);
    if (filters.category) params = params.set('category', filters.category);
    if (filters.search?.trim()) params = params.set('search', filters.search.trim());
    if (filters.dateFrom) params = params.set('dateFrom', filters.dateFrom);
    if (filters.dateTo) params = params.set('dateTo', filters.dateTo);

    return this.http
      .get<
        ApiSuccessResponse<{
          tickets: SupportTicketAdminDto[];
          pagination: PaginationMeta;
          summary: AdminSupportSummaryDto;
        }>
      >(`${this.adminBase}/support/tickets`, { params, withCredentials: true })
      .pipe(
        map((res) => res.data),
        tap((data) => {
          this.tickets.set(data.tickets);
          this.supportSummary.set(data.summary);
        }),
        finalize(() => this.loading.set(false)),
      );
  }

  public loadSupportAgents(): Observable<readonly SupportAgentOption[]> {
    return this.http
      .get<ApiSuccessResponse<{ agents: SupportAgentOption[] }>>(
        `${this.adminBase}/support/agents`,
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.agents),
        tap((agents) => this.agents.set(agents)),
      );
  }

  public getTicketDetail(ticketId: string): Observable<SupportTicketAdminDto> {
    this.loading.set(true);
    return this.http
      .get<ApiSuccessResponse<{ ticket: SupportTicketAdminDto }>>(
        `${this.adminBase}/support/tickets/${encodeURIComponent(ticketId)}`,
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.ticket),
        tap((t) => this.currentTicket.set(t)),
        finalize(() => this.loading.set(false)),
      );
  }

  public assignTicket(
    ticketId: string,
    assignedAgentId: string | null,
  ): Observable<SupportTicketAdminDto> {
    this.submitting.set(true);
    return this.http
      .patch<ApiSuccessResponse<{ ticket: SupportTicketAdminDto }>>(
        `${this.adminBase}/support/tickets/${encodeURIComponent(ticketId)}/assign`,
        { assignedAgentId },
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.ticket),
        tap((t) => this.currentTicket.set(t)),
        finalize(() => this.submitting.set(false)),
      );
  }

  public updateTicketStatus(
    ticketId: string,
    status: SupportTicketStatus,
    resolutionSummary?: string,
  ): Observable<SupportTicketAdminDto> {
    this.submitting.set(true);
    return this.http
      .patch<ApiSuccessResponse<{ ticket: SupportTicketAdminDto }>>(
        `${this.adminBase}/support/tickets/${encodeURIComponent(ticketId)}/status`,
        { status, resolutionSummary },
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.ticket),
        tap((t) => this.currentTicket.set(t)),
        finalize(() => this.submitting.set(false)),
      );
  }

  public updateTicketPriority(
    ticketId: string,
    priority: SupportTicketPriority,
  ): Observable<SupportTicketAdminDto> {
    this.submitting.set(true);
    return this.http
      .patch<ApiSuccessResponse<{ ticket: SupportTicketAdminDto }>>(
        `${this.adminBase}/support/tickets/${encodeURIComponent(ticketId)}/priority`,
        { priority },
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.ticket),
        tap((t) => this.currentTicket.set(t)),
        finalize(() => this.submitting.set(false)),
      );
  }

  public replyAsAdmin(ticketId: string, message: string): Observable<SupportTicketAdminDto> {
    this.submitting.set(true);
    return this.http
      .post<ApiSuccessResponse<{ ticket: SupportTicketAdminDto }>>(
        `${this.adminBase}/support/tickets/${encodeURIComponent(ticketId)}/messages`,
        { message },
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.ticket),
        tap((t) => this.currentTicket.set(t)),
        finalize(() => this.submitting.set(false)),
      );
  }

  public addSupportInternalNote(ticketId: string, note: string): Observable<SupportTicketAdminDto> {
    this.submitting.set(true);
    return this.http
      .post<ApiSuccessResponse<{ ticket: SupportTicketAdminDto }>>(
        `${this.adminBase}/support/tickets/${encodeURIComponent(ticketId)}/internal-notes`,
        { note },
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.ticket),
        tap((t) => this.currentTicket.set(t)),
        finalize(() => this.submitting.set(false)),
      );
  }

  // Returns & Policies APIs
  public loadReturnPolicies(): Observable<readonly ReturnPolicyDto[]> {
    return this.http
      .get<ApiSuccessResponse<{ policies: ReturnPolicyDto[] }>>(
        `${this.adminBase}/returns/policies`,
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.policies),
        tap((list) => this.policies.set(list)),
      );
  }

  public updateReturnPolicy(
    policyId: string,
    payload: Record<string, unknown>,
  ): Observable<ReturnPolicyDto> {
    this.submitting.set(true);
    return this.http
      .patch<ApiSuccessResponse<{ policy: ReturnPolicyDto }>>(
        `${this.adminBase}/returns/policies/${encodeURIComponent(policyId)}`,
        payload,
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.policy),
        tap((updated) =>
          this.policies.update((list) => list.map((p) => (p.id === updated.id ? updated : p))),
        ),
        finalize(() => this.submitting.set(false)),
      );
  }

  public loadAdminReturns(
    filters: { page?: number; status?: string; search?: string } = {},
  ): Observable<{
    returns: readonly ReturnRequestAdminDto[];
    pagination: PaginationMeta;
    summary: AdminReturnsSummaryDto;
  }> {
    this.loading.set(true);
    let params = new HttpParams().set('page', String(filters.page ?? 1)).set('limit', '15');
    if (filters.status) params = params.set('status', filters.status);
    if (filters.search?.trim()) params = params.set('search', filters.search.trim());

    return this.http
      .get<
        ApiSuccessResponse<{
          returns: ReturnRequestAdminDto[];
          pagination: PaginationMeta;
          summary: AdminReturnsSummaryDto;
        }>
      >(`${this.adminBase}/returns`, { params, withCredentials: true })
      .pipe(
        map((res) => res.data),
        tap((data) => {
          this.returns.set(data.returns);
          this.returnsSummary.set(data.summary);
        }),
        finalize(() => this.loading.set(false)),
      );
  }

  public getAdminReturnDetail(returnId: string): Observable<ReturnRequestAdminDto> {
    this.loading.set(true);
    return this.http
      .get<ApiSuccessResponse<{ returnRequest: ReturnRequestAdminDto }>>(
        `${this.adminBase}/returns/${encodeURIComponent(returnId)}`,
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.returnRequest),
        tap((ret) => this.currentReturn.set(ret)),
        finalize(() => this.loading.set(false)),
      );
  }

  public approveReturn(returnId: string, notes?: string): Observable<ReturnRequestAdminDto> {
    this.submitting.set(true);
    return this.http
      .patch<ApiSuccessResponse<{ returnRequest: ReturnRequestAdminDto }>>(
        `${this.adminBase}/returns/${encodeURIComponent(returnId)}/approve`,
        { notes },
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.returnRequest),
        tap((ret) => this.currentReturn.set(ret)),
        finalize(() => this.submitting.set(false)),
      );
  }

  public rejectReturn(
    returnId: string,
    rejectionReason: string,
    notes?: string,
  ): Observable<ReturnRequestAdminDto> {
    this.submitting.set(true);
    return this.http
      .patch<ApiSuccessResponse<{ returnRequest: ReturnRequestAdminDto }>>(
        `${this.adminBase}/returns/${encodeURIComponent(returnId)}/reject`,
        { rejectionReason, notes },
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.returnRequest),
        tap((ret) => this.currentReturn.set(ret)),
        finalize(() => this.submitting.set(false)),
      );
  }

  public updateReturnStatus(
    returnId: string,
    payload: {
      readonly status: string;
      readonly reason?: string;
      readonly pickupCarrierName?: string;
      readonly pickupTrackingNumber?: string;
      readonly pickupScheduledAt?: string;
    },
  ): Observable<ReturnRequestAdminDto> {
    this.submitting.set(true);
    return this.http
      .patch<ApiSuccessResponse<{ returnRequest: ReturnRequestAdminDto }>>(
        `${this.adminBase}/returns/${encodeURIComponent(returnId)}/status`,
        payload,
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.returnRequest),
        tap((ret) => this.currentReturn.set(ret)),
        finalize(() => this.submitting.set(false)),
      );
  }

  public recordInspection(
    returnId: string,
    payload: {
      readonly overallResult: 'passed' | 'failed' | 'partial';
      readonly notes: string;
      readonly itemResults: readonly {
        readonly orderItemId: string;
        readonly quantityReceived: number;
        readonly condition: string;
        readonly passed: boolean;
        readonly restockable: boolean;
        readonly restockQuantity: number;
        readonly notes: string;
      }[];
    },
  ): Observable<ReturnRequestAdminDto> {
    this.submitting.set(true);
    return this.http
      .post<ApiSuccessResponse<{ returnRequest: ReturnRequestAdminDto }>>(
        `${this.adminBase}/returns/${encodeURIComponent(returnId)}/inspection`,
        payload,
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.returnRequest),
        tap((ret) => this.currentReturn.set(ret)),
        finalize(() => this.submitting.set(false)),
      );
  }

  public addReturnNote(returnId: string, note: string): Observable<ReturnRequestAdminDto> {
    this.submitting.set(true);
    return this.http
      .post<ApiSuccessResponse<{ returnRequest: ReturnRequestAdminDto }>>(
        `${this.adminBase}/returns/${encodeURIComponent(returnId)}/notes`,
        { note },
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.returnRequest),
        tap((ret) => this.currentReturn.set(ret)),
        finalize(() => this.submitting.set(false)),
      );
  }

  // Cancellations APIs
  public loadAdminCancellations(
    filters: { page?: number; status?: string; search?: string } = {},
  ): Observable<{
    cancellations: readonly CancellationRequestDto[];
    summary: {
      readonly totalRequests: number;
      readonly pendingCount: number;
      readonly approvedCount: number;
      readonly rejectedCount: number;
    };
  }> {
    this.loading.set(true);
    let params = new HttpParams().set('page', String(filters.page ?? 1)).set('limit', '15');
    if (filters.status) params = params.set('status', filters.status);
    if (filters.search?.trim()) params = params.set('search', filters.search.trim());

    return this.http
      .get<
        ApiSuccessResponse<{
          cancellations: CancellationRequestDto[];
          pagination: PaginationMeta;
          summary: {
            totalRequests: number;
            pendingCount: number;
            approvedCount: number;
            rejectedCount: number;
          };
        }>
      >(`${this.adminBase}/cancellations`, { params, withCredentials: true })
      .pipe(
        map((res) => res.data),
        tap((data) => {
          this.cancellations.set(data.cancellations);
          this.cancellationsSummary.set(data.summary);
        }),
        finalize(() => this.loading.set(false)),
      );
  }

  public approveCancellation(
    cancellationId: string,
    reason = '',
  ): Observable<CancellationRequestDto> {
    this.submitting.set(true);
    return this.http
      .patch<ApiSuccessResponse<{ cancellationRequest: CancellationRequestDto }>>(
        `${this.adminBase}/cancellations/${encodeURIComponent(cancellationId)}/approve`,
        { reason },
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.cancellationRequest),
        tap((updated) =>
          this.cancellations.update((list) => list.map((c) => (c.id === updated.id ? updated : c))),
        ),
        finalize(() => this.submitting.set(false)),
      );
  }

  public rejectCancellation(
    cancellationId: string,
    reason: string,
  ): Observable<CancellationRequestDto> {
    this.submitting.set(true);
    return this.http
      .patch<ApiSuccessResponse<{ cancellationRequest: CancellationRequestDto }>>(
        `${this.adminBase}/cancellations/${encodeURIComponent(cancellationId)}/reject`,
        { reason },
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.cancellationRequest),
        tap((updated) =>
          this.cancellations.update((list) => list.map((c) => (c.id === updated.id ? updated : c))),
        ),
        finalize(() => this.submitting.set(false)),
      );
  }

  // Refunds APIs
  public loadAdminRefunds(
    filters: { page?: number; status?: string; search?: string } = {},
  ): Observable<{
    refunds: readonly RefundDto[];
    summary: AdminRefundsSummaryDto;
  }> {
    this.loading.set(true);
    let params = new HttpParams().set('page', String(filters.page ?? 1)).set('limit', '15');
    if (filters.status) params = params.set('status', filters.status);
    if (filters.search?.trim()) params = params.set('search', filters.search.trim());

    return this.http
      .get<
        ApiSuccessResponse<{
          refunds: RefundDto[];
          pagination: PaginationMeta;
          summary: AdminRefundsSummaryDto;
        }>
      >(`${this.adminBase}/refunds`, { params, withCredentials: true })
      .pipe(
        map((res) => res.data),
        tap((data) => {
          this.refunds.set(data.refunds);
          this.refundsSummary.set(data.summary);
        }),
        finalize(() => this.loading.set(false)),
      );
  }

  public initiateRefund(payload: {
    readonly orderId: string;
    readonly returnRequestId?: string;
    readonly cancellationRequestId?: string;
    readonly amountPaise?: number;
    readonly reason: string;
    readonly idempotencyKey?: string;
  }): Observable<RefundDto> {
    this.submitting.set(true);
    return this.http
      .post<ApiSuccessResponse<{ refund: RefundDto }>>(`${this.adminBase}/refunds`, payload, {
        withCredentials: true,
      })
      .pipe(
        map((res) => res.data.refund),
        tap((r) => this.refunds.update((list) => [r, ...list])),
        finalize(() => this.submitting.set(false)),
      );
  }

  public retryRefund(refundId: string): Observable<RefundDto> {
    this.submitting.set(true);
    return this.http
      .post<ApiSuccessResponse<{ refund: RefundDto }>>(
        `${this.adminBase}/refunds/${encodeURIComponent(refundId)}/retry`,
        {},
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.refund),
        tap((updated) =>
          this.refunds.update((list) => list.map((r) => (r.id === updated.id ? updated : r))),
        ),
        finalize(() => this.submitting.set(false)),
      );
  }
}
