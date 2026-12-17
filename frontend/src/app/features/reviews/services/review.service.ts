import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { catchError, finalize, map, tap, throwError, type Observable } from 'rxjs';
import { API_CONFIG } from '../../../core/config/api.config';
import type { ApiErrorResponse, ApiSuccessResponse } from '../../../core/models/api-response.model';
import type { PaginationMeta } from '../../../core/models/catalog.model';
import { StorefrontPreviewService } from '../../../core/services/storefront-preview.service';
import type {
  ProductRatingSummaryDto,
  ProductReviewDto,
  ProductReviewListData,
  ReviewEligibilityDto,
  ReviewFilterParams,
  ReviewReportReason,
} from '../models/review.models';

@Injectable({ providedIn: 'root' })
export class ReviewService {
  private readonly http = inject(HttpClient);
  private readonly apiConfig = inject(API_CONFIG);
  private readonly toastService = inject(StorefrontPreviewService);

  private readonly productsEndpoint = `${this.apiConfig.baseUrl}/products`;
  private readonly reviewsEndpoint = `${this.apiConfig.baseUrl}/reviews`;
  private readonly myReviewsEndpoint = `${this.apiConfig.baseUrl}/users/me/reviews`;

  public readonly reviews = signal<readonly ProductReviewDto[]>([]);
  public readonly summary = signal<ProductRatingSummaryDto | null>(null);
  public readonly pagination = signal<PaginationMeta | null>(null);
  public readonly eligibility = signal<ReviewEligibilityDto | null>(null);
  public readonly myReviews = signal<readonly ProductReviewDto[]>([]);
  public readonly myPagination = signal<PaginationMeta | null>(null);

  public readonly isLoading = signal(false);
  public readonly isSubmitting = signal(false);
  public readonly errorMessage = signal<string | null>(null);
  public readonly submitError = signal<string | null>(null);

  public resolveMediaUrl(rawUrl: string): string {
    if (!rawUrl) {
      return '';
    }
    if (rawUrl.startsWith('/uploads/')) {
      const apiOrigin = this.apiConfig.baseUrl.replace(/\/api\/v\d+$/i, '');
      return `${apiOrigin}${rawUrl}`;
    }
    return rawUrl;
  }

  public loadProductReviews(
    productId: string,
    filters: ReviewFilterParams = {},
  ): Observable<ProductReviewListData> {
    this.isLoading.set(true);
    this.errorMessage.set(null);

    let params = new HttpParams()
      .set('page', String(filters.page ?? 1))
      .set('limit', String(filters.limit ?? 8))
      .set('sort', filters.sort ?? 'recent');

    if (filters.rating) {
      params = params.set('rating', String(filters.rating));
    }
    if (filters.verifiedOnly) {
      params = params.set('verifiedOnly', 'true');
    }
    if (filters.withImages) {
      params = params.set('withImages', 'true');
    }

    return this.http
      .get<ApiSuccessResponse<ProductReviewListData>>(
        `${this.productsEndpoint}/${encodeURIComponent(productId)}/reviews`,
        { params, withCredentials: true },
      )
      .pipe(
        map((res) => res.data),
        tap((data) => {
          this.reviews.set(data.items);
          this.pagination.set(data.pagination);
          this.summary.set(data.summary);
        }),
        catchError((err: unknown) => {
          this.errorMessage.set(this.extractError(err, 'Unable to load customer reviews.'));
          return throwError(() => err);
        }),
        finalize(() => this.isLoading.set(false)),
      );
  }

  public checkEligibility(productId: string): Observable<ReviewEligibilityDto> {
    return this.http
      .get<ApiSuccessResponse<{ eligibility: ReviewEligibilityDto }>>(
        `${this.productsEndpoint}/${encodeURIComponent(productId)}/reviews/eligibility`,
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.eligibility),
        tap((eligibility) => this.eligibility.set(eligibility)),
      );
  }

  public submitReview(
    productId: string,
    input: {
      readonly rating: number;
      readonly title: string;
      readonly description: string;
      readonly orderId?: string;
      readonly orderItemId?: string;
      readonly files?: readonly File[];
    },
  ): Observable<ProductReviewDto> {
    this.isSubmitting.set(true);
    this.submitError.set(null);

    const formData = new FormData();
    formData.append('rating', String(input.rating));
    formData.append('title', input.title);
    formData.append('description', input.description);
    if (input.orderId) {
      formData.append('orderId', input.orderId);
    }
    if (input.orderItemId) {
      formData.append('orderItemId', input.orderItemId);
    }
    for (const file of input.files ?? []) {
      formData.append('images', file);
    }

    return this.http
      .post<ApiSuccessResponse<{ review: ProductReviewDto }>>(
        `${this.productsEndpoint}/${encodeURIComponent(productId)}/reviews`,
        formData,
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.review),
        tap((review) => {
          const msg =
            review.status === 'approved'
              ? 'Your review has been published.'
              : 'Review submitted and awaiting moderation.';
          this.toastService.showToast(msg);
          if (review.status === 'approved') {
            this.reviews.update((curr) => [review, ...curr]);
          }
        }),
        catchError((err: unknown) => {
          this.submitError.set(this.extractError(err, 'Unable to submit review.'));
          return throwError(() => err);
        }),
        finalize(() => this.isSubmitting.set(false)),
      );
  }

  public loadMyReviews(
    page = 1,
    limit = 10,
  ): Observable<{
    readonly items: readonly ProductReviewDto[];
    readonly pagination: PaginationMeta;
  }> {
    this.isLoading.set(true);
    this.errorMessage.set(null);

    const params = new HttpParams().set('page', String(page)).set('limit', String(limit));
    return this.http
      .get<ApiSuccessResponse<{ items: readonly ProductReviewDto[]; pagination: PaginationMeta }>>(
        this.myReviewsEndpoint,
        { params, withCredentials: true },
      )
      .pipe(
        map((res) => res.data),
        tap((data) => {
          this.myReviews.set(data.items);
          this.myPagination.set(data.pagination);
        }),
        catchError((err: unknown) => {
          this.errorMessage.set(this.extractError(err, 'Unable to load your reviews.'));
          return throwError(() => err);
        }),
        finalize(() => this.isLoading.set(false)),
      );
  }

  public updateOwnReview(
    reviewId: string,
    input: {
      readonly rating?: number;
      readonly title?: string;
      readonly description?: string;
      readonly retainImageKeys?: readonly string[];
      readonly newFiles?: readonly File[];
    },
  ): Observable<ProductReviewDto> {
    this.isSubmitting.set(true);
    this.submitError.set(null);

    let body: FormData | Record<string, unknown>;
    if ((input.newFiles ?? []).length > 0) {
      const form = new FormData();
      if (input.rating !== undefined) {
        form.append('rating', String(input.rating));
      }
      if (input.title !== undefined) {
        form.append('title', input.title);
      }
      if (input.description !== undefined) {
        form.append('description', input.description);
      }
      if (input.retainImageKeys) {
        form.append('retainImageKeys', JSON.stringify(input.retainImageKeys));
      }
      for (const file of input.newFiles ?? []) {
        form.append('images', file);
      }
      body = form;
    } else {
      body = {
        ...(input.rating !== undefined ? { rating: input.rating } : {}),
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.retainImageKeys ? { retainImageKeys: input.retainImageKeys } : {}),
      };
    }

    return this.http
      .patch<ApiSuccessResponse<{ review: ProductReviewDto }>>(
        `${this.reviewsEndpoint}/${encodeURIComponent(reviewId)}`,
        body,
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.review),
        tap((updated) => {
          this.myReviews.update((list) => list.map((r) => (r.id === updated.id ? updated : r)));
          this.reviews.update((list) => list.map((r) => (r.id === updated.id ? updated : r)));
          this.toastService.showToast('Review updated successfully.');
        }),
        catchError((err: unknown) => {
          this.submitError.set(this.extractError(err, 'Unable to update review.'));
          return throwError(() => err);
        }),
        finalize(() => this.isSubmitting.set(false)),
      );
  }

  public deleteOwnReview(reviewId: string): Observable<boolean> {
    this.isSubmitting.set(true);
    return this.http
      .delete<ApiSuccessResponse<{ deleted: boolean }>>(
        `${this.reviewsEndpoint}/${encodeURIComponent(reviewId)}`,
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.deleted),
        tap(() => {
          this.myReviews.update((list) => list.filter((r) => r.id !== reviewId));
          this.reviews.update((list) => list.filter((r) => r.id !== reviewId));
          this.toastService.showToast('Review deleted successfully.');
        }),
        finalize(() => this.isSubmitting.set(false)),
      );
  }

  public toggleHelpfulVote(review: ProductReviewDto): Observable<ProductReviewDto> {
    const req$ = review.viewerHasVotedHelpful
      ? this.http.delete<ApiSuccessResponse<{ review: ProductReviewDto }>>(
          `${this.reviewsEndpoint}/${encodeURIComponent(review.id)}/helpful`,
          { withCredentials: true },
        )
      : this.http.post<ApiSuccessResponse<{ review: ProductReviewDto }>>(
          `${this.reviewsEndpoint}/${encodeURIComponent(review.id)}/helpful`,
          {},
          { withCredentials: true },
        );

    return req$.pipe(
      map((res) => res.data.review),
      tap((updated) => {
        this.reviews.update((list) => list.map((r) => (r.id === updated.id ? updated : r)));
      }),
    );
  }

  public reportReview(
    reviewId: string,
    reason: ReviewReportReason,
    details?: string,
  ): Observable<{ readonly reported: boolean; readonly reportCount: number }> {
    return this.http
      .post<ApiSuccessResponse<{ reported: boolean; reportCount: number }>>(
        `${this.reviewsEndpoint}/${encodeURIComponent(reviewId)}/report`,
        { reason, ...(details?.trim() ? { details: details.trim() } : {}) },
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data),
        tap(() => {
          this.toastService.showToast('Review reported for moderation review.');
        }),
      );
  }

  public reset(): void {
    this.reviews.set([]);
    this.summary.set(null);
    this.pagination.set(null);
    this.eligibility.set(null);
    this.myReviews.set([]);
    this.myPagination.set(null);
    this.errorMessage.set(null);
    this.submitError.set(null);
  }

  private extractError(err: unknown, fallback: string): string {
    if (err instanceof HttpErrorResponse) {
      const payload = err.error as Partial<ApiErrorResponse> | null;
      if (payload?.message) {
        return payload.message;
      }
    }
    return fallback;
  }
}
