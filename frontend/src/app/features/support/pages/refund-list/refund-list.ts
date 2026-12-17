import { CurrencyPipe, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal, type OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PlatformService } from '../../../../core/services/platform.service';
import { SeoService } from '../../../../core/services/seo.service';
import { AccountShell } from '../../../account/components/account-shell/account-shell';
import { CustomerReturnsRefundsService } from '../../services/returns-cancellations-refunds.service';

@Component({
  selector: 'app-customer-refund-list-page',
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
            <h2 class="acct-card__title" style="margin: 0">Refund History</h2>
            <p class="acct-card__desc" style="margin: 0.25rem 0 0">
              Authoritative payment gateway refund records linked to your cancellations and returns.
            </p>
          </div>

          <select
            class="auth-input"
            style="max-width: 210px"
            [ngModel]="statusFilter()"
            (ngModelChange)="statusFilter.set($event); loadRefunds()"
          >
            <option value="">All Refund Statuses</option>
            <option value="requested">Requested</option>
            <option value="pending">Pending</option>
            <option value="processing">Processing</option>
            <option value="succeeded">Succeeded</option>
            <option value="failed">Failed</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>

        @if (error(); as err) {
          <div class="auth-alert auth-alert--error" role="alert">{{ err }}</div>
        } @else if (returnsService.loading() && returnsService.refunds().length === 0) {
          <div class="acct-skeleton" style="height: 180px" aria-busy="true"></div>
        } @else if (returnsService.refunds().length === 0) {
          <div class="ord-empty">No refund transactions recorded yet.</div>
        } @else {
          <div style="overflow-x: auto">
            <table class="adm-table" style="width: 100%; border-collapse: collapse">
              <thead>
                <tr>
                  <th>Refund Ref</th>
                  <th>Order #</th>
                  <th>Amount</th>
                  <th>Reason</th>
                  <th>Status</th>
                  <th>Initiated</th>
                  <th>Completed</th>
                </tr>
              </thead>
              <tbody>
                @for (ref of returnsService.refunds(); track ref.id) {
                  <tr>
                    <td>
                      <code>{{ ref.refundReference }}</code>
                      @if (ref.failureReason) {
                        <div style="font-size: 0.78rem; color: #b91c1c">
                          {{ ref.failureReason }}
                        </div>
                      }
                    </td>
                    <td>
                      <a [routerLink]="['/account/orders', ref.orderNumber]">
                        {{ ref.orderNumber }}
                      </a>
                    </td>
                    <td>
                      <strong>{{ ref.amount | currency: 'INR' : 'symbol' : '1.2-2' }}</strong>
                    </td>
                    <td>{{ ref.reason }}</td>
                    <td>
                      <span class="ord-pay-pill">{{ ref.status }}</span>
                    </td>
                    <td>{{ ref.createdAt | date: 'mediumDate' }}</td>
                    <td>
                      @if (ref.completedAt) {
                        {{ ref.completedAt | date: 'medium' }}
                      } @else {
                        <span>—</span>
                      }
                    </td>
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
export class CustomerRefundListPage implements OnInit {
  protected readonly returnsService = inject(CustomerReturnsRefundsService);
  private readonly platformService = inject(PlatformService);
  private readonly seoService = inject(SeoService);

  protected readonly statusFilter = signal('');
  protected readonly error = signal<string | null>(null);

  public ngOnInit(): void {
    this.seoService.updateMetadata({
      title: 'Refund History | Aurelia Commerce',
      description: 'View confirmed refund statuses and breakdown.',
      canonicalPath: '/account/refunds',
      robots: 'noindex, nofollow',
    });
    if (this.platformService.isBrowser) {
      this.loadRefunds();
    }
  }

  protected loadRefunds(): void {
    this.error.set(null);
    this.returnsService.loadMyRefunds(1, 20, this.statusFilter()).subscribe({
      error: () => this.error.set('Unable to load refund history.'),
    });
  }
}
