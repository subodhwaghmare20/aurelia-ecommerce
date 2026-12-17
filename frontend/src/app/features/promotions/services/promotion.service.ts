import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { catchError, map, of, tap } from 'rxjs';
import { environment } from '../../../../environments/environment';
import type { PublicPromotionOfferDto } from '../models/promotion.models';

interface ApiEnvelope<T> {
  readonly success: boolean;
  readonly message: string;
  readonly data: T;
}

@Injectable({ providedIn: 'root' })
export class PromotionService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiBaseUrl}/promotions`;

  public readonly activeOffers = signal<readonly PublicPromotionOfferDto[]>([]);
  public readonly highlightedOffers = signal<readonly PublicPromotionOfferDto[]>([]);
  public readonly isLoading = signal<boolean>(false);

  public loadActivePromotions(highlightOnly = false) {
    this.isLoading.set(true);
    let params = new HttpParams();
    if (highlightOnly) {
      params = params.set('highlight', 'true');
    }

    return this.http
      .get<ApiEnvelope<{ readonly promotions: readonly PublicPromotionOfferDto[] }>>(
        `${this.baseUrl}/active`,
        { params, withCredentials: true },
      )
      .pipe(
        map((res) => res.data.promotions),
        tap((promotions) => {
          if (highlightOnly) {
            this.highlightedOffers.set(promotions);
          } else {
            this.activeOffers.set(promotions);
          }
          this.isLoading.set(false);
        }),
        catchError(() => {
          this.isLoading.set(false);
          return of<readonly PublicPromotionOfferDto[]>([]);
        }),
      );
  }

  public getPromotionById(id: string) {
    return this.http
      .get<ApiEnvelope<{ readonly promotion: PublicPromotionOfferDto }>>(`${this.baseUrl}/${id}`, {
        withCredentials: true,
      })
      .pipe(map((res) => res.data.promotion));
  }
}
