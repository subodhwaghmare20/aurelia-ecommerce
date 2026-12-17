import { HttpClient, HttpParams } from '@angular/common/http';
import { effect, inject, Injectable, signal } from '@angular/core';
import { catchError, finalize, map, of, tap, type Observable } from 'rxjs';
import { API_CONFIG } from '../../../core/config/api.config';
import type { ApiSuccessResponse } from '../../../core/models/api-response.model';
import { mapApiProductToCardItem, type ApiProduct } from '../../../core/models/catalog.model';
import { AuthService } from '../../../core/services/auth.service';
import { PlatformService } from '../../../core/services/platform.service';
import type { ProductItem } from '../../../shared/models/product.model';
import type {
  GuestRecentlyViewedSnapshot,
  RecentlyViewedEntry,
  RecentlyViewedResponseData,
} from '../models/recently-viewed.models';

const GUEST_HISTORY_KEY = 'aurelia_guest_recently_viewed_v1';
const MAX_HISTORY_LIMIT = 30;

@Injectable({ providedIn: 'root' })
export class RecentlyViewedService {
  private readonly http = inject(HttpClient);
  private readonly apiConfig = inject(API_CONFIG);
  private readonly authService = inject(AuthService);
  private readonly platformService = inject(PlatformService);

  private readonly endpoint = `${this.apiConfig.baseUrl}/users/me/recently-viewed`;

  private readonly itemsSignal = signal<readonly RecentlyViewedEntry[]>([]);
  private readonly guestItemsSignal = signal<readonly GuestRecentlyViewedSnapshot[]>([]);
  private readonly loadingSignal = signal<boolean>(false);
  private lastSyncedUserId: string | null = null;

  public readonly isLoading = this.loadingSignal.asReadonly();
  public readonly authenticatedItems = this.itemsSignal.asReadonly();

  constructor() {
    effect(() => {
      const user = this.authService.user();
      if (!user) {
        this.lastSyncedUserId = null;
        this.itemsSignal.set([]);
        if (this.platformService.isBrowser) {
          this.guestItemsSignal.set(this.readGuestStorage());
        }
        return;
      }

      if (this.platformService.isBrowser && this.lastSyncedUserId !== user.id) {
        this.lastSyncedUserId = user.id;
        this.syncAndLoadAfterLogin();
      }
    });
  }

  public getCards(excludeProductId?: string, limit = 8): readonly ProductItem[] {
    if (this.authService.isAuthenticated()) {
      return this.itemsSignal()
        .filter((entry) => !excludeProductId || entry.productId !== excludeProductId)
        .slice(0, limit)
        .map((entry) => mapApiProductToCardItem(entry.product));
    }

    return this.guestItemsSignal()
      .filter((entry) => !excludeProductId || entry.productId !== excludeProductId)
      .slice(0, limit)
      .map((entry) => entry.card);
  }

  public getAllEntries(): readonly RecentlyViewedEntry[] {
    if (this.authService.isAuthenticated()) {
      return this.itemsSignal();
    }

    return this.guestItemsSignal().map((snap) => ({
      id: snap.productId,
      productId: snap.productId,
      viewedAt: snap.viewedAt,
      product: snap.apiProduct,
    }));
  }

  public loadAuthenticatedHistory(
    limit = MAX_HISTORY_LIMIT,
  ): Observable<RecentlyViewedResponseData> {
    this.loadingSignal.set(true);
    const params = new HttpParams().set('limit', String(limit));

    return this.http
      .get<ApiSuccessResponse<RecentlyViewedResponseData>>(this.endpoint, {
        params,
        withCredentials: true,
      })
      .pipe(
        map((res) => res.data),
        tap((data) => this.itemsSignal.set(data.items)),
        finalize(() => this.loadingSignal.set(false)),
      );
  }

  public recordVisit(product: ApiProduct): void {
    if (!this.platformService.isBrowser) {
      return;
    }

    const nowIso = new Date().toISOString();

    if (this.authService.isAuthenticated()) {
      this.itemsSignal.update((prev) => {
        const filtered = prev.filter((item) => item.productId !== product.id);
        return [
          { id: product.id, productId: product.id, viewedAt: nowIso, product },
          ...filtered,
        ].slice(0, MAX_HISTORY_LIMIT);
      });

      this.http
        .post(this.endpoint, { productId: product.id }, { withCredentials: true })
        .pipe(catchError(() => of(null)))
        .subscribe();
      return;
    }

    const existing = this.readGuestStorage().filter((item) => item.productId !== product.id);
    const next: GuestRecentlyViewedSnapshot[] = [
      {
        productId: product.id,
        viewedAt: nowIso,
        card: mapApiProductToCardItem(product),
        apiProduct: product,
      },
      ...existing,
    ].slice(0, MAX_HISTORY_LIMIT);

    this.guestItemsSignal.set(next);
    this.writeGuestStorage(next);
  }

  public removeItem(productId: string): Observable<void> {
    if (!this.authService.isAuthenticated()) {
      const next = this.readGuestStorage().filter((item) => item.productId !== productId);
      this.guestItemsSignal.set(next);
      this.writeGuestStorage(next);
      return of(undefined);
    }

    return this.http
      .delete(`${this.endpoint}/${encodeURIComponent(productId)}`, { withCredentials: true })
      .pipe(
        map(() => undefined),
        tap(() => {
          this.itemsSignal.update((prev) => prev.filter((entry) => entry.productId !== productId));
        }),
      );
  }

  public clearHistory(): Observable<void> {
    if (!this.authService.isAuthenticated()) {
      this.guestItemsSignal.set([]);
      this.platformService.removeLocalStorageItem(GUEST_HISTORY_KEY);
      return of(undefined);
    }

    return this.http.delete(this.endpoint, { withCredentials: true }).pipe(
      map(() => undefined),
      tap(() => {
        this.itemsSignal.set([]);
      }),
    );
  }

  private syncAndLoadAfterLogin(): void {
    const guestItems = this.readGuestStorage();
    if (guestItems.length === 0) {
      this.loadAuthenticatedHistory()
        .pipe(catchError(() => of(null)))
        .subscribe();
      return;
    }

    this.loadingSignal.set(true);
    const payload = {
      items: guestItems.map((g) => ({ productId: g.productId, viewedAt: g.viewedAt })),
    };

    this.http
      .post<ApiSuccessResponse<RecentlyViewedResponseData & { mergedCount: number }>>(
        `${this.endpoint}/merge`,
        payload,
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data),
        tap((data) => {
          this.itemsSignal.set(data.items);
          this.guestItemsSignal.set([]);
          this.platformService.removeLocalStorageItem(GUEST_HISTORY_KEY);
        }),
        catchError(() => this.loadAuthenticatedHistory().pipe(catchError(() => of(null)))),
        finalize(() => this.loadingSignal.set(false)),
      )
      .subscribe();
  }

  private readGuestStorage(): GuestRecentlyViewedSnapshot[] {
    const raw = this.platformService.getLocalStorageItem(GUEST_HISTORY_KEY);
    if (!raw) {
      return [];
    }
    try {
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed)
        ? (parsed as GuestRecentlyViewedSnapshot[]).filter(
            (x) => typeof x?.productId === 'string' && Boolean(x?.apiProduct) && Boolean(x?.card),
          )
        : [];
    } catch {
      return [];
    }
  }

  private writeGuestStorage(items: readonly GuestRecentlyViewedSnapshot[]): void {
    this.platformService.setLocalStorageItem(GUEST_HISTORY_KEY, JSON.stringify(items));
  }
}
