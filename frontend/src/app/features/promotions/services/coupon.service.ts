import { HttpClient } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { catchError, map, of, tap } from 'rxjs';
import { environment } from '../../../../environments/environment';
import type {
  AppliedCouponSnapshotDto,
  CustomerCouponDto,
  PromotionPricingBreakdownDto,
} from '../models/promotion.models';

interface ApiEnvelope<T> {
  readonly success: boolean;
  readonly message: string;
  readonly data: T;
}

export interface ValidateCouponResponse {
  readonly valid: boolean;
  readonly coupon: AppliedCouponSnapshotDto | null;
  readonly breakdown: PromotionPricingBreakdownDto;
}

@Injectable({ providedIn: 'root' })
export class CouponService {
  private readonly http = inject(HttpClient);
  private readonly apiBase = environment.apiBaseUrl;

  public readonly myCoupons = signal<readonly CustomerCouponDto[]>([]);
  public readonly isLoadingMyCoupons = signal<boolean>(false);

  public validateCouponCode(code: string) {
    return this.http
      .post<ApiEnvelope<ValidateCouponResponse>>(
        `${this.apiBase}/coupons/validate`,
        { code },
        { withCredentials: true },
      )
      .pipe(map((res) => res.data));
  }

  public loadMyCoupons() {
    this.isLoadingMyCoupons.set(true);
    return this.http
      .get<ApiEnvelope<{ readonly coupons: readonly CustomerCouponDto[] }>>(
        `${this.apiBase}/users/me/coupons`,
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.coupons),
        tap((coupons) => {
          this.myCoupons.set(coupons);
          this.isLoadingMyCoupons.set(false);
        }),
        catchError(() => {
          this.isLoadingMyCoupons.set(false);
          return of<readonly CustomerCouponDto[]>([]);
        }),
      );
  }
}
