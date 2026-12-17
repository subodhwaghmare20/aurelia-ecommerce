import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal, type OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import type { ApiErrorResponse } from '../../../../core/models/api-response.model';
import { PlatformService } from '../../../../core/services/platform.service';
import { SeoService } from '../../../../core/services/seo.service';
import { AccountShell } from '../../../account/components/account-shell/account-shell';
import { CustomerReturnsRefundsService } from '../../services/returns-cancellations-refunds.service';

@Component({
  selector: 'app-customer-return-detail-page',
  standalone: true,
  imports: [RouterLink, DatePipe, CurrencyPipe, FormsModule, AccountShell],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-account-shell>
      <div class="acct-card">
        <div style="margin-bottom: 1rem">
          <a routerLink="/account/returns" class="auth-btn auth-btn--secondary" style="width: auto">
            ← Back to My Returns
          </a>
        </div>

        @if (error(); as err) {
          <div class="auth-alert auth-alert--error" role="alert">{{ err }}</div>
        } @else if (returnsService.loading() && !returnsService.currentReturn()) {
          <div class="acct-skeleton" style="height: 240px" aria-busy="true"></div>
        } @else if (returnsService.currentReturn(); as ret) {
          <div
            style="
              display: flex;
              flex-wrap: wrap;
              justify-content: space-between;
              gap: 1rem;
              border-bottom: 1px solid #e2e8f0;
              padding-bottom: 1rem;
            "
          >
            <div>
              <p style="margin: 0; font-size: 0.85rem; color: #64748b">
                <code>{{ ret.returnNumber }}</code> · Order
                <a [routerLink]="['/account/orders', ret.orderNumber]">{{ ret.orderNumber }}</a>
              </p>
              <h2 class="acct-card__title" style="margin: 0.25rem 0">Return Request Details</h2>
              <p style="margin: 0; font-size: 0.85rem; color: #64748b">
                Requested {{ ret.createdAt | date: 'medium' }} · Estimated Refund:
                <strong>{{
                  ret.estimatedRefundAmount | currency: 'INR' : 'symbol' : '1.2-2'
                }}</strong>
              </p>
            </div>
            <div style="display: flex; gap: 0.75rem; align-items: center">
              <span class="ord-pay-pill">{{ ret.status.replace('_', ' ') }}</span>
              @if (ret.canCancel) {
                <button
                  type="button"
                  class="auth-btn auth-btn--secondary ord-btn--danger"
                  style="width: auto"
                  [disabled]="returnsService.submitting()"
                  (click)="onCancelReturn(ret.id)"
                >
                  Cancel Return
                </button>
              }
            </div>
          </div>

          @if (ret.adminDecision.rejectionReason) {
            <div class="auth-alert auth-alert--error" style="margin-top: 1rem">
              <strong>Rejection Reason:</strong> {{ ret.adminDecision.rejectionReason }}
            </div>
          }

          @if (ret.pickupDetails) {
            <div class="auth-alert" style="margin-top: 1rem; background: #eff6ff; color: #1e3a8a">
              <strong>Return Pickup:</strong>
              {{ ret.pickupDetails.carrierName || 'Assigned Carrier' }}
              @if (ret.pickupDetails.trackingNumber) {
                · Tracking: <code>{{ ret.pickupDetails.trackingNumber }}</code>
              }
              @if (ret.pickupDetails.scheduledAt) {
                · Scheduled: {{ ret.pickupDetails.scheduledAt | date: 'medium' }}
              }
            </div>
          }

          @if (ret.inspectionSummary) {
            <div class="auth-alert" style="margin-top: 1rem; background: #f8fafc; color: #0f172a">
              <strong>Inspection Result:</strong> {{ ret.inspectionSummary.overallResult }} ({{
                ret.inspectionSummary.inspectedAt | date: 'medium'
              }})
              @if (ret.inspectionSummary.notes) {
                — {{ ret.inspectionSummary.notes }}
              }
            </div>
          }

          <div style="margin-top: 1.25rem">
            <h3 style="margin: 0 0 0.5rem">Returned Items</h3>
            @for (item of ret.items; track item.orderItemId) {
              <div
                style="
                  display: flex;
                  justify-content: space-between;
                  padding: 0.65rem 0;
                  border-bottom: 1px solid #f1f5f9;
                "
              >
                <div>
                  <strong>{{ item.productName }}</strong> (SKU: {{ item.sku }})
                  <div style="font-size: 0.85rem; color: #64748b">
                    Quantity: {{ item.requestedQuantity }} of {{ item.orderedQuantity }}
                  </div>
                </div>
                <strong>{{ item.refundableAmount | currency: 'INR' : 'symbol' : '1.2-2' }}</strong>
              </div>
            }
          </div>

          <div style="margin-top: 1.25rem">
            <h3 style="margin: 0 0 0.5rem">Applicable Policy Snapshot</h3>
            <div
              style="padding: 0.85rem; background: #f8fafc; border-radius: 8px; font-size: 0.88rem"
            >
              <div>
                <strong>{{ ret.policySnapshot.policyName }}</strong> ({{
                  ret.policySnapshot.returnWindowDays
                }}
                day window)
              </div>
              <div>
                Return Shipping: {{ ret.policySnapshot.returnShippingPayer.replace('_', ' ') }}
              </div>
              <div>
                Partial Returns:
                {{ ret.policySnapshot.allowPartialReturns ? 'Allowed' : 'Full order only' }}
              </div>
              @if (ret.policySnapshot.conditionRequirements.length > 0) {
                <ul style="margin: 0.35rem 0 0; padding-left: 1.2rem">
                  @for (req of ret.policySnapshot.conditionRequirements; track $index) {
                    <li>{{ req }}</li>
                  }
                </ul>
              }
            </div>
          </div>

          <div style="margin-top: 1.25rem">
            <h3 style="margin: 0 0 0.5rem">Status Timeline</h3>
            <ul style="list-style: none; padding: 0; margin: 0; display: grid; gap: 0.6rem">
              @for (evt of ret.statusHistory; track $index) {
                <li
                  style="padding: 0.6rem 0.85rem; border-left: 3px solid #334155; background: #f8fafc"
                >
                  <div style="display: flex; justify-content: space-between; font-size: 0.85rem">
                    <strong>{{ evt.newStatus.replace('_', ' ') }}</strong>
                    <span style="color: #64748b">{{ evt.occurredAt | date: 'short' }}</span>
                  </div>
                  @if (evt.reason) {
                    <div style="font-size: 0.85rem; color: #475569">{{ evt.reason }}</div>
                  }
                </li>
              }
            </ul>
          </div>
        }
      </div>
    </app-account-shell>
  `,
})
export class CustomerReturnDetailPage implements OnInit {
  protected readonly returnsService = inject(CustomerReturnsRefundsService);
  private readonly route = inject(ActivatedRoute);
  private readonly platformService = inject(PlatformService);
  private readonly seoService = inject(SeoService);

  protected readonly error = signal<string | null>(null);

  public ngOnInit(): void {
    const returnId = this.route.snapshot?.paramMap?.get('returnId') ?? '';
    this.seoService.updateMetadata({
      title: 'Return Details | Aurelia Commerce',
      description: 'View return timeline, policy snapshot, and refund status.',
      canonicalPath: '/account/returns',
      robots: 'noindex, nofollow',
    });
    if (this.platformService.isBrowser && returnId) {
      this.returnsService.getMyReturn(returnId).subscribe({
        error: () => this.error.set('Return request not found.'),
      });
    }
  }

  protected onCancelReturn(returnId: string): void {
    this.returnsService.cancelMyReturn(returnId, 'Customer withdrew return request').subscribe({
      error: (err: unknown) => {
        const body =
          err instanceof HttpErrorResponse ? (err.error as Partial<ApiErrorResponse>) : undefined;
        this.error.set(body?.message || 'Unable to cancel return request.');
      },
    });
  }
}
