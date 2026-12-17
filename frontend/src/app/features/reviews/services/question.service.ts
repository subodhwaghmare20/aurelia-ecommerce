import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { catchError, finalize, map, tap, throwError, type Observable } from 'rxjs';
import { API_CONFIG } from '../../../core/config/api.config';
import type { ApiErrorResponse, ApiSuccessResponse } from '../../../core/models/api-response.model';
import type { PaginationMeta } from '../../../core/models/catalog.model';
import { StorefrontPreviewService } from '../../../core/services/storefront-preview.service';
import type {
  ProductAnswerDto,
  ProductQuestionDto,
  ProductQuestionListData,
} from '../models/review.models';

@Injectable({ providedIn: 'root' })
export class QuestionService {
  private readonly http = inject(HttpClient);
  private readonly apiConfig = inject(API_CONFIG);
  private readonly toastService = inject(StorefrontPreviewService);

  private readonly productsEndpoint = `${this.apiConfig.baseUrl}/products`;
  private readonly questionsEndpoint = `${this.apiConfig.baseUrl}/questions`;

  public readonly questions = signal<readonly ProductQuestionDto[]>([]);
  public readonly pagination = signal<PaginationMeta | null>(null);
  public readonly isLoading = signal(false);
  public readonly isSubmitting = signal(false);
  public readonly errorMessage = signal<string | null>(null);
  public readonly submitError = signal<string | null>(null);

  public loadQuestions(
    productId: string,
    page = 1,
    limit = 6,
  ): Observable<ProductQuestionListData> {
    this.isLoading.set(true);
    this.errorMessage.set(null);

    const params = new HttpParams().set('page', String(page)).set('limit', String(limit));
    return this.http
      .get<ApiSuccessResponse<ProductQuestionListData>>(
        `${this.productsEndpoint}/${encodeURIComponent(productId)}/questions`,
        { params, withCredentials: true },
      )
      .pipe(
        map((res) => res.data),
        tap((data) => {
          this.questions.set(data.items);
          this.pagination.set(data.pagination);
        }),
        catchError((err: unknown) => {
          this.errorMessage.set(this.extractError(err, 'Unable to load product questions.'));
          return throwError(() => err);
        }),
        finalize(() => this.isLoading.set(false)),
      );
  }

  public submitQuestion(productId: string, questionText: string): Observable<ProductQuestionDto> {
    this.isSubmitting.set(true);
    this.submitError.set(null);

    return this.http
      .post<ApiSuccessResponse<{ question: ProductQuestionDto }>>(
        `${this.productsEndpoint}/${encodeURIComponent(productId)}/questions`,
        { questionText },
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.question),
        tap((question) => {
          if (question.status === 'approved') {
            this.questions.update((list) => [question, ...list]);
          }
          this.toastService.showToast(
            question.status === 'approved'
              ? 'Your question has been posted.'
              : 'Question submitted and awaiting moderation.',
          );
        }),
        catchError((err: unknown) => {
          this.submitError.set(this.extractError(err, 'Unable to submit your question.'));
          return throwError(() => err);
        }),
        finalize(() => this.isSubmitting.set(false)),
      );
  }

  public submitAnswer(questionId: string, answerText: string): Observable<ProductAnswerDto> {
    this.isSubmitting.set(true);
    this.submitError.set(null);

    return this.http
      .post<ApiSuccessResponse<{ answer: ProductAnswerDto }>>(
        `${this.questionsEndpoint}/${encodeURIComponent(questionId)}/answers`,
        { answerText },
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.answer),
        tap((answer) => {
          if (answer.status === 'approved') {
            this.questions.update((list) =>
              list.map((q) =>
                q.id === questionId ? { ...q, answers: [...q.answers, answer] } : q,
              ),
            );
          }
          this.toastService.showToast(
            answer.status === 'approved'
              ? 'Your answer has been published.'
              : 'Answer submitted and awaiting moderation.',
          );
        }),
        catchError((err: unknown) => {
          this.submitError.set(this.extractError(err, 'Unable to submit your answer.'));
          return throwError(() => err);
        }),
        finalize(() => this.isSubmitting.set(false)),
      );
  }

  public reset(): void {
    this.questions.set([]);
    this.pagination.set(null);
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
