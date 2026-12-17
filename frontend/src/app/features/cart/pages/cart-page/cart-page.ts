import { ChangeDetectionStrategy, Component, inject, type OnInit, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../../core/services/auth.service';
import { PlatformService } from '../../../../core/services/platform.service';
import { SeoService } from '../../../../core/services/seo.service';
import { StorefrontPreviewService } from '../../../../core/services/storefront-preview.service';
import { CartEmptyState } from '../../components/cart-empty-state/cart-empty-state';
import { CartItem } from '../../components/cart-item/cart-item';
import { CartStockWarning } from '../../components/cart-stock-warning/cart-stock-warning';
import { CartSummary } from '../../components/cart-summary/cart-summary';
import type { CartItemDto } from '../../models/cart.models';
import { CartService } from '../../services/cart.service';

@Component({
  selector: 'app-cart-page',
  standalone: true,
  imports: [RouterLink, CartEmptyState, CartStockWarning, CartItem, CartSummary],
  templateUrl: './cart-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CartPage implements OnInit {
  protected readonly cartService = inject(CartService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly seoService = inject(SeoService);
  private readonly platformService = inject(PlatformService);
  private readonly toastService = inject(StorefrontPreviewService);

  protected readonly confirmClearOpen = signal<boolean>(false);
  protected readonly isValidating = signal<boolean>(false);

  public ngOnInit(): void {
    this.seoService.updateMetadata({
      title: 'Shopping Cart | Aurelia Commerce',
      description: 'Review your shopping cart, quantities, taxes, shipping, and stock status.',
      canonicalPath: '/cart',
      robots: 'noindex, nofollow',
    });

    if (this.platformService.isBrowser) {
      this.cartService.loadCart().subscribe({ error: () => undefined });
    }
  }

  protected onQuantityChanged(item: CartItemDto, nextQty: number): void {
    this.cartService.updateQuantity(item.itemId, nextQty, item.name).subscribe();
  }

  protected onRemoveItem(item: CartItemDto): void {
    this.cartService.removeItem(item.itemId, item.name).subscribe();
  }

  protected onSaveForLater(item: CartItemDto): void {
    this.cartService.saveForLater(item).subscribe();
  }

  protected onConfirmClear(): void {
    this.cartService.clearCart().subscribe(() => {
      this.confirmClearOpen.set(false);
    });
  }

  protected onValidateForCheckout(): void {
    this.isValidating.set(true);
    this.cartService.validateCart().subscribe({
      next: (validation) => {
        this.isValidating.set(false);
        if (!validation.valid) {
          this.toastService.showToast(
            validation.blockingIssues[0] ?? 'Please resolve cart notices before checkout.',
          );
          return;
        }

        if (!this.authService.isAuthenticated()) {
          this.toastService.showToast('Sign in or create an account to continue to checkout.');
          void this.router.navigate(['/login'], { queryParams: { returnUrl: '/checkout' } });
          return;
        }

        void this.router.navigate(['/checkout']);
      },
      error: () => {
        this.isValidating.set(false);
        this.toastService.showToast('Unable to validate cart right now.');
      },
    });
  }

  protected onRetryLoad(): void {
    this.cartService.loadCart().subscribe({ error: () => undefined });
  }
}
