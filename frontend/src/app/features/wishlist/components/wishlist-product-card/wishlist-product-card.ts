import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { OfferBadge } from '../../../../shared/components/offer-badge/offer-badge';
import { PriceDisplay } from '../../../../shared/components/price-display/price-display';
import { CartService } from '../../../cart/services/cart.service';
import type { WishlistItemEntry } from '../../models/wishlist.models';

@Component({
  selector: 'app-wishlist-product-card',
  standalone: true,
  imports: [RouterLink, OfferBadge, PriceDisplay],
  templateUrl: './wishlist-product-card.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WishlistProductCard {
  private readonly cartService = inject(CartService);

  public readonly entry = input.required<WishlistItemEntry>();
  public readonly pending = input<boolean>(false);

  public readonly removeClicked = output<WishlistItemEntry>();

  protected readonly isMovingToCart = computed(() => {
    const prod = this.entry().product;
    return prod ? this.cartService.isAddPending(prod.id) : false;
  });

  protected onMoveToCart(): void {
    const product = this.entry().product;
    if (!product || this.isMovingToCart()) {
      return;
    }

    this.cartService
      .addItem(product.id, 1, null, {
        productName: product.name,
        productSlug: product.slug,
      })
      .subscribe((cart) => {
        if (cart) {
          this.removeClicked.emit(this.entry());
        }
      });
  }
}
