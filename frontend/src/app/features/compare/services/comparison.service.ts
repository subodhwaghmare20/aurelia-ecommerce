import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { catchError, finalize, map, of, tap, type Observable } from 'rxjs';
import { API_CONFIG } from '../../../core/config/api.config';
import type { ApiErrorResponse, ApiSuccessResponse } from '../../../core/models/api-response.model';
import { PlatformService } from '../../../core/services/platform.service';
import { StorefrontPreviewService } from '../../../core/services/storefront-preview.service';
import { MAX_COMPARE_PRODUCTS, type ComparisonResponseData } from '../models/comparison.models';

const COMPARE_IDS_STORAGE_KEY = 'aurelia_compare_product_ids_v1';

@Injectable({ providedIn: 'root' })
export class ComparisonService {
  private readonly http = inject(HttpClient);
  private readonly apiConfig = inject(API_CONFIG);
  private readonly platformService = inject(PlatformService);
  private readonly toastService = inject(StorefrontPreviewService);

  private readonly endpoint = `${this.apiConfig.baseUrl}/products/compare`;

  private readonly idsSignal = signal<readonly string[]>([]);
  private readonly categoryHintSignal = signal<string | null>(null);
  private readonly resultSignal = signal<ComparisonResponseData | null>(null);
  private readonly loadingSignal = signal<boolean>(false);
  private readonly errorSignal = signal<string | null>(null);

  public readonly compareIds = this.idsSignal.asReadonly();
  public readonly compareCount = computed(() => this.idsSignal().length);
  public readonly comparisonData = this.resultSignal.asReadonly();
  public readonly isLoading = this.loadingSignal.asReadonly();
  public readonly errorMessage = this.errorSignal.asReadonly();

  constructor() {
    if (this.platformService.isBrowser) {
      this.idsSignal.set(this.readStoredIds());
    }
  }

  public isInComparison(productId: string): boolean {
    return this.idsSignal().includes(productId);
  }

  public toggleProduct(
    productId: string,
    productName: string,
    categorySlugOrName?: string,
  ): boolean {
    if (this.isInComparison(productId)) {
      this.removeProduct(productId, productName);
      return false;
    }

    const current = this.idsSignal();
    if (current.length >= MAX_COMPARE_PRODUCTS) {
      this.toastService.showToast(
        `Comparison limit reached (max ${MAX_COMPARE_PRODUCTS} products). Remove one to add "${productName}".`,
      );
      return false;
    }

    // Optional early category mismatch hint if we already have products loaded
    const existingHint = this.categoryHintSignal();
    if (
      current.length > 0 &&
      existingHint &&
      categorySlugOrName &&
      existingHint.toLowerCase() !== categorySlugOrName.toLowerCase()
    ) {
      const existingLoaded = this.resultSignal()?.products[0];
      if (
        existingLoaded &&
        existingLoaded.category.name.toLowerCase() !== categorySlugOrName.toLowerCase() &&
        existingLoaded.category.slug.toLowerCase() !== categorySlugOrName.toLowerCase()
      ) {
        this.toastService.showToast(
          `Cannot compare products across different categories (${existingLoaded.category.name} vs ${categorySlugOrName}).`,
        );
        return false;
      }
    }

    const next = [...current, productId];
    this.idsSignal.set(next);
    if (current.length === 0 && categorySlugOrName) {
      this.categoryHintSignal.set(categorySlugOrName);
    }
    this.writeStoredIds(next);
    this.toastService.showToast(
      `Added "${productName}" to comparison (${next.length}/${MAX_COMPARE_PRODUCTS}).`,
    );
    return true;
  }

  public removeProduct(productId: string, productName?: string): void {
    const next = this.idsSignal().filter((id) => id !== productId);
    this.idsSignal.set(next);
    this.writeStoredIds(next);

    if (next.length === 0) {
      this.categoryHintSignal.set(null);
      this.resultSignal.set(null);
      this.errorSignal.set(null);
    } else if (this.resultSignal()) {
      this.loadComparison().subscribe();
    }

    this.toastService.showToast(
      productName
        ? `Removed "${productName}" from comparison.`
        : 'Removed product from comparison.',
    );
  }

  public clearAll(): void {
    this.idsSignal.set([]);
    this.categoryHintSignal.set(null);
    this.resultSignal.set(null);
    this.errorSignal.set(null);
    this.platformService.removeLocalStorageItem(COMPARE_IDS_STORAGE_KEY);
    this.toastService.showToast('Cleared product comparison list.');
  }

  public loadComparison(): Observable<ComparisonResponseData | null> {
    const ids = this.idsSignal();
    if (ids.length === 0) {
      this.resultSignal.set(null);
      this.errorSignal.set(null);
      return of(null);
    }

    this.loadingSignal.set(true);
    this.errorSignal.set(null);

    return this.http
      .post<ApiSuccessResponse<ComparisonResponseData>>(this.endpoint, { productIds: ids })
      .pipe(
        map((res) => res.data),
        tap((data) => {
          this.resultSignal.set(data);
          this.categoryHintSignal.set(data.category?.name ?? null);
        }),
        catchError((err: unknown) => {
          const msg =
            err instanceof HttpErrorResponse
              ? (err.error as Partial<ApiErrorResponse>)?.message
              : undefined;
          this.errorSignal.set(msg || 'Unable to load product comparison right now.');
          this.resultSignal.set(null);
          return of(null);
        }),
        finalize(() => this.loadingSignal.set(false)),
      );
  }

  private readStoredIds(): readonly string[] {
    const raw = this.platformService.getLocalStorageItem(COMPARE_IDS_STORAGE_KEY);
    if (!raw) {
      return [];
    }
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) {
        return [];
      }
      const unique = Array.from(
        new Set(
          parsed.filter((item): item is string => typeof item === 'string' && item.length > 0),
        ),
      );
      return unique.slice(0, MAX_COMPARE_PRODUCTS);
    } catch {
      return [];
    }
  }

  private writeStoredIds(ids: readonly string[]): void {
    this.platformService.setLocalStorageItem(COMPARE_IDS_STORAGE_KEY, JSON.stringify(ids));
  }
}
