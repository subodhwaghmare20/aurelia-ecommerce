import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, finalize, map, of, tap, type Observable } from 'rxjs';
import { API_CONFIG } from '../../../core/config/api.config';
import type { ApiErrorResponse, ApiSuccessResponse } from '../../../core/models/api-response.model';
import { AuthService } from '../../../core/services/auth.service';
import { PlatformService } from '../../../core/services/platform.service';
import { StorefrontPreviewService } from '../../../core/services/storefront-preview.service';
import type {
  WishlistItemEntry,
  WishlistMutationData,
  WishlistPageData,
} from '../models/wishlist.models';

const PENDING_WISHLIST_INTENT_KEY = 'aurelia_pending_wishlist_intent_v1';

interface PendingWishlistIntent {
  readonly productId: string;
  readonly productName: string;
}

@Injectable({ providedIn: 'root' })
export class WishlistService {
  private readonly http = inject(HttpClient);
  private readonly apiConfig = inject(API_CONFIG);
  private readonly authService = inject(AuthService);
  private readonly platformService = inject(PlatformService);
  private readonly toastService = inject(StorefrontPreviewService);
  private readonly router = inject(Router);

  private readonly endpoint = `${this.apiConfig.baseUrl}/users/me/wishlist`;

  private readonly itemsSignal = signal<readonly WishlistItemEntry[]>([]);
  private readonly idsSignal = signal<ReadonlySet<string>>(new Set());
  private readonly totalCountSignal = signal<number>(0);
  private readonly loadingSignal = signal<boolean>(false);
  private readonly pendingIdsSignal = signal<ReadonlySet<string>>(new Set());
  private lastLoadedUserId: string | null = null;

  public readonly items = this.itemsSignal.asReadonly();
  public readonly wishlistIds = this.idsSignal.asReadonly();
  public readonly wishlistCount = this.totalCountSignal.asReadonly();
  public readonly isLoading = this.loadingSignal.asReadonly();
  public readonly pendingProductIds = this.pendingIdsSignal.asReadonly();
  public readonly hasItems = computed(() => this.totalCountSignal() > 0);

  constructor() {
    effect(() => {
      const user = this.authService.user();
      if (!user) {
        this.resetState();
        return;
      }

      if (this.platformService.isBrowser && this.lastLoadedUserId !== user.id) {
        this.lastLoadedUserId = user.id;
        this.loadWishlist(1, 24)
          .pipe(catchError(() => of(null)))
          .subscribe(() => {
            this.consumePendingIntent();
          });
      }
    });
  }

  public isWishlisted(productId: string): boolean {
    return this.idsSignal().has(productId);
  }

  public isPending(productId: string): boolean {
    return this.pendingIdsSignal().has(productId);
  }

  public loadWishlist(page = 1, limit = 12): Observable<WishlistPageData> {
    this.loadingSignal.set(true);
    const params = new HttpParams().set('page', String(page)).set('limit', String(limit));

    return this.http
      .get<ApiSuccessResponse<WishlistPageData>>(this.endpoint, {
        params,
        withCredentials: true,
      })
      .pipe(
        map((res) => res.data),
        tap((data) => {
          this.itemsSignal.set(data.items);
          this.idsSignal.set(new Set(data.productIds));
          this.totalCountSignal.set(data.totalCount);
        }),
        finalize(() => this.loadingSignal.set(false)),
      );
  }

  public toggleWishlist(productId: string, productName: string): void {
    if (!this.authService.isAuthenticated()) {
      this.platformService.setSessionStorageItem(
        PENDING_WISHLIST_INTENT_KEY,
        JSON.stringify({ productId, productName } satisfies PendingWishlistIntent),
      );
      this.toastService.showToast('Please sign in to save products to your wishlist.');
      if (this.platformService.isBrowser) {
        void this.router.navigate(['/login'], {
          queryParams: { returnUrl: this.router.url },
        });
      }
      return;
    }

    if (this.isPending(productId)) {
      return;
    }

    if (this.isWishlisted(productId)) {
      this.removeProduct(productId, productName).subscribe();
    } else {
      this.addProduct(productId, productName).subscribe();
    }
  }

  public addProduct(
    productId: string,
    productName: string,
  ): Observable<WishlistMutationData | null> {
    if (this.isPending(productId)) {
      return of(null);
    }
    this.markPending(productId, true);

    return this.http
      .post<ApiSuccessResponse<WishlistMutationData>>(
        this.endpoint,
        { productId },
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data),
        tap((data) => {
          this.idsSignal.set(new Set(data.productIds));
          this.totalCountSignal.set(data.totalCount);
          if (data.item && !this.itemsSignal().some((i) => i.productId === productId)) {
            this.itemsSignal.update((prev) => [data.item!, ...prev]);
          }
          this.toastService.showToast(
            data.added
              ? `Saved "${productName}" to your wishlist.`
              : `"${productName}" is already in your wishlist.`,
          );
        }),
        catchError((err: unknown) => {
          const msg =
            err instanceof HttpErrorResponse
              ? (err.error as Partial<ApiErrorResponse>)?.message
              : undefined;
          this.toastService.showToast(msg || 'Unable to add item to wishlist.');
          return of(null);
        }),
        finalize(() => this.markPending(productId, false)),
      );
  }

  public removeProduct(
    productId: string,
    productName?: string,
  ): Observable<WishlistMutationData | null> {
    if (this.isPending(productId)) {
      return of(null);
    }
    this.markPending(productId, true);

    return this.http
      .delete<ApiSuccessResponse<WishlistMutationData>>(
        `${this.endpoint}/${encodeURIComponent(productId)}`,
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data),
        tap((data) => {
          this.idsSignal.set(new Set(data.productIds));
          this.totalCountSignal.set(data.totalCount);
          this.itemsSignal.update((prev) => prev.filter((item) => item.productId !== productId));
          this.toastService.showToast(
            productName
              ? `Removed "${productName}" from your wishlist.`
              : 'Removed item from wishlist.',
          );
        }),
        catchError(() => {
          this.toastService.showToast('Unable to remove item from wishlist.');
          return of(null);
        }),
        finalize(() => this.markPending(productId, false)),
      );
  }

  public clearWishlist(): Observable<WishlistMutationData> {
    this.loadingSignal.set(true);
    return this.http
      .delete<ApiSuccessResponse<WishlistMutationData>>(this.endpoint, {
        withCredentials: true,
      })
      .pipe(
        map((res) => res.data),
        tap(() => {
          this.itemsSignal.set([]);
          this.idsSignal.set(new Set());
          this.totalCountSignal.set(0);
          this.toastService.showToast('Wishlist cleared.');
        }),
        finalize(() => this.loadingSignal.set(false)),
      );
  }

  private consumePendingIntent(): void {
    const raw = this.platformService.getSessionStorageItem(PENDING_WISHLIST_INTENT_KEY);
    if (!raw) {
      return;
    }
    this.platformService.removeSessionStorageItem(PENDING_WISHLIST_INTENT_KEY);

    try {
      const parsed = JSON.parse(raw) as Partial<PendingWishlistIntent>;
      if (parsed.productId && parsed.productName) {
        this.addProduct(parsed.productId, parsed.productName).subscribe();
      }
    } catch {
      // Ignore malformed stored intent
    }
  }

  private markPending(productId: string, active: boolean): void {
    const next = new Set(this.pendingIdsSignal());
    if (active) {
      next.add(productId);
    } else {
      next.delete(productId);
    }
    this.pendingIdsSignal.set(next);
  }

  private resetState(): void {
    this.lastLoadedUserId = null;
    this.itemsSignal.set([]);
    this.idsSignal.set(new Set());
    this.totalCountSignal.set(0);
    this.pendingIdsSignal.set(new Set());
  }
}
