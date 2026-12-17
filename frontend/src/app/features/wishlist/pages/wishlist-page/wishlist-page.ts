import { ChangeDetectionStrategy, Component, inject, type OnInit, signal } from '@angular/core';
import type { PaginationMeta } from '../../../../core/models/catalog.model';
import { SeoService } from '../../../../core/services/seo.service';
import { AccountShell } from '../../../account/components/account-shell/account-shell';
import { CatalogPagination } from '../../../catalog/components/catalog-pagination/catalog-pagination';
import { WishlistEmptyState } from '../../components/wishlist-empty-state/wishlist-empty-state';
import { WishlistProductCard } from '../../components/wishlist-product-card/wishlist-product-card';
import type { WishlistItemEntry } from '../../models/wishlist.models';
import { WishlistService } from '../../services/wishlist.service';

@Component({
  selector: 'app-wishlist-page',
  standalone: true,
  imports: [AccountShell, WishlistEmptyState, WishlistProductCard, CatalogPagination],
  templateUrl: './wishlist-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WishlistPage implements OnInit {
  protected readonly wishlistService = inject(WishlistService);
  private readonly seoService = inject(SeoService);

  protected readonly pagination = signal<PaginationMeta | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly confirmClearOpen = signal<boolean>(false);

  public ngOnInit(): void {
    this.seoService.updateMetadata({
      title: 'My Wishlist | Aurelia Commerce',
      description: 'View and manage your saved wishlist items.',
      canonicalPath: '/account/wishlist',
      robots: 'noindex, nofollow',
    });

    this.loadPage(1);
  }

  protected loadPage(page: number): void {
    this.error.set(null);
    this.wishlistService.loadWishlist(page, 12).subscribe({
      next: (data) => {
        this.pagination.set(data.pagination);
      },
      error: () => {
        this.error.set('Unable to load your wishlist right now.');
      },
    });
  }

  protected onRemove(entry: WishlistItemEntry): void {
    this.wishlistService.removeProduct(entry.productId, entry.product?.name).subscribe();
  }

  protected onConfirmClear(): void {
    this.wishlistService.clearWishlist().subscribe({
      next: () => {
        this.confirmClearOpen.set(false);
        this.pagination.set(null);
      },
      error: () => {
        this.confirmClearOpen.set(false);
      },
    });
  }
}
