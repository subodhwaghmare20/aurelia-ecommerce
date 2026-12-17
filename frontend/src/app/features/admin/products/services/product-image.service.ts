import { HttpClient, HttpEventType, type HttpEvent } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { filter, map, type Observable } from 'rxjs';
import { API_CONFIG } from '../../../../core/config/api.config';
import type { ApiSuccessResponse } from '../../../../core/models/api-response.model';
import type { AdminProductDetail, QueuedLocalImage } from '../models/admin-product.model';

export type ImageUploadProgressEvent =
  | { readonly type: 'progress'; readonly percent: number }
  | { readonly type: 'complete'; readonly product: AdminProductDetail };

@Injectable({ providedIn: 'root' })
export class ProductImageService {
  private readonly http = inject(HttpClient);
  private readonly apiConfig = inject(API_CONFIG);
  private readonly baseUrl = `${this.apiConfig.baseUrl}/admin/products`;

  public uploadImagesWithProgress(
    productId: string,
    items: readonly QueuedLocalImage[],
  ): Observable<ImageUploadProgressEvent> {
    const formData = new FormData();
    const alts: string[] = [];
    const captions: string[] = [];

    for (const item of items) {
      formData.append('images', item.file, item.file.name);
      alts.push(item.alt);
      captions.push(item.caption);
    }
    formData.append('altTexts', JSON.stringify(alts));
    formData.append('captions', JSON.stringify(captions));

    return this.http
      .post<ApiSuccessResponse<{ product: AdminProductDetail }>>(
        `${this.baseUrl}/${productId}/images`,
        formData,
        {
          withCredentials: true,
          reportProgress: true,
          observe: 'events',
        },
      )
      .pipe(
        filter(
          (event: HttpEvent<ApiSuccessResponse<{ product: AdminProductDetail }>>) =>
            event.type === HttpEventType.UploadProgress || event.type === HttpEventType.Response,
        ),
        map((event) => {
          if (event.type === HttpEventType.UploadProgress) {
            const total = event.total && event.total > 0 ? event.total : event.loaded || 1;
            const percent = Math.min(100, Math.round((event.loaded / total) * 100));
            return { type: 'progress', percent } as const;
          }
          if (event.type === HttpEventType.Response && event.body) {
            return { type: 'complete', product: event.body.data.product } as const;
          }
          return { type: 'progress', percent: 0 } as const;
        }),
      );
  }

  public setPrimaryImage(productId: string, imageId: string): Observable<AdminProductDetail> {
    return this.http
      .patch<ApiSuccessResponse<{ product: AdminProductDetail }>>(
        `${this.baseUrl}/${productId}/images/${encodeURIComponent(imageId)}/primary`,
        {},
        { withCredentials: true },
      )
      .pipe(map((res) => res.data.product));
  }

  public reorderImages(
    productId: string,
    imageIds: readonly string[],
  ): Observable<AdminProductDetail> {
    return this.http
      .patch<ApiSuccessResponse<{ product: AdminProductDetail }>>(
        `${this.baseUrl}/${productId}/images/reorder`,
        { imageIds },
        { withCredentials: true },
      )
      .pipe(map((res) => res.data.product));
  }

  public updateImageMetadata(
    productId: string,
    imageId: string,
    meta: { alt?: string; caption?: string },
  ): Observable<AdminProductDetail> {
    return this.http
      .patch<ApiSuccessResponse<{ product: AdminProductDetail }>>(
        `${this.baseUrl}/${productId}/images/${encodeURIComponent(imageId)}`,
        meta,
        { withCredentials: true },
      )
      .pipe(map((res) => res.data.product));
  }

  public replaceImage(
    productId: string,
    imageId: string,
    file: File,
    meta: { alt?: string; caption?: string } = {},
  ): Observable<AdminProductDetail> {
    const formData = new FormData();
    formData.append('image', file, file.name);
    if (meta.alt !== undefined) formData.append('alt', meta.alt);
    if (meta.caption !== undefined) formData.append('caption', meta.caption);

    return this.http
      .patch<ApiSuccessResponse<{ product: AdminProductDetail }>>(
        `${this.baseUrl}/${productId}/images/${encodeURIComponent(imageId)}`,
        formData,
        { withCredentials: true },
      )
      .pipe(map((res) => res.data.product));
  }

  public deleteImage(productId: string, imageId: string): Observable<AdminProductDetail> {
    return this.http
      .delete<ApiSuccessResponse<{ product: AdminProductDetail }>>(
        `${this.baseUrl}/${productId}/images/${encodeURIComponent(imageId)}`,
        { withCredentials: true },
      )
      .pipe(map((res) => res.data.product));
  }
}
