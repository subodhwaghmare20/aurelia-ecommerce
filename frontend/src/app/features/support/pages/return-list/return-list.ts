import { CurrencyPipe, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal, type OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PlatformService } from '../../../../core/services/platform.service';
import { SeoService } from '../../../../core/services/seo.service';
import { AccountShell } from '../../../account/components/account-shell/account-shell';
import type { ReturnStatus } from '../../models/support-returns.models';
import { CustomerReturnsRefundsService } from '../../services/returns-cancellations-refunds.service';

@Component({
  selector: 'app-customer-return-list-page',
  standalone: true,
  imports: [RouterLink, DatePipe, CurrencyPipe, FormsModule, AccountShell],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-account-shell>
      <div class="acct-card">
        <div
          style="
            display: flex;
            flex-wrap: wrap;
            justify-content: space-between;
            align-items: center;
            gap: 1rem;
            margin-bottom: 1.25rem;
          "
        >
          <div>
            <h2 class="acct-card__title" style="margin: 0">My Returns</h2>
            <p class="acct-card__desc" style="margin: 0.25rem 0 0">
              Monitor return approvals, pickup details when scheduled, inspection outcomes, and
              refund links.
            </p>
          </div>
          <a routerLink="/account/orders" class="auth-btn auth-btn--secondary" style="width: auto">
            Select Order to Return
          </a>
        </div>

        <div style="margin-bottom: 1rem">
          <select
            class="auth-input"
            style="max-width: 240px"
            [ngModel]="statusFilter()"
            (ngModelChange)="statusFilter.set($event); loadReturns()"
          >
            <option value="">All Statuses</option>
            <option value="requested">Requested</option>
            <option value="under_review">Under Review</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="pickup_scheduled">Pickup Scheduled</option>
            <option value="in_transit">In Transit</option>
            <option value="received">Received</option>
            <option value="inspection_pending">Inspection Pending</option>
            <option value="inspection_passed">Inspection Passed</option>
            <option value="inspection_failed">Inspection Failed</option>
            <option value="refund_processing">Refund Processing</option>
            <option value="refunded">Refunded</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>

        @if (error(); as err) {
          <div class="auth-alert auth-alert--error" role="alert">{{ err }}</div>
        } @else if (returnsService.loading() && returnsService.returns().length === 0) {
          <div class="acct-skeleton" style="height: 180px" aria-busy="true"></div>
        } @else if (returnsService.returns().length === 0) {
          <div class="ord-empty">
            <p style="margin: 0 0 0.75rem">No return requests found.</p>
            <a routerLink="/account/orders" class="auth-btn" style="width: auto">
              View Delivered Orders
            </a>
          </div>
        } @else {
          <div style="overflow-x: auto">
            <table class="adm-table" style="width: 100%; border-collapse: collapse">
              <thead>
                <tr>
                  <th>Return #</th>
                  <th>Order #</th>
                  <th>Products & Qty</th>
                  <th>Reason</th>
                  <th>Status</th>
                  <th>Refund Status</th>
                  <th>Requested</th>
                </tr>
              </thead>
              <tbody>
                @for (ret of returnsService.returns(); track ret.id) {
                  <tr>
                    <td>
                      <a [routerLink]="['/account/returns', ret.id]" style="font-weight: 600">
                        {{ ret.returnNumber }}
                      </a>
                    </td>
                    <td>
                      <a [routerLink]="['/account/orders', ret.orderNumber]">
                        {{ ret.orderNumber }}
                      </a>
                    </td>
                    <td>
                      @for (item of ret.items; track item.orderItemId) {
                        <div>{{ item.productName }} × {{ item.requestedQuantity }}</div>
                      }
                    </td>
                    <td>{{ ret.reasonLabel }}</td>
                    <td>
                      <span class="ord-pay-pill">{{ ret.status.replace('_', ' ') }}</span>
                    </td>
                    <td>
                      @if (ret.refundReference) {
                        <span>{{ ret.refundReference }}</span>
                      } @else {
                        <span>{{
                          ret.estimatedRefundAmount | currency: 'INR' : 'symbol' : '1.2-2'
                        }}</span>
                      }
                    </td>
                    <td>{{ ret.createdAt | date: 'mediumDate' }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </div>
    </app-account-shell>
  `,
})
export class CustomerReturnListPage implements OnInit {
  protected readonly returnsService = inject(CustomerReturnsRefundsService);
  private readonly platformService = inject(PlatformService);
  private readonly seoService = inject(SeoService);

  protected readonly statusFilter = signal<ReturnStatus | ''>('');
  protected readonly error = signal<string | null>(null);

  public ngOnInit(): void {
    this.seoService.updateMetadata({
      title: 'My Returns | Aurelia Commerce',
      description: 'Track product return requests and statuses.',
      canonicalPath: '/account/returns',
      robots: 'noindex, nofollow',
    });
    if (this.platformService.isBrowser) {
      this.loadReturns();
    }
  }

  protected loadReturns(): void {
    this.error.set(null);
    this.returnsService.loadMyReturns({ status: this.statusFilter() }).subscribe({
      error: () => this.error.set('Unable to load return requests.'),
    });
  }
}
