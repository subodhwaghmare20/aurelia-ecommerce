import { CurrencyPipe, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal, type OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PlatformService } from '../../../../../core/services/platform.service';
import type {
  ReturnPolicyDto,
  ReturnShippingPayer,
} from '../../../../support/models/support-returns.models';
import { AdminLayoutComponent } from '../../../layout/admin-layout';
import { AdminSupportReturnsService } from '../../services/admin-support-returns.service';

@Component({
  selector: 'app-admin-return-list-page',
  standalone: true,
  imports: [RouterLink, DatePipe, CurrencyPipe, FormsModule, AdminLayoutComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-admin-layout sectionTitle="Returns & Policies" pageTitle="Returns Management">
      @if (adminService.returnsSummary(); as s) {
        <div class="adm-kpi-grid" style="margin-bottom: 1.25rem">
          <div class="adm-stat-card">
            <span class="adm-stat-card__label">New Requests</span>
            <strong class="adm-stat-card__value">{{ s.requestedCount }}</strong>
          </div>
          <div class="adm-stat-card">
            <span class="adm-stat-card__label">Under Review / Approved</span>
            <strong class="adm-stat-card__value">{{ s.underReviewCount + s.approvedCount }}</strong>
          </div>
          <div class="adm-stat-card">
            <span class="adm-stat-card__label">Awaiting Receipt / Inspection</span>
            <strong class="adm-stat-card__value">{{
              s.awaitingReceiptCount + s.inspectionPendingCount
            }}</strong>
          </div>
          <div class="adm-stat-card">
            <span class="adm-stat-card__label">Refund Processing / Completed</span>
            <strong class="adm-stat-card__value">{{
              s.refundProcessingCount + s.completedCount
            }}</strong>
          </div>
        </div>
      }

      <div class="adm-card" style="margin-bottom: 1.25rem">
        <div
          style="display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.75rem; margin-bottom: 1rem"
        >
          <div style="display: flex; flex-wrap: wrap; gap: 0.75rem">
            <input
              type="search"
              class="adm-input"
              style="max-width: 240px"
              placeholder="Search return # or order #..."
              [ngModel]="search()"
              (ngModelChange)="search.set($event)"
              (keyup.enter)="loadReturns()"
            />
            <select
              class="adm-input"
              style="max-width: 210px"
              [ngModel]="statusFilter()"
              (ngModelChange)="statusFilter.set($event); loadReturns()"
            >
              <option value="">All Statuses</option>
              <option value="requested">Requested</option>
              <option value="under_review">Under Review</option>
              <option value="approved">Approved</option>
              <option value="pickup_scheduled">Pickup Scheduled</option>
              <option value="in_transit">In Transit</option>
              <option value="received">Received</option>
              <option value="inspection_pending">Inspection Pending</option>
              <option value="inspection_passed">Inspection Passed</option>
              <option value="inspection_failed">Inspection Failed</option>
              <option value="refund_processing">Refund Processing</option>
              <option value="refunded">Refunded</option>
              <option value="completed">Completed</option>
              <option value="rejected">Rejected</option>
            </select>
            <button type="button" class="adm-btn adm-btn--primary" (click)="loadReturns()">
              Search
            </button>
          </div>
          <button
            type="button"
            class="adm-btn adm-btn--ghost"
            (click)="showPolicyPanel.set(!showPolicyPanel())"
          >
            {{ showPolicyPanel() ? 'Hide Policy Settings' : 'Configure Return Policy' }}
          </button>
        </div>

        @if (showPolicyPanel()) {
          <div
            style="padding: 1rem; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; margin-bottom: 1rem"
          >
            <h3 style="margin: 0 0 0.75rem">Active Return Policies</h3>
            @for (pol of adminService.policies(); track pol.id) {
              <div
                style="display: grid; gap: 0.65rem; padding: 0.75rem; background: #fff; border: 1px solid #e2e8f0; border-radius: 8px; margin-bottom: 0.75rem"
              >
                <div
                  style="display: flex; justify-content: space-between; flex-wrap: wrap; gap: 0.5rem"
                >
                  <strong
                    >{{ pol.name }}
                    @if (pol.isDefault) {
                      <span>(Default)</span>
                    }
                  </strong>
                  <span
                    >Window: {{ pol.returnWindowDays }} days · Shipping:
                    {{ pol.returnShippingPayer }}</span
                  >
                </div>
                <div style="display: flex; flex-wrap: wrap; gap: 0.75rem; align-items: center">
                  <label>
                    Window (days):
                    <input
                      type="number"
                      min="0"
                      max="365"
                      class="adm-input"
                      style="width: 85px"
                      [ngModel]="pol.returnWindowDays"
                      [name]="'win_' + pol.id"
                      (ngModelChange)="editPolicyField(pol, 'returnWindowDays', $event)"
                    />
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      [ngModel]="pol.allowOpenedProducts"
                      [name]="'open_' + pol.id"
                      (ngModelChange)="editPolicyField(pol, 'allowOpenedProducts', $event)"
                    />
                    Allow Opened Items
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      [ngModel]="pol.allowPartialReturns"
                      [name]="'part_' + pol.id"
                      (ngModelChange)="editPolicyField(pol, 'allowPartialReturns', $event)"
                    />
                    Allow Partial Returns
                  </label>
                  <select
                    class="adm-input"
                    style="width: auto"
                    [ngModel]="pol.returnShippingPayer"
                    [name]="'ship_' + pol.id"
                    (ngModelChange)="editPolicyField(pol, 'returnShippingPayer', $event)"
                  >
                    <option value="conditional_seller_on_defect">Seller Pays on Defect</option>
                    <option value="seller_paid">Always Seller Paid</option>
                    <option value="customer_paid">Customer Paid</option>
                  </select>
                </div>
              </div>
            }
          </div>
        }

        @if (error(); as err) {
          <div class="adm-alert adm-alert--danger" role="alert">{{ err }}</div>
        } @else {
          <div style="overflow-x: auto">
            <table class="adm-table">
              <thead>
                <tr>
                  <th>Return #</th>
                  <th>Customer</th>
                  <th>Order #</th>
                  <th>Reason & Condition</th>
                  <th>Est. Refund</th>
                  <th>Status</th>
                  <th>Requested</th>
                </tr>
              </thead>
              <tbody>
                @for (r of adminService.returns(); track r.id) {
                  <tr>
                    <td>
                      <a [routerLink]="['/admin/returns', r.id]">
                        <strong>{{ r.returnNumber }}</strong>
                      </a>
                    </td>
                    <td>
                      <div>{{ r.customer.name }}</div>
                      <small style="color: #64748b">{{ r.customer.email }}</small>
                    </td>
                    <td>{{ r.orderNumber }}</td>
                    <td>
                      <div>{{ r.reasonLabel }}</div>
                      <small style="color: #64748b">Condition: {{ r.productCondition }}</small>
                    </td>
                    <td>{{ r.estimatedRefundAmount | currency: 'INR' : 'symbol' : '1.2-2' }}</td>
                    <td>
                      <span class="adm-badge">{{ r.status.replace('_', ' ') }}</span>
                    </td>
                    <td>{{ r.createdAt | date: 'short' }}</td>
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
export class AdminReturnListPage implements OnInit {
  protected readonly adminService = inject(AdminSupportReturnsService);
  private readonly platformService = inject(PlatformService);

  protected readonly search = signal('');
  protected readonly statusFilter = signal('');
  protected readonly showPolicyPanel = signal(false);
  protected readonly error = signal<string | null>(null);

  public ngOnInit(): void {
    if (this.platformService.isBrowser) {
      this.loadReturns();
      this.adminService.loadReturnPolicies().subscribe({ error: () => undefined });
    }
  }

  protected loadReturns(): void {
    this.error.set(null);
    this.adminService
      .loadAdminReturns({
        search: this.search(),
        status: this.statusFilter(),
      })
      .subscribe({
        error: () => this.error.set('Unable to load return queue.'),
      });
  }

  protected editPolicyField(
    policy: ReturnPolicyDto,
    field:
      'returnWindowDays' | 'allowOpenedProducts' | 'allowPartialReturns' | 'returnShippingPayer',
    value: unknown,
  ): void {
    const patch: Record<string, unknown> = {
      [field]:
        field === 'returnWindowDays'
          ? Math.max(0, Number(value) || 0)
          : field === 'returnShippingPayer'
            ? (value as ReturnShippingPayer)
            : Boolean(value),
    };
    this.adminService.updateReturnPolicy(policy.id, patch).subscribe({ error: () => undefined });
  }
}
