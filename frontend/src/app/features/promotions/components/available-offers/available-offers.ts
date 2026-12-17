import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import type { CustomerCouponDto, PublicPromotionOfferDto } from '../../models/promotion.models';
import { PricingService } from '../../services/pricing.service';

@Component({
  selector: 'app-available-offers',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (campaigns().length > 0 || coupons().length > 0) {
      <section class="avail-offers" aria-label="Available offers and coupons">
        <h3 class="avail-offers__heading">Available Offers & Coupons</h3>

        @for (camp of campaigns(); track camp.id) {
          <div class="avail-offers__card">
            <span class="avail-offers__badge">{{ camp.badgeText || camp.discountLabel }}</span>
            <p class="avail-offers__title">{{ camp.name }}</p>
            @if (camp.description) {
              <p class="avail-offers__desc">{{ camp.description }}</p>
            }
          </div>
        }

        @for (coupon of coupons(); track coupon.id) {
          <div class="avail-offers__card avail-offers__card--coupon">
            <div class="avail-offers__coupon-head">
              <strong class="avail-offers__code">{{ coupon.code }}</strong>
              @if (allowQuickApply()) {
                <button
                  type="button"
                  class="avail-offers__apply"
                  [disabled]="applying()"
                  (click)="couponSelected.emit(coupon.code)"
                >
                  Apply
                </button>
              }
            </div>
            <p class="avail-offers__title">{{ coupon.name }}</p>
            <p class="avail-offers__desc">
              @if (coupon.discountType === 'percentage') {
                {{ coupon.discountValue }}% off
                @if (coupon.maxDiscount) {
                  (up to {{ pricing.formatInr(coupon.maxDiscount) }})
                }
              } @else if (coupon.discountType === 'fixed_amount') {
                Flat {{ pricing.formatInr(coupon.discountValue) }} off
              } @else {
                Free shipping
              }
              @if (coupon.minCartAmount > 0) {
                · Min order {{ pricing.formatInr(coupon.minCartAmount) }}
              }
            </p>
          </div>
        }
      </section>
    }
  `,
  styles: [
    `
      .avail-offers {
        margin-top: 0.9rem;
        padding-top: 0.85rem;
        border-top: 1px dashed #cbd5e1;
      }
      .avail-offers__heading {
        margin: 0 0 0.55rem;
        font-size: 0.82rem;
        font-weight: 700;
        color: #1e293b;
        text-transform: uppercase;
        letter-spacing: 0.04em;
      }
      .avail-offers__card {
        background: #f8fafc;
        border: 1px solid #e2e8f0;
        border-radius: 8px;
        padding: 0.55rem 0.7rem;
        margin-bottom: 0.5rem;
      }
      .avail-offers__card--coupon {
        border-style: dashed;
        border-color: #94a3b8;
      }
      .avail-offers__badge {
        display: inline-block;
        font-size: 0.68rem;
        font-weight: 700;
        padding: 0.12rem 0.45rem;
        border-radius: 999px;
        background: #eff6ff;
        color: #1d4ed8;
        margin-bottom: 0.25rem;
      }
      .avail-offers__coupon-head {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 0.5rem;
      }
      .avail-offers__code {
        font-size: 0.82rem;
        color: #0f172a;
        letter-spacing: 0.04em;
      }
      .avail-offers__apply {
        border: 1px solid #0f172a;
        background: #fff;
        color: #0f172a;
        border-radius: 6px;
        font-size: 0.74rem;
        font-weight: 600;
        padding: 0.18rem 0.55rem;
        cursor: pointer;
      }
      .avail-offers__apply:hover:not(:disabled) {
        background: #0f172a;
        color: #fff;
      }
      .avail-offers__title {
        margin: 0.2rem 0 0;
        font-size: 0.8rem;
        font-weight: 600;
        color: #1e293b;
      }
      .avail-offers__desc {
        margin: 0.15rem 0 0;
        font-size: 0.74rem;
        color: #64748b;
      }
    `,
  ],
})
export class AvailableOffersComponent {
  protected readonly pricing = inject(PricingService);

  public readonly campaigns = input<readonly PublicPromotionOfferDto[]>([]);
  public readonly coupons = input<readonly CustomerCouponDto[]>([]);
  public readonly allowQuickApply = input<boolean>(true);
  public readonly applying = input<boolean>(false);

  public readonly couponSelected = output<string>();
}
