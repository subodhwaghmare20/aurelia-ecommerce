import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal, type OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PlatformService } from '../../../../../core/services/platform.service';
import type { ApiErrorResponse } from '../../../../../core/models/api-response.model';
import { AdminLayoutComponent } from '../../../layout/admin-layout';
import { AdminSupportReturnsService } from '../../services/admin-support-returns.service';

@Component({
  selector: 'app-admin-refund-list-page',
  standalone: true,
  imports: [DatePipe, CurrencyPipe, FormsModule, AdminLayoutComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-admin-layout sectionTitle="Payments & Refunds" pageTitle="Refunds & Reconciliation">
      @if (adminService.refundsSummary(); as s) {
        <div class="adm-kpi-grid" style="margin-bottom: 1.25rem">
          <div class="adm-stat-card">
            <span class="adm-stat-card__label">Total Refunds</span>
            <strong class="adm-stat-card__value">{{ s.totalRefunds }}</strong>
          </div>
          <div class="adm-stat-card">
            <span class="adm-stat-card__label">Pending / Processing</span>
            <strong class="adm-stat-card__value">{{ s.pendingRefunds }}</strong>
          </div>
          <div class="adm-stat-card">
            <span class="adm-stat-card__label">Succeeded</span>
            <strong class="adm-stat-card__value">{{ s.succeededRefunds }}</strong>
          </div>
          <div class="adm-stat-card">
            <span class="adm-stat-card__label">Failed (Retryable)</span>
            <strong class="adm-stat-card__value">{{ s.failedRefunds }}</strong>
          </div>
        </div>
      }

      <div class="adm-card">
        <div style="display: flex; flex-wrap: wrap; gap: 0.75rem; margin-bottom: 1rem">
          <input
            type="search"
            class="adm-input"
            style="max-width: 240px"
            placeholder="Search refund ref or order #..."
            [ngModel]="search()"
            (ngModelChange)="search.set($event)"
            (keyup.enter)="loadRefunds()"
          />
          <select
            class="adm-input"
            style="max-width: 190px"
            [ngModel]="statusFilter()"
            (ngModelChange)="statusFilter.set($event); loadRefunds()"
          >
            <option value="">All Statuses</option>
            <option value="requested">Requested</option>
            <option value="pending">Pending</option>
            <option value="processing">Processing</option>
            <option value="succeeded">Succeeded</option>
            <option value="failed">Failed</option>
          </select>
          <button type="button" class="adm-btn adm-btn--primary" (click)="loadRefunds()">
            Search
          </button>
        </div>

        @if (error(); as err) {
          <div class="adm-alert adm-alert--danger" role="alert" style="margin-bottom: 1rem">
            {{ err }}
          </div>
        }

        <div style="overflow-x: auto">
          <table class="adm-table">
            <thead>
              <tr>
                <th>Refund Ref</th>
                <th>Customer & Order</th>
                <th>Amount</th>
                <th>Provider Ref</th>
                <th>Status</th>
                <th>Initiated</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              @for (ref of adminService.refunds(); track ref.id) {
                <tr>
                  <td>
                    <code>{{ ref.refundReference }}</code>
                    <div style="font-size: 0.78rem; color: #64748b">{{ ref.reason }}</div>
                  </td>
                  <td>
                    <div>{{ ref.customerName || 'Customer' }}</div>
                    <small style="color: #64748b">Order {{ ref.orderNumber }}</small>
                  </td>
                  <td>
                    <strong>{{ ref.amount | currency: 'INR' : 'symbol' : '1.2-2' }}</strong>
                  </td>
                  <td>
                    <code>{{ ref.providerRefundId || '—' }}</code>
                  </td>
                  <td>
                    <span class="adm-badge">{{ ref.status }}</span>
                    @if (ref.failureReason) {
                      <div style="font-size: 0.78rem; color: #b91c1c">{{ ref.failureReason }}</div>
                    }
                  </td>
                  <td>{{ ref.createdAt | date: 'short' }}</td>
                  <td>
                    @if (ref.status === 'failed') {
                      <button
                        type="button"
                        class="adm-btn adm-btn--primary"
                        [disabled]="adminService.submitting()"
                        (click)="onRetry(ref.id)"
                      >
                        Retry Refund
                      </button>
                    } @else if (ref.completedAt) {
                      <span>Confirmed {{ ref.completedAt | date: 'shortDate' }}</span>
                    } @else {
                      <span>Awaiting Gateway</span>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </div>
    </app-admin-layout>
  `,
})
export class AdminRefundListPage implements OnInit {
  protected readonly adminService = inject(AdminSupportReturnsService);
  private readonly platformService = inject(PlatformService);

  protected readonly search = signal('');
  protected readonly statusFilter = signal('');
  protected readonly error = signal<string | null>(null);

  public ngOnInit(): void {
    if (this.platformService.isBrowser) {
      this.loadRefunds();
    }
  }

  protected loadRefunds(): void {
    this.error.set(null);
    this.adminService
      .loadAdminRefunds({
        search: this.search(),
        status: this.statusFilter(),
      })
      .subscribe({
        error: () => this.error.set('Unable to load admin refunds.'),
      });
  }

  protected onRetry(refundId: string): void {
    this.error.set(null);
    this.adminService.retryRefund(refundId).subscribe({
      error: (err: unknown) => {
        const body =
          err instanceof HttpErrorResponse ? (err.error as Partial<ApiErrorResponse>) : undefined;
        this.error.set(body?.message || 'Unable to retry refund.');
      },
    });
  }
}
