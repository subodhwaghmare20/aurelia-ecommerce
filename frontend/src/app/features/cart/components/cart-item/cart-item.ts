import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { OfferBadge } from '../../../../shared/components/offer-badge/offer-badge';
import { PriceDisplay } from '../../../../shared/components/price-display/price-display';
import type { CartItemDto } from '../../models/cart.models';
import { CartQuantitySelector } from '../quantity-selector/quantity-selector';

const INR_FORMATTER = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

@Component({
  selector: 'app-cart-item',
  standalone: true,
  imports: [RouterLink, OfferBadge, PriceDisplay, CartQuantitySelector],
  templateUrl: './cart-item.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CartItem {
  public readonly item = input.required<CartItemDto>();
  public readonly pending = input<boolean>(false);

  public readonly quantityChanged = output<number>();
  public readonly removeClicked = output<CartItemDto>();
  public readonly saveForLaterClicked = output<CartItemDto>();

  protected readonly variantEntries = computed(() => Object.entries(this.item().variantAttributes));

  protected readonly formattedSubtotal = computed(() =>
    INR_FORMATTER.format(this.item().lineSubtotal),
  );

  protected readonly availabilityBadge = computed(() => {
    const status = this.item().itemStatus;
    if (status === 'available') {
      return { label: 'In Stock', variant: 'stock-ok' as const };
    }
    if (status === 'low_stock') {
      return { label: `Only ${this.item().availableStock} left`, variant: 'stock-low' as const };
    }
    if (status === 'out_of_stock') {
      return { label: 'Out of Stock', variant: 'stock-low' as const };
    }
    return { label: 'Unavailable', variant: 'stock-low' as const };
  });
}
