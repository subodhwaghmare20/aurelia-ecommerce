import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { AppliedCouponComponent } from '../../../promotions/components/applied-coupon/applied-coupon';
import { CouponInputComponent } from '../../../promotions/components/coupon-input/coupon-input';
import { DiscountBreakdownComponent } from '../../../promotions/components/discount-breakdown/discount-breakdown';
import type { CheckoutPricingSnapshotDto } from '../../models/checkout.models';
import { CheckoutService } from '../../services/checkout.service';

const INR_FORMATTER = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

@Component({
  selector: 'app-checkout-summary',
  standalone: true,
  imports: [CouponInputComponent, AppliedCouponComponent, DiscountBreakdownComponent],
  templateUrl: './checkout-summary.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CheckoutSummary {
  protected readonly checkoutService = inject(CheckoutService);

  public readonly summary = input.required<CheckoutPricingSnapshotDto>();
  public readonly checkoutReference = input<string>('');
  public readonly sessionId = input<string>('');

  protected readonly inputResetCounter = signal<number>(0);

  protected onApplyCoupon(code: string): void {
    const sid = this.sessionId();
    if (!sid) return;
    this.checkoutService.applyCoupon(sid, code).subscribe((session) => {
      if (session) {
        this.inputResetCounter.update((v) => v + 1);
      }
    });
  }

  protected onRemoveCoupon(code: string): void {
    const sid = this.sessionId();
    if (!sid) return;
    this.checkoutService.removeCoupon(sid, code).subscribe();
  }

  protected formatCurrency(amount: number): string {
    return INR_FORMATTER.format(amount);
  }
}
