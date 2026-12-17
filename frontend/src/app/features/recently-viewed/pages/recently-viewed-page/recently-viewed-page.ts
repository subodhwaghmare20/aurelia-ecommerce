import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  type OnInit,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { SeoService } from '../../../../core/services/seo.service';
import { StorefrontPreviewService } from '../../../../core/services/storefront-preview.service';
import { OfferBadge } from '../../../../shared/components/offer-badge/offer-badge';
import { PriceDisplay } from '../../../../shared/components/price-display/price-display';
import { AccountShell } from '../../../account/components/account-shell/account-shell';
import { CartService } from '../../../cart/services/cart.service';
import type { ApiProduct } from '../../../../core/models/catalog.model';
import { RecentlyViewedService } from '../../services/recently-viewed.service';

@Component({
  selector: 'app-recently-viewed-page',
  standalone: true,
  imports: [RouterLink, DatePipe, AccountShell, PriceDisplay, OfferBadge],
  templateUrl: './recently-viewed-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecentlyViewedPage implements OnInit {
  protected readonly recentlyViewedService = inject(RecentlyViewedService);
  private readonly seoService = inject(SeoService);
  private readonly toastService = inject(StorefrontPreviewService);
  private readonly cartService = inject(CartService);

  protected readonly confirmClearOpen = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly entries = computed(() => this.recentlyViewedService.getAllEntries());

  public ngOnInit(): void {
    this.seoService.updateMetadata({
      title: 'Recently Viewed Products | Aurelia Commerce',
      description: 'Review and manage your recently viewed product history.',
      canonicalPath: '/account/recently-viewed',
      robots: 'noindex, nofollow',
    });

    this.recentlyViewedService.loadAuthenticatedHistory(30).subscribe({
      error: () => {
        this.error.set('Unable to load your recently viewed history.');
      },
    });
  }

  protected addToCart(product: ApiProduct): void {
    if (product.availability === 'out_of_stock' || this.cartService.isAddPending(product.id)) {
      return;
    }
    this.cartService
      .addItem(product.id, 1, null, {
        productName: product.name,
        productSlug: product.slug,
      })
      .subscribe();
  }

  protected isAddToCartPending(productId: string): boolean {
    return this.cartService.isAddPending(productId);
  }

  protected removeItem(productId: string): void {
    this.recentlyViewedService.removeItem(productId).subscribe({
      next: () => this.toastService.showToast('Removed product from viewing history.'),
      error: () => this.toastService.showToast('Unable to remove item from history.'),
    });
  }

  protected confirmClearAll(): void {
    this.recentlyViewedService.clearHistory().subscribe({
      next: () => {
        this.confirmClearOpen.set(false);
        this.toastService.showToast('Recently viewed history cleared.');
      },
      error: () => {
        this.confirmClearOpen.set(false);
        this.toastService.showToast('Failed to clear viewing history.');
      },
    });
  }
}
