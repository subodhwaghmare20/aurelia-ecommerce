import { Injectable } from '@angular/core';
import type { CartSummaryDto } from '../../cart/models/cart.models';

@Injectable({ providedIn: 'root' })
export class PricingService {
  public formatInr(amountRupees: number): string {
    return `₹${amountRupees.toLocaleString('en-IN', {
      minimumFractionDigits: amountRupees % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    })}`;
  }

  public formatPaise(paise: number): string {
    return this.formatInr(Number((paise / 100).toFixed(2)));
  }

  public totalSavingsRupees(
    summary: Pick<
      CartSummaryDto,
      'productDiscount' | 'couponDiscount' | 'automaticDiscount' | 'shippingDiscount'
    >,
  ): number {
    return (
      (summary.productDiscount ?? 0) +
      (summary.automaticDiscount ?? 0) +
      (summary.couponDiscount ?? 0) +
      (summary.shippingDiscount ?? 0)
    );
  }
}
