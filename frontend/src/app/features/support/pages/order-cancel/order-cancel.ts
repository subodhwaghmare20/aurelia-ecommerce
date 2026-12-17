import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal, type OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import type { ApiErrorResponse } from '../../../../core/models/api-response.model';
import { PlatformService } from '../../../../core/services/platform.service';
import { SeoService } from '../../../../core/services/seo.service';
import { AccountShell } from '../../../account/components/account-shell/account-shell';
import { OrderService } from '../../../orders/services/order.service';
import { CustomerReturnsRefundsService } from '../../services/returns-cancellations-refunds.service';

@Component({
  selector: 'app-customer-order-cancel-page',
  standalone: true,
  imports: [RouterLink, DatePipe, CurrencyPipe, FormsModule, AccountShell],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-account-shell>
      <div class="acct-card">
        <div style="margin-bottom: 1rem">
          <a
            [routerLink]="['/account/orders', orderIdentifier()]"
            class="auth-btn auth-btn--secondary"
            style="width: auto"
          >
            ← Back to Order {{ orderIdentifier() }}
          </a>
        </div>

        <h2 class="acct-card__title">Request Order Cancellation</h2>
        <p class="acct-card__desc">
          Submit a full or partial item cancellation request before packing or shipment.
        </p>

        @if (error(); as err) {
          <div class="auth-alert auth-alert--error" role="alert" style="margin-bottom: 1rem">
            {{ err }}
          </div>
        }
        @if (successMsg(); as msg) {
          <div class="auth-alert" style="margin-bottom: 1rem; background: #ecfdf5; color: #065f46">
            {{ msg }}
          </div>
        }

        @if (orderService.currentOrder(); as order) {
          <form (ngSubmit)="onSubmit(order.id)" style="display: grid; gap: 1rem">
            <div>
              <label style="display: flex; align-items: center; gap: 0.5rem; font-weight: 600">
                <input
                  type="checkbox"
                  [ngModel]="fullCancel()"
                  name="fullCancel"
                  (ngModelChange)="fullCancel.set($event)"
                />
                Cancel entire eligible order ({{ order.totalUnits }} unit(s))
              </label>
            </div>

            @if (!fullCancel()) {
              <div>
                <h3 style="margin: 0 0 0.5rem">Select Quantities to Cancel</h3>
                @for (item of order.items; track item.itemId) {
                  <div
                    style="
                      display: flex;
                      justify-content: space-between;
                      align-items: center;
                      padding: 0.65rem;
                      border: 1px solid #e2e8f0;
                      border-radius: 8px;
                      margin-bottom: 0.5rem;
                    "
                  >
                    <div>
                      <strong>{{ item.productName }}</strong> ({{ item.sku }})
                      <div style="font-size: 0.85rem; color: #64748b">
                        Ordered: {{ item.quantity }}
                      </div>
                    </div>
                    <input
                      type="number"
                      min="0"
                      [max]="item.quantity"
                      class="auth-input"
                      style="width: 80px"
                      [ngModel]="qtyMap()[item.itemId] ?? 0"
                      [name]="'cqty_' + item.itemId"
                      (ngModelChange)="setQty(item.itemId, $event)"
                    />
                  </div>
                }
              </div>
            }

            <div>
              <label
                for="cancel-req-reason"
                style="display: block; font-weight: 600; margin-bottom: 0.35rem"
              >
                Cancellation Reason
              </label>
              <textarea
                id="cancel-req-reason"
                name="reason"
                rows="3"
                required
                class="auth-input"
                placeholder="Tell us why you would like to cancel..."
                [ngModel]="reason()"
                (ngModelChange)="reason.set($event)"
              ></textarea>
            </div>

            <div>
              <button
                type="submit"
                class="auth-btn ord-btn--danger"
                style="width: auto"
                [disabled]="returnsService.submitting()"
              >
                {{ returnsService.submitting() ? 'Submitting...' : 'Submit Cancellation Request' }}
              </button>
            </div>
          </form>
        }

        @if (returnsService.orderCancellations().length > 0) {
          <div style="margin-top: 1.5rem">
            <h3 style="margin: 0 0 0.5rem">Submitted Cancellation Requests</h3>
            @for (req of returnsService.orderCancellations(); track req.id) {
              <div
                style="
                  padding: 0.75rem 1rem;
                  border: 1px solid #e2e8f0;
                  border-radius: 8px;
                  margin-bottom: 0.5rem;
                "
              >
                <div style="display: flex; justify-content: space-between">
                  <strong
                    ><code>{{ req.cancellationNumber }}</code> ({{ req.cancellationType }})</strong
                  >
                  <span class="ord-pay-pill">{{ req.status.replace('_', ' ') }}</span>
                </div>
                <div style="font-size: 0.85rem; color: #475569; margin-top: 0.25rem">
                  {{ req.reason }} · Est. Refund:
                  {{ req.refundAmount | currency: 'INR' : 'symbol' : '1.2-2' }}
                  · {{ req.createdAt | date: 'short' }}
                </div>
              </div>
            }
          </div>
        }
      </div>
    </app-account-shell>
  `,
})
export class CustomerOrderCancelPage implements OnInit {
  protected readonly orderService = inject(OrderService);
  protected readonly returnsService = inject(CustomerReturnsRefundsService);
  private readonly route = inject(ActivatedRoute);
  private readonly platformService = inject(PlatformService);
  private readonly seoService = inject(SeoService);

  protected readonly orderIdentifier = signal('');
  protected readonly fullCancel = signal(true);
  protected readonly qtyMap = signal<Record<string, number>>({});
  protected readonly reason = signal('');
  protected readonly error = signal<string | null>(null);
  protected readonly successMsg = signal<string | null>(null);

  public ngOnInit(): void {
    const orderId = this.route.snapshot?.paramMap?.get('orderId') ?? '';
    this.orderIdentifier.set(orderId);
    this.seoService.updateMetadata({
      title: 'Order Cancellation | Aurelia Commerce',
      description: 'Submit full or partial cancellation request.',
      canonicalPath: '/account/orders',
      robots: 'noindex, nofollow',
    });

    if (this.platformService.isBrowser && orderId) {
      this.orderService.getOrderDetails(orderId).subscribe({
        error: () => this.error.set('Unable to load order details.'),
      });
      this.returnsService.loadOrderCancellations(orderId).subscribe({ error: () => undefined });
    }
  }

  protected setQty(itemId: string, val: unknown): void {
    this.qtyMap.update((curr) => ({ ...curr, [itemId]: Math.max(0, Number(val) || 0) }));
  }

  protected onSubmit(orderId: string): void {
    const reasonText = this.reason().trim();
    if (reasonText.length < 3) {
      this.error.set('Please enter a cancellation reason (at least 3 characters).');
      return;
    }

    const items = this.fullCancel()
      ? undefined
      : Object.entries(this.qtyMap())
          .filter(([, q]) => q > 0)
          .map(([orderItemId, quantity]) => ({ orderItemId, quantity }));

    if (!this.fullCancel() && (!items || items.length === 0)) {
      this.error.set('Select at least one item quantity for partial cancellation.');
      return;
    }

    this.error.set(null);
    this.successMsg.set(null);
    this.returnsService
      .submitOrderCancellationRequest(orderId, { reason: reasonText, items })
      .subscribe({
        next: (created) => {
          this.reason.set('');
          this.successMsg.set(
            `Cancellation request ${created.cancellationNumber} submitted with status "${created.status}".`,
          );
        },
        error: (err: unknown) => {
          const body =
            err instanceof HttpErrorResponse ? (err.error as Partial<ApiErrorResponse>) : undefined;
          this.error.set(body?.message || 'Unable to submit cancellation request.');
        },
      });
  }
}
