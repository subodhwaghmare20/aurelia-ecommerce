import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { ApiProduct, ProductVariant } from '../../../../core/models/catalog.model';
import { AuthService } from '../../../../core/services/auth.service';
import { StorefrontPreviewService } from '../../../../core/services/storefront-preview.service';
import { OfferBadge } from '../../../../shared/components/offer-badge/offer-badge';
import { StarRating } from '../../../../shared/components/star-rating/star-rating';
import { CartService } from '../../../cart/services/cart.service';
import { ComparisonService } from '../../../compare/services/comparison.service';
import { WishlistService } from '../../../wishlist/services/wishlist.service';
import { DeliveryChecker } from '../delivery-checker/delivery-checker';
import { ProductOffers } from '../product-offers/product-offers';
import { ProductPrice } from '../product-price/product-price';
import { ProductVariants } from '../product-variants/product-variants';
import { QuantitySelector } from '../quantity-selector/quantity-selector';

@Component({
  selector: 'app-product-information',
  standalone: true,
  imports: [
    RouterLink,
    StarRating,
    OfferBadge,
    ProductPrice,
    ProductOffers,
    ProductVariants,
    QuantitySelector,
    DeliveryChecker,
  ],
  templateUrl: './product-information.html',
  styleUrl: './product-information.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductInformation {
  private readonly previewService = inject(StorefrontPreviewService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly wishlistService = inject(WishlistService);
  private readonly comparisonService = inject(ComparisonService);
  private readonly cartService = inject(CartService);

  public readonly product = input.required<ApiProduct>();
  public readonly selectedVariant = input<ProductVariant | null>(null);
  public readonly variantSelected = output<ProductVariant>();

  protected readonly quantity = signal(1);

  protected readonly activeSku = computed(
    () => this.selectedVariant()?.variantSku ?? this.product().sku,
  );

  protected readonly activeSellingPrice = computed(
    () => this.selectedVariant()?.priceOverride ?? this.product().pricing.sellingPrice,
  );

  protected readonly activeStock = computed(() => {
    const variant = this.selectedVariant();
    if (variant) {
      return variant.isActive ? variant.stockQuantity : 0;
    }
    return this.product().stockCount;
  });

  protected readonly availabilityState = computed(() => {
    const prod = this.product();
    const stock = this.activeStock();
    const threshold = prod.lowStockThreshold ?? 10;
    if (prod.availability === 'out_of_stock' || stock <= 0) {
      return { label: 'Out of Stock', tone: 'stock-low' as const, isOutOfStock: true };
    }
    if (prod.availability === 'limited_stock' || stock <= threshold) {
      return {
        label: 'Limited Stock',
        tone: 'stock-low' as const,
        isOutOfStock: false,
      };
    }
    return { label: 'In Stock', tone: 'stock-ok' as const, isOutOfStock: false };
  });

  protected readonly maxOrderQuantity = computed(() => {
    const stock = this.activeStock();
    if (stock <= 0) {
      return 1;
    }
    return Math.min(stock, 10);
  });

  protected readonly stockMessage = computed(() => {
    const state = this.availabilityState();
    const stock = this.activeStock();
    if (state.isOutOfStock) {
      return 'Currently unavailable for purchase.';
    }
    if (state.label === 'Limited Stock') {
      return `Only ${stock} left — order soon.`;
    }
    return 'Ready to dispatch from verified inventory.';
  });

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
    this.cartService.isAddPending(this.product().id, this.selectedVariant()?.variantSku ?? null),
  );

  protected onVariantSelect(variant: ProductVariant): void {
    this.quantity.set(1);
    this.variantSelected.emit(variant);
  }

  protected toggleWishlist(): void {
    const p = this.product();
    this.wishlistService.toggleWishlist(p.id, p.name);
  }

  protected toggleCompare(): void {
    const p = this.product();
    this.comparisonService.toggleProduct(p.id, p.name, p.category.name);
  }

  protected onAddToCart(): void {
    const p = this.product();
    if (this.availabilityState().isOutOfStock || this.isCartPending()) {
      return;
    }

    const activeVariants = (p.variants ?? []).filter((v) => v.isActive);
    const chosenVariant = this.selectedVariant();
    if (activeVariants.length > 0 && !chosenVariant) {
      this.previewService.showToast('Please select a valid product variant before adding to cart.');
      return;
    }

    this.cartService
      .addItem(p.id, this.quantity(), chosenVariant?.variantSku ?? null, {
        productName: p.name,
        productSlug: p.slug,
      })
      .subscribe();
  }

  protected onBuyNow(): void {
    const p = this.product();
    if (this.availabilityState().isOutOfStock || this.isCartPending()) {
      return;
    }

    const activeVariants = (p.variants ?? []).filter((v) => v.isActive);
    const chosenVariant = this.selectedVariant();
    if (activeVariants.length > 0 && !chosenVariant) {
      this.previewService.showToast('Please select a valid product variant first.');
      return;
    }

    this.cartService
      .addItem(p.id, this.quantity(), chosenVariant?.variantSku ?? null, {
        productName: p.name,
        productSlug: p.slug,
      })
      .subscribe((cart) => {
        if (!cart) {
          return;
        }
        if (this.authService.isAuthenticated()) {
          void this.router.navigate(['/checkout']);
        } else {
          void this.router.navigate(['/login'], { queryParams: { returnUrl: '/checkout' } });
        }
      });
  }
}
