import { computed, inject, Injectable, signal } from '@angular/core';
import { PlatformService } from './platform.service';

@Injectable({ providedIn: 'root' })
export class StorefrontPreviewService {
  private readonly platformService = inject(PlatformService);
  private toastTimerId: ReturnType<typeof setTimeout> | null = null;

  private readonly wishlistIdsSignal = signal<ReadonlySet<string>>(new Set());
  private readonly cartCountsSignal = signal<Readonly<Record<string, number>>>({});
  private readonly toastMessageSignal = signal<string | null>(null);
  private readonly activeCategorySlugSignal = signal<string>('all');

  public readonly wishlistIds = this.wishlistIdsSignal.asReadonly();
  public readonly toastMessage = this.toastMessageSignal.asReadonly();
  public readonly activeCategorySlug = this.activeCategorySlugSignal.asReadonly();

  public readonly wishlistCount = computed(() => this.wishlistIdsSignal().size);
  public readonly cartCount = computed(() =>
    Object.values(this.cartCountsSignal()).reduce((total, qty) => total + qty, 0),
  );

  public isWishlisted(productId: string): boolean {
    return this.wishlistIdsSignal().has(productId);
  }

  public toggleWishlist(productId: string, productName: string): void {
    const next = new Set(this.wishlistIdsSignal());
    if (next.has(productId)) {
      next.delete(productId);
      this.showToast(`Removed "${productName}" from wishlist preview.`);
    } else {
      next.add(productId);
      this.showToast(`Saved "${productName}" to wishlist preview.`);
    }
    this.wishlistIdsSignal.set(next);
  }

  public addToCartPreview(productId: string, productName: string): void {
    const current = this.cartCountsSignal();
    const nextQty = (current[productId] ?? 0) + 1;
    this.cartCountsSignal.set({ ...current, [productId]: nextQty });
    this.showToast(`Added "${productName}" to cart preview (cart module coming next).`);
  }

  public setActiveCategory(slug: string): void {
    this.activeCategorySlugSignal.set(slug);
  }

  public showToast(message: string): void {
    this.toastMessageSignal.set(message);

    if (!this.platformService.isBrowser) {
      return;
    }

    if (this.toastTimerId !== null) {
      clearTimeout(this.toastTimerId);
    }

    this.toastTimerId = setTimeout(() => {
      this.toastMessageSignal.set(null);
      this.toastTimerId = null;
    }, 3200);
  }

  public dismissToast(): void {
    if (this.toastTimerId !== null) {
      clearTimeout(this.toastTimerId);
      this.toastTimerId = null;
    }
    this.toastMessageSignal.set(null);
  }
}
