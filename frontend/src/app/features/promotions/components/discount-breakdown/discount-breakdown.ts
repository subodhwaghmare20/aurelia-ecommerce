import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import type { CartSummaryDto } from '../../../cart/models/cart.models';
import { PricingService } from '../../services/pricing.service';

@Component({
  selector: 'app-discount-breakdown',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (summary(); as s) {
      @if (
        (s.automaticDiscount ?? 0) > 0 || s.couponDiscount > 0 || (s.shippingDiscount ?? 0) > 0
      ) {
        <div class="promo-breakdown" aria-label="Promotional discount breakdown">
          @if ((s.appliedCampaigns?.length ?? 0) > 0) {
            <div class="promo-breakdown__list">
              @for (camp of s.appliedCampaigns ?? []; track camp.campaignId) {
                <div class="promo-breakdown__row">
                  <span>
                    Offer: <strong>{{ camp.name }}</strong>
                  </span>
                  <span class="promo-breakdown__val">
                    @if (camp.discountAmount > 0) {
                      -{{ pricing.formatInr(camp.discountAmount) }}
                    }
                    @if (camp.shippingDiscount > 0) {
                      Free Shipping (-{{ pricing.formatInr(camp.shippingDiscount) }})
                    }
                  </span>
                </div>
              }
            </div>
          }

          @if (s.couponDiscount > 0) {
            <div class="promo-breakdown__row">
              <span>Coupon Savings ({{ s.couponCode }})</span>
              <span class="promo-breakdown__val">-{{ pricing.formatInr(s.couponDiscount) }}</span>
            </div>
          }

          @if ((s.shippingDiscount ?? 0) > 0) {
            <div class="promo-breakdown__row">
              <span>Promotional Shipping Waiver</span>
              <span class="promo-breakdown__val"
                >-{{ pricing.formatInr(s.shippingDiscount ?? 0) }}</span
              >
            </div>
          }
        </div>
      }
    }
  `,
  styles: [
    `
      .promo-breakdown {
        margin: 0.45rem 0 0.65rem;
        padding: 0.55rem 0.7rem;
        border-radius: 8px;
        background: #f0fdf4;
        border: 1px solid #bbf7d0;
        display: flex;
        flex-direction: column;
        gap: 0.3rem;
        font-size: 0.78rem;
      }
      .promo-breakdown__list {
        display: flex;
        flex-direction: column;
        gap: 0.25rem;
      }
      .promo-breakdown__row {
        display: flex;
        justify-content: space-between;
        gap: 0.5rem;
        color: #166534;
      }
      .promo-breakdown__val {
        font-weight: 700;
        white-space: nowrap;
      }
    `,
  ],
})
export class DiscountBreakdownComponent {
  protected readonly pricing = inject(PricingService);
  public readonly summary = input<CartSummaryDto | null>(null);
}
