import { NgOptimizedImage } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PlatformService } from '../../../core/services/platform.service';
import { CartService } from '../../../features/cart/services/cart.service';
import { ComparisonService } from '../../../features/compare/services/comparison.service';
import { WishlistService } from '../../../features/wishlist/services/wishlist.service';
import type { ProductItem } from '../../models/product.model';
import { PromotionBadgeComponent } from '../../../features/promotions/components/promotion-badge/promotion-badge';
import { OfferBadge } from '../offer-badge/offer-badge';
import { PriceDisplay } from '../price-display/price-display';
import { StarRating } from '../star-rating/star-rating';

export type ProductCardVariant = 'default' | 'featured' | 'trending';

@Component({
  selector: 'app-product-card',
  standalone: true,
  imports: [
    NgOptimizedImage,
    RouterLink,
    OfferBadge,
    PromotionBadgeComponent,
    PriceDisplay,
    StarRating,
  ],
  templateUrl: './product-card.html',
  styleUrl: './product-card.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductCard {
  private readonly platformService = inject(PlatformService);
  private readonly wishlistService = inject(WishlistService);
  private readonly comparisonService = inject(ComparisonService);
  private readonly cartService = inject(CartService);

  public readonly product = input.required<ProductItem>();
  public readonly variant = input<ProductCardVariant>('default');
  public readonly actionLabel = input<string>('Add to Cart');

  protected readonly recentlyAdded = signal(false);
  protected readonly imageFailed = signal(false);

  protected onImageError(): void {
    this.imageFailed.set(true);
  }

  protected readonly isWishlisted = computed(() =>
    this.wishlistService.isWishlisted(this.product().id),
  );
  protected readonly isWishlistPending = computed(() =>
    this.wishlistService.isPending(this.product().id),
  );
  protected readonly isInCompare = computed(() =>
    this.comparisonService.isInComparison(this.product().id),
  );
  protected readonly isCartPending = computed(() =>
    this.cartService.isAddPending(this.product().id),
  );

  protected readonly stockVariant = computed(() =>
    this.product().availability === 'In Stock' ? 'stock-ok' : 'stock-low',
  );

  protected toggleWishlist(): void {
    const item = this.product();
    this.wishlistService.toggleWishlist(item.id, item.name);
  }

  protected toggleCompare(): void {
    const item = this.product();
    this.comparisonService.toggleProduct(item.id, item.name, item.category);
  }

  protected addToCart(): void {
    const item = this.product();
    if (item.availability === 'Out of Stock' || this.isCartPending()) {
      return;
    }

    this.cartService
      .addItem(item.id, 1, null, {
        productName: item.name,
        productSlug: item.slug,
      })
      .subscribe((result) => {
        if (!result) {
          return;
        }
        this.recentlyAdded.set(true);

        const win = this.platformService.getWindow();
        if (win) {
          win.setTimeout(() => {
            this.recentlyAdded.set(false);
          }, 1500);
        }
      });
  }
}
