import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { CartItemDto } from '../../../cart/models/cart.models';

const INR_FORMATTER = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

@Component({
  selector: 'app-checkout-product-list',
  standalone: true,
  templateUrl: './checkout-product-list.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CheckoutProductList {
  public readonly items = input.required<readonly CartItemDto[]>();

  protected formatCurrency(amount: number): string {
    return INR_FORMATTER.format(amount);
  }

  protected formatVariantAttributes(attrs: Readonly<Record<string, string>>): readonly string[] {
    return Object.entries(attrs).map(([k, v]) => `${k}: ${v}`);
  }
}
