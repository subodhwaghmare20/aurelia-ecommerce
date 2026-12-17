import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { API_CONFIG } from '../../core/config/api.config';
import { AuthService } from '../../core/services/auth.service';
import { StorefrontPreviewService } from '../../core/services/storefront-preview.service';
import { CartService } from '../../features/cart/services/cart.service';
import { ComparisonService } from '../../features/compare/services/comparison.service';
import { WishlistService } from '../../features/wishlist/services/wishlist.service';
import { SearchBar } from '../../features/search/components/search-bar/search-bar';
import { NotificationBellComponent } from '../../features/notifications/components/notification-bell/notification-bell';
import { MainNav } from '../main-nav/main-nav';
import { MobileMenu } from '../mobile-menu/mobile-menu';

@Component({
  selector: 'app-header',
  standalone: true,
  imports: [RouterLink, SearchBar, MainNav, MobileMenu, NotificationBellComponent],
  templateUrl: './header.html',
  styleUrl: './header.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Header {
  protected readonly apiConfig = inject(API_CONFIG);
  protected readonly authService = inject(AuthService);
  protected readonly previewService = inject(StorefrontPreviewService);
  protected readonly wishlistService = inject(WishlistService);
  protected readonly comparisonService = inject(ComparisonService);
  protected readonly cartService = inject(CartService);
  protected readonly isMobileMenuOpen = signal(false);

  protected toggleMobileMenu(): void {
    this.isMobileMenuOpen.update((open) => !open);
  }

  protected closeMobileMenu(): void {
    this.isMobileMenuOpen.set(false);
  }

  protected onLogoutClick(): void {
    this.authService.logout(true).subscribe({
      next: () => {
        this.previewService.showToast('You have been signed out safely.');
      },
    });
  }

  protected onWishlistClick(): void {
    const count = this.previewService.wishlistCount();
    this.previewService.showToast(
      `Wishlist preview currently holds ${count} saved item${count === 1 ? '' : 's'}.`,
    );
  }

  protected onCartClick(): void {
    const count = this.previewService.cartCount();
    this.previewService.showToast(
      `Cart preview currently holds ${count} item${count === 1 ? '' : 's'}.`,
    );
  }
}
