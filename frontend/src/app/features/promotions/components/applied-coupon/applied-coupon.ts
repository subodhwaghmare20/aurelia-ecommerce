import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import type { AppliedCouponSnapshotDto } from '../../models/promotion.models';
import { PricingService } from '../../services/pricing.service';

@Component({
  selector: 'app-applied-coupon',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (coupons().length > 0) {
      <div class="applied-coupons" aria-label="Applied coupons">
        @for (coupon of coupons(); track coupon.couponId) {
          <div class="applied-coupon-pill">
            <div class="applied-coupon-pill__info">
              <strong class="applied-coupon-pill__code">{{ coupon.code }}</strong>
              <span class="applied-coupon-pill__desc">
                @if (coupon.discountAmount > 0 && coupon.shippingDiscount > 0) {
                  Saved {{ pricing.formatInr(coupon.discountAmount) }} + Free Shipping
                } @else if (coupon.shippingDiscount > 0) {
                  Shipping waived (-{{ pricing.formatInr(coupon.shippingDiscount) }})
                } @else {
                  Saved {{ pricing.formatInr(coupon.discountAmount) }}
                }
              </span>
            </div>

            <button
              type="button"
              class="applied-coupon-pill__remove"
              [disabled]="removing()"
              [attr.aria-label]="'Remove coupon ' + coupon.code"
              (click)="removeClicked.emit(coupon.code)"
            >
              Remove
            </button>
          </div>
        }
      </div>
    }
  `,
  styles: [
    `
      .applied-coupons {
        display: flex;
        flex-direction: column;
        gap: 0.45rem;
        margin: 0.65rem 0;
      }
      .applied-coupon-pill {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 0.6rem;
        padding: 0.5rem 0.7rem;
        background: #ecfdf5;
        border: 1px solid #a7f3d0;
        border-radius: 8px;
      }
      .applied-coupon-pill__info {
        display: flex;
        flex-direction: column;
        gap: 0.1rem;
      }
      .applied-coupon-pill__code {
        font-size: 0.82rem;
        color: #065f46;
        letter-spacing: 0.03em;
      }
      .applied-coupon-pill__desc {
        font-size: 0.75rem;
        color: #047857;
      }
      .applied-coupon-pill__remove {
        border: none;
        background: transparent;
        color: #b91c1c;
        font-size: 0.78rem;
        font-weight: 600;
        cursor: pointer;
        padding: 0.2rem 0.4rem;
        border-radius: 4px;
      }
      .applied-coupon-pill__remove:hover:not(:disabled) {
        background: #fee2e2;
      }
      .applied-coupon-pill__remove:disabled {
        opacity: 0.55;
        cursor: not-allowed;
      }
    `,
  ],
})
export class AppliedCouponComponent {
  protected readonly pricing = inject(PricingService);

  public readonly coupons = input<readonly AppliedCouponSnapshotDto[]>([]);
  public readonly removing = input<boolean>(false);
  public readonly removeClicked = output<string>();
}
