import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, map, of, type Observable } from 'rxjs';
import { API_CONFIG } from '../../../core/config/api.config';
import type { ApiSuccessResponse } from '../../../core/models/api-response.model';
import { PlatformService } from '../../../core/services/platform.service';
import type {
  SearchFacetsData,
  SearchFilterState,
  SearchResponseData,
  SearchSuggestionsData,
} from '../models/search.model';

const RECENT_SEARCHES_KEY = 'aurelia_recent_searches_v1';
const MAX_RECENT_SEARCHES = 5;

@Injectable({ providedIn: 'root' })
export class SearchService {
  private readonly http = inject(HttpClient);
  private readonly apiConfig = inject(API_CONFIG);
  private readonly platformService = inject(PlatformService);
  private readonly endpoint = `${this.apiConfig.baseUrl}/search`;

  public search(state: Partial<SearchFilterState>): Observable<SearchResponseData> {
    const params = this.buildHttpParams(state);
    return this.http
      .get<ApiSuccessResponse<SearchResponseData>>(this.endpoint, { params })
      .pipe(map((res) => res.data));
  }

  public getSuggestions(query: string): Observable<SearchSuggestionsData> {
    const params = new HttpParams().set('q', query.trim());
    return this.http
      .get<ApiSuccessResponse<SearchSuggestionsData>>(`${this.endpoint}/suggestions`, { params })
      .pipe(map((res) => res.data));
  }

  public getFilterOptions(state: Partial<SearchFilterState>): Observable<SearchFacetsData> {
    const params = this.buildHttpParams(state);
    return this.http
      .get<ApiSuccessResponse<{ facets: SearchFacetsData }>>(`${this.endpoint}/filters`, { params })
      .pipe(map((res) => res.data.facets));
  }

  public recordProductClick(query: string, productSlug: string): void {
    if (!this.platformService.isBrowser) {
      return;
    }
    this.http
      .post(`${this.endpoint}/analytics`, {
        eventType: 'click',
        query: query.trim(),
        clickedProductSlug: productSlug,
      })
      .pipe(catchError(() => of(null)))
      .subscribe();
  }

  public getRecentSearches(): readonly string[] {
    const raw = this.platformService.getLocalStorageItem(RECENT_SEARCHES_KEY);
    if (!raw) {
      return [];
    }
    try {
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter((item): item is string => typeof item === 'string')
        : [];
    } catch {
      return [];
    }
  }

  public saveRecentSearch(term: string): readonly string[] {
    const cleaned = term.replace(/\s+/g, ' ').trim();
    if (!cleaned || !this.platformService.isBrowser) {
      return this.getRecentSearches();
    }
    const existing = this.getRecentSearches().filter(
      (item) => item.toLowerCase() !== cleaned.toLowerCase(),
    );
    const next = [cleaned, ...existing].slice(0, MAX_RECENT_SEARCHES);
    this.platformService.setLocalStorageItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
    return next;
  }

  public clearRecentSearches(): void {
    if (!this.platformService.isBrowser) {
      return;
    }
    this.platformService.setLocalStorageItem(RECENT_SEARCHES_KEY, JSON.stringify([]));
  }

  private buildHttpParams(state: Partial<SearchFilterState>): HttpParams {
    let params = new HttpParams();
    if (state.q) params = params.set('q', state.q);
    if (state.page !== undefined) params = params.set('page', String(state.page));
    if (state.limit !== undefined) params = params.set('limit', String(state.limit));
    if (state.sort) params = params.set('sort', state.sort);
    if (state.categories && state.categories.length > 0) {
      params = params.set('category', state.categories.join(','));
    }
    if (state.brands && state.brands.length > 0) {
      params = params.set('brand', state.brands.join(','));
    }
    if (state.minPrice !== undefined) params = params.set('minPrice', String(state.minPrice));
    if (state.maxPrice !== undefined) params = params.set('maxPrice', String(state.maxPrice));
    if (state.minRating !== undefined) params = params.set('rating', String(state.minRating));
    if (state.minDiscount !== undefined) {
      params = params.set('minDiscount', String(state.minDiscount));
    }
    if (state.availability) params = params.set('availability', state.availability);
    if (state.includeOutOfStock) params = params.set('includeOutOfStock', 'true');
    if (state.attributes) {
      for (const [key, val] of Object.entries(state.attributes)) {
        if (val) {
          params = params.set(`attr_${key}`, val);
        }
      }
    }
    return params;
  }
}
