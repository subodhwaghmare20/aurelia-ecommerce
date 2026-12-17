import { CurrencyPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal, type OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type { ApiErrorResponse } from '../../../../core/models/api-response.model';
import { PlatformService } from '../../../../core/services/platform.service';
import { SeoService } from '../../../../core/services/seo.service';
import { AccountShell } from '../../../account/components/account-shell/account-shell';
import type { ReturnItemCondition } from '../../models/support-returns.models';
import { CustomerReturnsRefundsService } from '../../services/returns-cancellations-refunds.service';

@Component({
  selector: 'app-customer-return-create-page',
  standalone: true,
  imports: [RouterLink, CurrencyPipe, FormsModule, AccountShell],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-account-shell>
      <div class="acct-card">
        <div style="margin-bottom: 1rem">
          <a routerLink="/account/returns" class="auth-btn auth-btn--secondary" style="width: auto">
            ← Back to My Returns
          </a>
        </div>

        <h2 class="acct-card__title">Request Order Return</h2>

        @if (error(); as err) {
          <div class="auth-alert auth-alert--error" role="alert" style="margin-bottom: 1rem">
            {{ err }}
          </div>
        }

        @if (returnsService.loading() && !returnsService.eligibility()) {
          <div class="acct-skeleton" style="height: 220px" aria-busy="true"></div>
        } @else if (returnsService.eligibility(); as elig) {
          <div
            style="
              padding: 0.9rem 1rem;
              background: #f8fafc;
              border: 1px solid #e2e8f0;
              border-radius: 8px;
              margin-bottom: 1rem;
            "
          >
            <div><strong>Applicable Return Policy:</strong> {{ elig.policy.policyName }}</div>
            <div style="font-size: 0.88rem; color: #475569; margin-top: 0.25rem">
              Return Window: {{ elig.policy.returnWindowDays }} days from delivery · Shipping:
              {{ elig.policy.returnShippingPayer.replace('_', ' ') }} · Opened Products:
              {{ elig.policy.allowOpenedProducts ? 'Accepted' : 'Unopened only' }}
            </div>
          </div>

          @if (!elig.eligible) {
            <div class="auth-alert auth-alert--error">
              {{ elig.blockingReason || 'This order is currently ineligible for return.' }}
            </div>
          } @else {
            <form (ngSubmit)="onSubmit(elig.orderId)" style="display: grid; gap: 1rem">
              <div>
                <h3 style="margin: 0 0 0.5rem">Select Delivered Items to Return</h3>
                @for (item of elig.items; track item.orderItemId) {
                  <div
                    style="
                      display: flex;
                      justify-content: space-between;
                      align-items: center;
                      gap: 1rem;
                      padding: 0.75rem;
                      border: 1px solid #e2e8f0;
                      border-radius: 8px;
                      margin-bottom: 0.5rem;
                    "
                  >
                    <div>
                      <strong>{{ item.productName }}</strong> ({{ item.sku }})
                      <div style="font-size: 0.85rem; color: #64748b">
                        Eligible: {{ item.remainingEligibleQuantity }} of
                        {{ item.orderedQuantity }} · Est. Refund/Unit:
                        {{ item.estimatedRefundPerUnit | currency: 'INR' : 'symbol' : '1.2-2' }}
                      </div>
                      @if (!item.eligible && item.ineligibilityReason) {
                        <div style="font-size: 0.8rem; color: #b91c1c">
                          {{ item.ineligibilityReason }}
                        </div>
                      }
                    </div>
                    @if (item.eligible) {
                      <div style="display: flex; align-items: center; gap: 0.5rem">
                        <label [for]="'ret-qty-' + item.orderItemId">Qty:</label>
                        <input
                          [id]="'ret-qty-' + item.orderItemId"
                          type="number"
                          min="0"
                          [max]="item.remainingEligibleQuantity"
                          class="auth-input"
                          style="width: 80px"
                          [ngModel]="selectedQty(item.orderItemId)"
                          [name]="'qty_' + item.orderItemId"
                          (ngModelChange)="setQty(item.orderItemId, $event)"
                        />
                      </div>
                    }
                  </div>
                }
              </div>

              <div
                style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 1rem"
              >
                <div>
                  <label
                    for="ret-reason"
                    style="display: block; font-weight: 600; margin-bottom: 0.35rem"
                  >
                    Return Reason
                  </label>
                  <select
                    id="ret-reason"
                    name="reasonCode"
                    class="auth-input"
                    [ngModel]="reasonCode()"
                    (ngModelChange)="reasonCode.set($event)"
                  >
                    @for (r of elig.allowedReasons; track r.code) {
                      <option [value]="r.code">{{ r.label }}</option>
                    }
                  </select>
                </div>

                <div>
                  <label
                    for="ret-condition"
                    style="display: block; font-weight: 600; margin-bottom: 0.35rem"
                  >
                    Product Condition
                  </label>
                  <select
                    id="ret-condition"
                    name="productCondition"
                    class="auth-input"
                    [ngModel]="productCondition()"
                    (ngModelChange)="productCondition.set($event)"
                  >
                    <option value="unopened">Unopened / Sealed</option>
                    <option value="opened_unused">Opened (Unused)</option>
                    <option value="defective">Defective / Not Working</option>
                    <option value="damaged">Physically Damaged</option>
                    <option value="wrong_item">Wrong Item Delivered</option>
                    <option value="missing_parts">Missing Parts</option>
                  </select>
                </div>
              </div>

              <div>
                <label
                  for="ret-explanation"
                  style="display: block; font-weight: 600; margin-bottom: 0.35rem"
                >
                  Detailed Explanation
                </label>
                <textarea
                  id="ret-explanation"
                  name="detailedExplanation"
                  rows="4"
                  required
                  class="auth-input"
                  placeholder="Describe why you are returning the selected item(s)..."
                  [ngModel]="explanation()"
                  (ngModelChange)="explanation.set($event)"
                ></textarea>
              </div>

              <div>
                <label
                  for="ret-evidence"
                  style="display: block; font-weight: 600; margin-bottom: 0.35rem"
                >
                  Supporting Evidence Images (JPG/PNG/WebP, max 5 files)
                </label>
                <input
                  id="ret-evidence"
                  type="file"
                  multiple
                  accept=".jpg,.jpeg,.png,.webp"
                  (change)="onFilesSelected($event)"
                />
              </div>

              <div>
                <button
                  type="submit"
                  class="auth-btn"
                  style="width: auto"
                  [disabled]="returnsService.submitting()"
                >
                  {{
                    returnsService.submitting() ? 'Submitting Return...' : 'Submit Return Request'
                  }}
                </button>
              </div>
            </form>
          }
        }
      </div>
    </app-account-shell>
  `,
})
export class CustomerReturnCreatePage implements OnInit {
  protected readonly returnsService = inject(CustomerReturnsRefundsService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly platformService = inject(PlatformService);
  private readonly seoService = inject(SeoService);

  protected readonly qtyMap = signal<Record<string, number>>({});
  protected readonly reasonCode = signal('defective_or_not_working');
  protected readonly productCondition = signal<ReturnItemCondition>('defective');
  protected readonly explanation = signal('');
  protected readonly files = signal<readonly File[]>([]);
  protected readonly error = signal<string | null>(null);

  public ngOnInit(): void {
    this.seoService.updateMetadata({
      title: 'Request Return | Aurelia Commerce',
      description: 'Submit an item return request under store policy.',
      canonicalPath: '/account/returns/new',
      robots: 'noindex, nofollow',
    });

    const orderParam =
      this.route.snapshot?.queryParamMap?.get('order') ??
      this.route.snapshot?.queryParamMap?.get('orderNumber') ??
      '';
    if (this.platformService.isBrowser && orderParam) {
      this.returnsService.getReturnEligibility(orderParam).subscribe({
        next: (elig) => {
          if (elig.allowedReasons.length > 0) {
            this.reasonCode.set(elig.allowedReasons[0]!.code);
          }
        },
        error: () => this.error.set('Unable to evaluate return eligibility for this order.'),
      });
    }
  }

  protected selectedQty(itemId: string): number {
    return this.qtyMap()[itemId] ?? 0;
  }

  protected setQty(itemId: string, val: unknown): void {
    const qty = Math.max(0, Number(val) || 0);
    this.qtyMap.update((curr) => ({ ...curr, [itemId]: qty }));
  }

  protected onFilesSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.files.set(input.files ? Array.from(input.files).slice(0, 5) : []);
  }

  protected onSubmit(orderId: string): void {
    const selectedItems = Object.entries(this.qtyMap())
      .filter(([, q]) => q > 0)
      .map(([orderItemId, quantity]) => ({ orderItemId, quantity }));

    if (selectedItems.length === 0) {
      this.error.set('Select at least one eligible item quantity to return.');
      return;
    }
    if (this.explanation().trim().length < 5) {
      this.error.set('Please enter an explanation of at least 5 characters.');
      return;
    }

    this.error.set(null);
    this.returnsService
      .submitReturnRequest({
        orderId,
        items: selectedItems,
        reasonCode: this.reasonCode(),
        detailedExplanation: this.explanation().trim(),
        productCondition: this.productCondition(),
        requestedResolution: 'refund',
        files: this.files(),
      })
      .subscribe({
        next: (ret) => {
          void this.router.navigate(['/account/returns', ret.id]);
        },
        error: (err: unknown) => {
          const body =
            err instanceof HttpErrorResponse ? (err.error as Partial<ApiErrorResponse>) : undefined;
          this.error.set(body?.message || 'Unable to submit return request.');
        },
      });
  }
}
