import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, shareReplay, type Observable } from 'rxjs';
import { API_CONFIG } from '../config/api.config';
import type { ApiSuccessResponse } from '../models/api-response.model';
import type { ApiBrand } from '../models/catalog.model';

@Injectable({ providedIn: 'root' })
export class BrandService {
  private readonly http = inject(HttpClient);
  private readonly apiConfig = inject(API_CONFIG);
  private readonly endpoint = `${this.apiConfig.baseUrl}/brands`;

  private brands$: Observable<readonly ApiBrand[]> | null = null;

  public getBrands(): Observable<readonly ApiBrand[]> {
    if (!this.brands$) {
      this.brands$ = this.http
        .get<ApiSuccessResponse<{ brands: readonly ApiBrand[] }>>(this.endpoint)
        .pipe(
          map((res) => res.data.brands),
          shareReplay({ bufferSize: 1, refCount: false }),
        );
    }
    return this.brands$;
  }

  public getBrandBySlug(slug: string): Observable<ApiBrand> {
    return this.http
      .get<ApiSuccessResponse<{ brand: ApiBrand }>>(`${this.endpoint}/slug/${slug}`)
      .pipe(map((res) => res.data.brand));
  }
}
