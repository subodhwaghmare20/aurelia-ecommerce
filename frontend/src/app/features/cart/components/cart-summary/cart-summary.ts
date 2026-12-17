import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  type OnInit,
  output,
  signal,
} from '@angular/core';
import { AuthService } from '../../../../core/services/auth.service';
import { PlatformService } from '../../../../core/services/platform.service';
import { AppliedCouponComponent } from '../../../promotions/components/applied-coupon/applied-coupon';
import { AvailableOffersComponent } from '../../../promotions/components/available-offers/available-offers';
import { CouponInputComponent } from '../../../promotions/components/coupon-input/coupon-input';
import { DiscountBreakdownComponent } from '../../../promotions/components/discount-breakdown/discount-breakdown';
import { CouponService } from '../../../promotions/services/coupon.service';
import { PromotionService } from '../../../promotions/services/promotion.service';
import type { CartSummaryDto } from '../../models/cart.models';
import { CartService } from '../../services/cart.service';

const INR_FORMATTER = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

@Component({
  selector: 'app-cart-summary',
  standalone: true,
  imports: [
    CouponInputComponent,
    AppliedCouponComponent,
    DiscountBreakdownComponent,
    AvailableOffersComponent,
  ],
  templateUrl: './cart-summary.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CartSummary implements OnInit {
  protected readonly cartService = inject(CartService);
  protected readonly promotionService = inject(PromotionService);
  protected readonly couponService = inject(CouponService);
  private readonly authService = inject(AuthService);
  private readonly platformService = inject(PlatformService);

  public readonly summary = input.required<CartSummaryDto>();
  public readonly isValidating = input<boolean>(false);
  public readonly validateClicked = output<void>();

  protected readonly inputResetCounter = signal<number>(0);

  protected readonly hasBlockedItems = computed(() => this.summary().unavailableItemCount > 0);
  protected readonly canPrepareCheckout = computed(
    () => this.summary().itemCount > 0 && !this.hasBlockedItems() && !this.isValidating(),
  );

  public ngOnInit(): void {
    if (this.platformService.isBrowser) {
      this.promotionService.loadActivePromotions(false).subscribe({ error: () => undefined });
      if (this.authService.isAuthenticated()) {
        this.couponService.loadMyCoupons().subscribe({ error: () => undefined });
      }
    }
  }

  protected onApplyCoupon(code: string): void {
    this.cartService.applyCoupon(code).subscribe((res) => {
      if (res) {
        this.inputResetCounter.update((v) => v + 1);
      }
    });
  }

  protected onRemoveCoupon(code: string): void {
    this.cartService.removeCoupon(code).subscribe();
  }

  protected formatCurrency(amount: number): string {
    return INR_FORMATTER.format(amount);
  }
}
