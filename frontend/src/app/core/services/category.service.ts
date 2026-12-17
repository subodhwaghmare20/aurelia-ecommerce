import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, shareReplay, type Observable } from 'rxjs';
import { API_CONFIG } from '../config/api.config';
import type { ApiSuccessResponse } from '../models/api-response.model';
import type { ApiCategory } from '../models/catalog.model';

@Injectable({ providedIn: 'root' })
export class CategoryService {
  private readonly http = inject(HttpClient);
  private readonly apiConfig = inject(API_CONFIG);
  private readonly endpoint = `${this.apiConfig.baseUrl}/categories`;

  private categoryTree$: Observable<readonly ApiCategory[]> | null = null;

  public getCategoryTree(): Observable<readonly ApiCategory[]> {
    if (!this.categoryTree$) {
      this.categoryTree$ = this.http
        .get<ApiSuccessResponse<{ categories: readonly ApiCategory[] }>>(this.endpoint)
        .pipe(
          map((res) => res.data.categories),
          shareReplay({ bufferSize: 1, refCount: false }),
        );
    }
    return this.categoryTree$;
  }

  public getFlatCategories(): Observable<readonly ApiCategory[]> {
    const params = new HttpParams().set('flat', 'true');
    return this.http
      .get<ApiSuccessResponse<{ categories: readonly ApiCategory[] }>>(this.endpoint, { params })
      .pipe(map((res) => res.data.categories));
  }

  public getCategoryBySlug(slug: string): Observable<ApiCategory> {
    return this.http
      .get<ApiSuccessResponse<{ category: ApiCategory }>>(`${this.endpoint}/slug/${slug}`)
      .pipe(map((res) => res.data.category));
  }
}
