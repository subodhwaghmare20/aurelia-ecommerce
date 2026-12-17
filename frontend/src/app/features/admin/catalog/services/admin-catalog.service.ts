import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, type Observable } from 'rxjs';
import { API_CONFIG } from '../../../../core/config/api.config';
import type { ApiSuccessResponse } from '../../../../core/models/api-response.model';
import type {
  AdminBrand,
  AdminBrandListResponse,
  AdminCategory,
  AdminCategoryListResponse,
  BrandWritePayload,
  CategoryWritePayload,
} from '../models/admin-catalog.model';

@Injectable({ providedIn: 'root' })
export class AdminCatalogService {
  private readonly http = inject(HttpClient);
  private readonly apiConfig = inject(API_CONFIG);
  private readonly categoriesUrl = `${this.apiConfig.baseUrl}/admin/categories`;
  private readonly brandsUrl = `${this.apiConfig.baseUrl}/admin/brands`;

  public listCategories(query: {
    readonly search?: string;
    readonly status?: 'all' | 'active' | 'inactive';
    readonly includeArchived?: boolean;
  }): Observable<AdminCategoryListResponse> {
    let params = new HttpParams();
    if (query.search?.trim()) {
      params = params.set('search', query.search.trim());
    }
    if (query.status && query.status !== 'all') {
      params = params.set('status', query.status);
    }
    if (query.includeArchived) {
      params = params.set('includeArchived', 'true');
    }

    return this.http
      .get<ApiSuccessResponse<AdminCategoryListResponse>>(this.categoriesUrl, {
        params,
        withCredentials: true,
      })
      .pipe(map((res) => res.data));
  }

  public createCategory(payload: CategoryWritePayload): Observable<AdminCategory> {
    return this.http
      .post<ApiSuccessResponse<{ category: AdminCategory }>>(this.categoriesUrl, payload, {
        withCredentials: true,
      })
      .pipe(map((res) => res.data.category));
  }

  public updateCategory(
    categoryId: string,
    payload: CategoryWritePayload,
  ): Observable<AdminCategory> {
    return this.http
      .patch<ApiSuccessResponse<{ category: AdminCategory }>>(
        `${this.categoriesUrl}/${categoryId}`,
        payload,
        { withCredentials: true },
      )
      .pipe(map((res) => res.data.category));
  }

  public reorderCategories(
    items: readonly {
      readonly id: string;
      readonly displayOrder: number;
      readonly parentCategoryId?: string | null;
    }[],
  ): Observable<{ readonly updatedCount: number }> {
    return this.http
      .patch<ApiSuccessResponse<{ readonly updatedCount: number }>>(
        `${this.categoriesUrl}/reorder`,
        { items },
        { withCredentials: true },
      )
      .pipe(map((res) => res.data));
  }

  public uploadCategoryMedia(
    categoryId: string,
    target: 'image' | 'banner',
    file: File,
    alt?: string,
  ): Observable<AdminCategory> {
    const formData = new FormData();
    formData.append('image', file);
    if (alt) {
      formData.append('alt', alt);
    }
    const params = new HttpParams().set('target', target);

    return this.http
      .post<ApiSuccessResponse<{ category: AdminCategory }>>(
        `${this.categoriesUrl}/${categoryId}/media`,
        formData,
        { params, withCredentials: true },
      )
      .pipe(map((res) => res.data.category));
  }

  public deleteCategory(
    categoryId: string,
    options: { readonly mode: 'archive' | 'delete'; readonly reassignToCategoryId?: string | null },
  ): Observable<{ readonly deletedId: string; readonly mode: 'archive' | 'delete' }> {
    let params = new HttpParams().set('mode', options.mode);
    if (options.reassignToCategoryId) {
      params = params.set('reassignToCategoryId', options.reassignToCategoryId);
    }

    return this.http
      .delete<
        ApiSuccessResponse<{ readonly deletedId: string; readonly mode: 'archive' | 'delete' }>
      >(`${this.categoriesUrl}/${categoryId}`, { params, withCredentials: true })
      .pipe(map((res) => res.data));
  }

  public listBrands(query: {
    readonly search?: string;
    readonly status?: 'all' | 'active' | 'inactive';
    readonly includeArchived?: boolean;
    readonly country?: string;
    readonly page?: number;
    readonly limit?: number;
  }): Observable<AdminBrandListResponse> {
    let params = new HttpParams();
    if (query.search?.trim()) params = params.set('search', query.search.trim());
    if (query.status && query.status !== 'all') params = params.set('status', query.status);
    if (query.includeArchived) params = params.set('includeArchived', 'true');
    if (query.country?.trim()) params = params.set('country', query.country.trim());
    if (query.page) params = params.set('page', String(query.page));
    if (query.limit) params = params.set('limit', String(query.limit));

    return this.http
      .get<ApiSuccessResponse<AdminBrandListResponse>>(this.brandsUrl, {
        params,
        withCredentials: true,
      })
      .pipe(map((res) => res.data));
  }

  public createBrand(payload: BrandWritePayload): Observable<AdminBrand> {
    return this.http
      .post<ApiSuccessResponse<{ brand: AdminBrand }>>(this.brandsUrl, payload, {
        withCredentials: true,
      })
      .pipe(map((res) => res.data.brand));
  }

  public updateBrand(brandId: string, payload: BrandWritePayload): Observable<AdminBrand> {
    return this.http
      .patch<ApiSuccessResponse<{ brand: AdminBrand }>>(`${this.brandsUrl}/${brandId}`, payload, {
        withCredentials: true,
      })
      .pipe(map((res) => res.data.brand));
  }

  public uploadBrandMedia(
    brandId: string,
    target: 'logo' | 'banner',
    file: File,
    alt?: string,
  ): Observable<AdminBrand> {
    const formData = new FormData();
    formData.append('image', file);
    if (alt) {
      formData.append('alt', alt);
    }
    const params = new HttpParams().set('target', target);

    return this.http
      .post<ApiSuccessResponse<{ brand: AdminBrand }>>(
        `${this.brandsUrl}/${brandId}/media`,
        formData,
        { params, withCredentials: true },
      )
      .pipe(map((res) => res.data.brand));
  }

  public deleteBrand(
    brandId: string,
    mode: 'archive' | 'delete',
  ): Observable<{ readonly deletedId: string; readonly mode: 'archive' | 'delete' }> {
    const params = new HttpParams().set('mode', mode);
    return this.http
      .delete<
        ApiSuccessResponse<{ readonly deletedId: string; readonly mode: 'archive' | 'delete' }>
      >(`${this.brandsUrl}/${brandId}`, { params, withCredentials: true })
      .pipe(map((res) => res.data));
  }
}
