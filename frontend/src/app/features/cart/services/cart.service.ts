import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { effect, inject, Injectable, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import {
  catchError,
  concatMap,
  finalize,
  map,
  of,
  Subject,
  switchMap,
  tap,
  throwError,
  type Observable,
} from 'rxjs';
import { API_CONFIG } from '../../../core/config/api.config';
import type { ApiErrorResponse, ApiSuccessResponse } from '../../../core/models/api-response.model';
import { AuthService } from '../../../core/services/auth.service';
import { PlatformService } from '../../../core/services/platform.service';
import { StorefrontPreviewService } from '../../../core/services/storefront-preview.service';
import { WishlistService } from '../../wishlist/services/wishlist.service';
import type {
  AddCartItemRequest,
  CartItemDto,
  CartResponseData,
  CartValidationResponseData,
} from '../models/cart.models';
import { CartStateService } from './cart-state.service';

interface QueuedMutation {
  readonly run: () => Observable<CartResponseData | null>;
}

@Injectable({ providedIn: 'root' })
export class CartService {
  private readonly http = inject(HttpClient);
  private readonly apiConfig = inject(API_CONFIG);
  private readonly authService = inject(AuthService);
  private readonly platformService = inject(PlatformService);
  private readonly toastService = inject(StorefrontPreviewService);
  private readonly wishlistService = inject(WishlistService);
  private readonly router = inject(Router);
  private readonly state = inject(CartStateService);

  private readonly endpoint = `${this.apiConfig.baseUrl}/cart`;
  private readonly itemQueues = new Map<string, Subject<QueuedMutation>>();

  private lastObservedUserId: string | null = null;
  private isMerging = false;

  // Exposed reactive signals backed exclusively by backend responses
  public readonly cart = this.state.cart;
  public readonly couponPending = signal<boolean>(false);
  public readonly couponError = signal<string | null>(null);
  public readonly couponSuccess = signal<string | null>(null);
  public readonly items = this.state.items;
  public readonly warnings = this.state.warnings;
  public readonly summary = this.state.summary;
  public readonly itemCount = this.state.itemCount;
  public readonly distinctItemCount = this.state.distinctItemCount;
  public readonly isEmpty = this.state.isEmpty;
  public readonly isLoading = this.state.isLoading;
  public readonly isInitialized = this.state.isInitialized;
  public readonly errorMessage = this.state.errorMessage;

  constructor() {
    effect(() => {
      const currentUser = this.authService.user();
      const nextId = currentUser?.id ?? null;
      const prevId = this.lastObservedUserId;
      this.lastObservedUserId = nextId;

      if (!this.platformService.isBrowser || !this.state.isInitialized()) {
        return;
      }

      if (prevId === null && nextId !== null && !this.isMerging) {
        untracked(() => {
          this.mergeGuestCart()
            .pipe(catchError(() => of(null)))
            .subscribe();
        });
      } else if (prevId !== null && nextId === null) {
        untracked(() => {
          this.state.reset();
          this.loadCart()
            .pipe(catchError(() => of(null)))
            .subscribe();
        });
      }
    });
  }

  public isItemPending(itemId: string): boolean {
    return this.state.isItemPending(itemId);
  }

  public isAddPending(productId: string, variantId?: string | null): boolean {
    return this.state.isAddPending(this.buildAddKey(productId, variantId));
  }

  public loadCart(): Observable<CartResponseData> {
    this.state.setLoading(true);
    this.state.setError(null);

    return this.http
      .get<ApiSuccessResponse<CartResponseData>>(this.endpoint, {
        withCredentials: true,
      })
      .pipe(
        map((res) => res.data),
        tap((data) => this.state.setCart(data)),
        catchError((err: unknown) => {
          const message = this.extractErrorMessage(err, 'Unable to load shopping cart right now.');
          this.state.setError(message);
          return throwError(() => err);
        }),
        finalize(() => this.state.setLoading(false)),
      );
  }

  public addItem(
    productId: string,
    quantity = 1,
    variantId: string | null = null,
    context?: { readonly productName?: string; readonly productSlug?: string },
  ): Observable<CartResponseData | null> {
    const key = this.buildAddKey(productId, variantId);
    if (this.state.isAddPending(key)) {
      return of(null);
    }

    this.state.markAddPending(key, true);
    const payload: AddCartItemRequest = {
      productId,
      variantId: variantId ?? null,
      quantity,
    };

    return this.http
      .post<ApiSuccessResponse<CartResponseData>>(`${this.endpoint}/items`, payload, {
        withCredentials: true,
      })
      .pipe(
        map((res) => res.data),
        tap((data) => {
          this.state.setCart(data);
          const label = context?.productName ? `"${context.productName}"` : 'Product';
          this.toastService.showToast(`Added ${label} to shopping cart.`);
        }),
        catchError((err: unknown) => {
          if (this.isVariantRequiredError(err) && context?.productSlug) {
            this.toastService.showToast(
              'Please select a variant on the product page before adding to cart.',
            );
            void this.router.navigate(['/products', context.productSlug]);
            return of(null);
          }
          const message = this.extractErrorMessage(err, 'Unable to add item to cart.');
          this.toastService.showToast(message);
          return of(null);
        }),
        finalize(() => this.state.markAddPending(key, false)),
      );
  }

  public updateQuantity(
    itemId: string,
    quantity: number,
    productName?: string,
  ): Observable<CartResponseData | null> {
    const queue = this.getOrCreateItemQueue(itemId);
    const completion$ = new Subject<CartResponseData | null>();

    queue.next({
      run: () => {
        this.state.markItemPending(itemId, true);
        return this.http
          .patch<ApiSuccessResponse<CartResponseData>>(
            `${this.endpoint}/items/${encodeURIComponent(itemId)}`,
            { quantity },
            { withCredentials: true },
          )
          .pipe(
            map((res) => res.data),
            tap((data) => {
              this.state.setCart(data);
              if (productName) {
                this.toastService.showToast(`Updated "${productName}" quantity to ${quantity}.`);
              }
              completion$.next(data);
              completion$.complete();
            }),
            catchError((err: unknown) => {
              const msg = this.extractErrorMessage(err, 'Unable to update quantity.');
              this.toastService.showToast(msg);
              // Resync cart from backend so UI reflects exact server stock/bounds
              this.loadCart()
                .pipe(catchError(() => of(null)))
                .subscribe();
              completion$.next(null);
              completion$.complete();
              return of(null);
            }),
            finalize(() => this.state.markItemPending(itemId, false)),
          );
      },
    });

    return completion$.asObservable();
  }

  public removeItem(itemId: string, productName?: string): Observable<CartResponseData | null> {
    if (this.state.isItemPending(itemId)) {
      return of(null);
    }

    this.state.markItemPending(itemId, true);
    return this.http
      .delete<ApiSuccessResponse<CartResponseData>>(
        `${this.endpoint}/items/${encodeURIComponent(itemId)}`,
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data),
        tap((data) => {
          this.state.setCart(data);
          this.toastService.showToast(
            productName ? `Removed "${productName}" from cart.` : 'Removed item from cart.',
          );
        }),
        catchError((err: unknown) => {
          const msg = this.extractErrorMessage(err, 'Unable to remove item from cart.');
          this.toastService.showToast(msg);
          return of(null);
        }),
        finalize(() => this.state.markItemPending(itemId, false)),
      );
  }

  public clearCart(): Observable<CartResponseData | null> {
    this.state.setLoading(true);
    return this.http
      .delete<ApiSuccessResponse<CartResponseData>>(this.endpoint, {
        withCredentials: true,
      })
      .pipe(
        map((res) => res.data),
        tap((data) => {
          this.state.setCart(data);
          this.toastService.showToast('Shopping cart cleared.');
        }),
        catchError((err: unknown) => {
          const msg = this.extractErrorMessage(err, 'Unable to clear shopping cart.');
          this.toastService.showToast(msg);
          return of(null);
        }),
        finalize(() => this.state.setLoading(false)),
      );
  }

  public mergeGuestCart(): Observable<CartResponseData | null> {
    if (this.isMerging) {
      return of(null);
    }
    this.isMerging = true;
    this.state.setLoading(true);

    return this.http
      .post<ApiSuccessResponse<CartResponseData>>(
        `${this.endpoint}/merge`,
        {},
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data),
        tap((data) => {
          this.state.setCart(data);
          if (data.warnings.some((w) => w.type === 'merge_note')) {
            this.toastService.showToast('Cart synchronized with updates noted below.');
          }
        }),
        catchError(() => of(null)),
        finalize(() => {
          this.isMerging = false;
          this.state.setLoading(false);
        }),
      );
  }

  public validateCart(): Observable<CartValidationResponseData> {
    return this.http
      .post<ApiSuccessResponse<CartValidationResponseData>>(
        `${this.endpoint}/validate`,
        {},
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data),
        tap((validation) => this.state.setCart(validation.cart)),
      );
  }

  public applyCoupon(code: string): Observable<CartResponseData | null> {
    if (this.couponPending()) {
      return of(null);
    }
    this.couponPending.set(true);
    this.couponError.set(null);
    this.couponSuccess.set(null);

    return this.http
      .post<ApiSuccessResponse<CartResponseData>>(
        `${this.endpoint}/apply-coupon`,
        { code },
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data),
        tap((data) => {
          this.state.setCart(data);
          this.couponSuccess.set(`Coupon "${code.trim().toUpperCase()}" applied.`);
          this.toastService.showToast(`Coupon "${code.trim().toUpperCase()}" applied.`);
        }),
        catchError((err: unknown) => {
          const msg = this.extractErrorMessage(err, 'Coupon could not be applied.');
          this.couponError.set(msg);
          this.toastService.showToast(msg);
          return of(null);
        }),
        finalize(() => this.couponPending.set(false)),
      );
  }

  public removeCoupon(code?: string): Observable<CartResponseData | null> {
    if (this.couponPending()) {
      return of(null);
    }
    this.couponPending.set(true);
    this.couponError.set(null);
    this.couponSuccess.set(null);

    const url = code
      ? `${this.endpoint}/remove-coupon?code=${encodeURIComponent(code)}`
      : `${this.endpoint}/remove-coupon`;

    return this.http
      .delete<ApiSuccessResponse<CartResponseData>>(url, { withCredentials: true })
      .pipe(
        map((res) => res.data),
        tap((data) => {
          this.state.setCart(data);
          this.toastService.showToast('Coupon removed from cart.');
        }),
        catchError((err: unknown) => {
          const msg = this.extractErrorMessage(err, 'Unable to remove coupon.');
          this.couponError.set(msg);
          return of(null);
        }),
        finalize(() => this.couponPending.set(false)),
      );
  }

  public saveForLater(item: CartItemDto): Observable<CartResponseData | null> {
    if (!this.authService.isAuthenticated()) {
      this.wishlistService.toggleWishlist(item.productId, item.name);
      return of(null);
    }

    if (this.state.isItemPending(item.itemId)) {
      return of(null);
    }

    this.state.markItemPending(item.itemId, true);
    return this.wishlistService.addProduct(item.productId, item.name).pipe(
      switchMap((wishResult) => {
        if (!wishResult) {
          return of(null);
        }
        return this.http
          .delete<ApiSuccessResponse<CartResponseData>>(
            `${this.endpoint}/items/${encodeURIComponent(item.itemId)}`,
            { withCredentials: true },
          )
          .pipe(
            map((res) => res.data),
            tap((data) => {
              this.state.setCart(data);
              this.toastService.showToast(`Moved "${item.name}" to your wishlist.`);
            }),
          );
      }),
      catchError((err: unknown) => {
        const msg = this.extractErrorMessage(err, 'Unable to save item for later.');
        this.toastService.showToast(msg);
        return of(null);
      }),
      finalize(() => this.state.markItemPending(item.itemId, false)),
    );
  }

  private getOrCreateItemQueue(itemId: string): Subject<QueuedMutation> {
    const existing = this.itemQueues.get(itemId);
    if (existing) {
      return existing;
    }

    const subject = new Subject<QueuedMutation>();
    subject.pipe(concatMap((mutation) => mutation.run())).subscribe();
    this.itemQueues.set(itemId, subject);
    return subject;
  }

  private buildAddKey(productId: string, variantId?: string | null): string {
    return `${productId}:${variantId ? variantId.trim().toUpperCase() : 'DEFAULT'}`;
  }

  private isVariantRequiredError(err: unknown): boolean {
    if (!(err instanceof HttpErrorResponse) || err.status !== 400) {
      return false;
    }
    const body = err.error as Partial<ApiErrorResponse> | undefined;
    return Boolean(body?.errors?.some((e) => e.message === 'VARIANT_REQUIRED'));
  }

  private extractErrorMessage(err: unknown, fallback: string): string {
    if (err instanceof HttpErrorResponse) {
      const body = err.error as Partial<ApiErrorResponse> | undefined;
      if (body?.message) {
        return body.message;
      }
    }
    return fallback;
  }
}
