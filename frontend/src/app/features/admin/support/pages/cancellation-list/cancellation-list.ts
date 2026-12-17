import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal, type OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { ApiErrorResponse } from '../../../../../core/models/api-response.model';
import { PlatformService } from '../../../../../core/services/platform.service';
import { AdminLayoutComponent } from '../../../layout/admin-layout';
import { AdminSupportReturnsService } from '../../services/admin-support-returns.service';

@Component({
  selector: 'app-admin-cancellation-list-page',
  standalone: true,
  imports: [DatePipe, CurrencyPipe, FormsModule, AdminLayoutComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-admin-layout sectionTitle="Orders & Cancellations" pageTitle="Order Cancellations">
      @if (adminService.cancellationsSummary(); as s) {
        <div class="adm-kpi-grid" style="margin-bottom: 1.25rem">
          <div class="adm-stat-card">
            <span class="adm-stat-card__label">Pending Review</span>
            <strong class="adm-stat-card__value">{{ s.pendingCount }}</strong>
          </div>
          <div class="adm-stat-card">
            <span class="adm-stat-card__label">Approved</span>
            <strong class="adm-stat-card__value">{{ s.approvedCount }}</strong>
          </div>
          <div class="adm-stat-card">
            <span class="adm-stat-card__label">Rejected</span>
            <strong class="adm-stat-card__value">{{ s.rejectedCount }}</strong>
          </div>
        </div>
      }

      <div class="adm-card">
        <div style="display: flex; gap: 0.75rem; margin-bottom: 1rem">
          <select
            class="adm-input"
            style="max-width: 210px"
            [ngModel]="statusFilter()"
            (ngModelChange)="statusFilter.set($event); loadCancellations()"
          >
            <option value="">All Statuses</option>
            <option value="pending_review">Pending Review</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>

        @if (error(); as err) {
          <div class="adm-alert adm-alert--danger" role="alert">{{ err }}</div>
        } @else {
          <div style="overflow-x: auto">
            <table class="adm-table">
              <thead>
                <tr>
                  <th>Cancellation #</th>
                  <th>Order #</th>
                  <th>Type</th>
                  <th>Customer Reason</th>
                  <th>Refund Est.</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                @for (c of adminService.cancellations(); track c.id) {
                  <tr>
                    <td>
                      <code>{{ c.cancellationNumber }}</code>
                    </td>
                    <td>{{ c.orderNumber }}</td>
                    <td>
                      <span class="adm-badge">{{ c.cancellationType }}</span>
                    </td>
                    <td>
                      <div>{{ c.reason }}</div>
                      <small style="color: #64748b">
                        {{ c.createdAt | date: 'short' }}
                      </small>
                    </td>
                    <td>{{ c.refundAmount | currency: 'INR' : 'symbol' : '1.2-2' }}</td>
                    <td>
                      <span class="adm-badge">{{ c.status.replace('_', ' ') }}</span>
                      @if (c.inventoryRestored) {
                        <div style="font-size: 0.78rem; color: #059669">Stock Restored</div>
                      }
                    </td>
                    <td>
                      @if (c.status === 'pending_review') {
                        <div style="display: flex; gap: 0.45rem">
                          <button
                            type="button"
                            class="adm-btn adm-btn--primary"
                            [disabled]="adminService.submitting()"
                            (click)="onApprove(c.id)"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            class="adm-btn adm-btn--danger"
                            [disabled]="adminService.submitting()"
                            (click)="onReject(c.id)"
                          >
                            Reject
                          </button>
                        </div>
                      } @else {
                        <span>{{ c.adminDecision.decisionReason || 'Processed' }}</span>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </div>
    </app-admin-layout>
  `,
})
export class AdminCancellationListPage implements OnInit {
  protected readonly adminService = inject(AdminSupportReturnsService);
  private readonly platformService = inject(PlatformService);

  protected readonly statusFilter = signal('');
  protected readonly error = signal<string | null>(null);

  public ngOnInit(): void {
    if (this.platformService.isBrowser) {
      this.loadCancellations();
    }
  }

  protected loadCancellations(): void {
    this.error.set(null);
    this.adminService.loadAdminCancellations({ status: this.statusFilter() }).subscribe({
      error: () => this.error.set('Unable to load cancellation requests.'),
    });
  }

  protected onApprove(id: string): void {
    this.error.set(null);
    this.adminService
      .approveCancellation(id, 'Approved after inventory & fulfillment review')
      .subscribe({
        error: (err) => this.handleError(err),
      });
  }

  protected onReject(id: string): void {
    this.error.set(null);
    this.adminService.rejectCancellation(id, 'Shipment already packed or dispatched').subscribe({
      error: (err) => this.handleError(err),
    });
  }

  private handleError(err: unknown): void {
    const body =
      err instanceof HttpErrorResponse ? (err.error as Partial<ApiErrorResponse>) : undefined;
    this.error.set(body?.message || 'Unable to process cancellation.');
  }
}
