import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, type Observable } from 'rxjs';
import { API_CONFIG } from '../config/api.config';
import type { ApiSuccessResponse } from '../models/api-response.model';
import type { ApiProduct, ProductFilterParams, ProductListData } from '../models/catalog.model';

@Injectable({ providedIn: 'root' })
export class ProductService {
  private readonly http = inject(HttpClient);
  private readonly apiConfig = inject(API_CONFIG);
  private readonly endpoint = `${this.apiConfig.baseUrl}/products`;

  public listProducts(filters: ProductFilterParams = {}): Observable<ProductListData> {
    let params = new HttpParams();

    if (filters.page !== undefined) {
      params = params.set('page', String(filters.page));
    }
    if (filters.limit !== undefined) {
      params = params.set('limit', String(filters.limit));
    }
    if (filters.sort) {
      params = params.set('sort', filters.sort);
    }
    if (filters.category) {
      params = params.set('category', filters.category);
    }
    if (filters.subcategory) {
      params = params.set('subcategory', filters.subcategory);
    }
    if (filters.brand) {
      params = params.set('brand', filters.brand);
    }
    if (filters.minPrice !== undefined) {
      params = params.set('minPrice', String(filters.minPrice));
    }
    if (filters.maxPrice !== undefined) {
      params = params.set('maxPrice', String(filters.maxPrice));
    }
    if (filters.availability) {
      params = params.set('availability', filters.availability);
    }
    if (filters.featured !== undefined) {
      params = params.set('featured', String(filters.featured));
    }
    if (filters.discount !== undefined) {
      params = params.set('discount', String(filters.discount));
    }
    if (filters.search) {
      params = params.set('search', filters.search);
    }
    if (filters.attributes) {
      for (const [key, val] of Object.entries(filters.attributes)) {
        if (val) {
          params = params.set(`attr_${key}`, val);
        }
      }
    }

    return this.http
      .get<ApiSuccessResponse<ProductListData>>(this.endpoint, { params })
      .pipe(map((res) => res.data));
  }

  public getFeaturedProducts(limit = 4): Observable<readonly ApiProduct[]> {
    const params = new HttpParams().set('limit', String(limit));
    return this.http
      .get<ApiSuccessResponse<{ products: readonly ApiProduct[] }>>(`${this.endpoint}/featured`, {
        params,
      })
      .pipe(map((res) => res.data.products));
  }

  public getTrendingProducts(limit = 4): Observable<readonly ApiProduct[]> {
    const params = new HttpParams().set('limit', String(limit));
    return this.http
      .get<ApiSuccessResponse<{ products: readonly ApiProduct[] }>>(`${this.endpoint}/trending`, {
        params,
      })
      .pipe(map((res) => res.data.products));
  }

  public getBestSellers(limit = 8): Observable<readonly ApiProduct[]> {
    const params = new HttpParams().set('limit', String(limit));
    return this.http
      .get<ApiSuccessResponse<{ products: readonly ApiProduct[] }>>(
        `${this.endpoint}/best-sellers`,
        { params },
      )
      .pipe(map((res) => res.data.products));
  }

  public getNewArrivals(limit = 4): Observable<readonly ApiProduct[]> {
    const params = new HttpParams().set('limit', String(limit));
    return this.http
      .get<ApiSuccessResponse<{ products: readonly ApiProduct[] }>>(
        `${this.endpoint}/new-arrivals`,
        { params },
      )
      .pipe(map((res) => res.data.products));
  }

  public getProductBySlug(slug: string): Observable<ApiProduct> {
    return this.http
      .get<ApiSuccessResponse<{ product: ApiProduct }>>(`${this.endpoint}/slug/${slug}`)
      .pipe(map((res) => res.data.product));
  }

  public getRelatedProducts(productId: string, limit = 4): Observable<readonly ApiProduct[]> {
    const params = new HttpParams().set('limit', String(limit));
    return this.http
      .get<ApiSuccessResponse<{ products: readonly ApiProduct[] }>>(
        `${this.endpoint}/related/${productId}`,
        { params },
      )
      .pipe(map((res) => res.data.products));
  }
}
