import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { ApiProduct } from '../../../../core/models/catalog.model';
import { PriceDisplay } from '../../../../shared/components/price-display/price-display';
import { CartService } from '../../../cart/services/cart.service';
import { WishlistService } from '../../../wishlist/services/wishlist.service';

@Component({
  selector: 'app-comparison-product-card',
  standalone: true,
  imports: [RouterLink, PriceDisplay],
  templateUrl: './comparison-product-card.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComparisonProductCard {
  protected readonly wishlistService = inject(WishlistService);
  private readonly cartService = inject(CartService);

  public readonly product = input.required<ApiProduct>();
  public readonly removeClicked = output<ApiProduct>();

  protected readonly isWishlisted = computed(() =>
    this.wishlistService.isWishlisted(this.product().id),
  );
  protected readonly isAddingToCart = computed(() =>
    this.cartService.isAddPending(this.product().id),
  );

  protected onWishlistToggle(): void {
    const p = this.product();
    this.wishlistService.toggleWishlist(p.id, p.name);
  }

  protected onAddToCart(): void {
    const p = this.product();
    if (p.availability === 'out_of_stock' || this.isAddingToCart()) {
      return;
    }
    this.cartService
      .addItem(p.id, 1, null, {
        productName: p.name,
        productSlug: p.slug,
      })
      .subscribe();
  }
}
