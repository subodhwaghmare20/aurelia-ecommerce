import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { catchError, finalize, map, of, tap, throwError, type Observable } from 'rxjs';
import { API_CONFIG } from '../../../core/config/api.config';
import type { ApiErrorResponse, ApiSuccessResponse } from '../../../core/models/api-response.model';
import { StorefrontPreviewService } from '../../../core/services/storefront-preview.service';
import type {
  CheckoutSessionDto,
  CheckoutStepNumber,
  CheckoutValidationResultDto,
  ShippingMethodCode,
  ShippingMethodsResponseData,
} from '../models/checkout.models';
import { CheckoutStateService } from './checkout-state.service';

@Injectable({ providedIn: 'root' })
export class CheckoutService {
  private readonly http = inject(HttpClient);
  private readonly apiConfig = inject(API_CONFIG);
  private readonly toastService = inject(StorefrontPreviewService);
  private readonly state = inject(CheckoutStateService);

  private readonly endpoint = `${this.apiConfig.baseUrl}/checkout/sessions`;

  public readonly session = this.state.session;
  public readonly shippingOptions = this.state.shippingOptions;
  public readonly shippingDeliveryNote = this.state.shippingDeliveryNote;
  public readonly couponPending = signal<boolean>(false);
  public readonly couponError = signal<string | null>(null);
  public readonly couponSuccess = signal<string | null>(null);
  public readonly validation = this.state.validation;
  public readonly currentStep = this.state.currentStep;
  public readonly highestUnlockedStep = this.state.highestUnlockedStep;
  public readonly isLoading = this.state.isLoading;
  public readonly isMutating = this.state.isMutating;
  public readonly errorMessage = this.state.errorMessage;
  public readonly isExpired = this.state.isExpired;

  public goToStep(step: CheckoutStepNumber): void {
    this.state.setStep(step);
  }

  public createSession(addressId: string | null = null): Observable<CheckoutSessionDto> {
    this.state.setLoading(true);
    this.state.setError(null, false);

    return this.http
      .post<ApiSuccessResponse<{ session: CheckoutSessionDto }>>(
        this.endpoint,
        addressId ? { addressId } : {},
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.session),
        tap((session) => this.state.setSession(session, 1)),
        catchError((err: unknown) => this.handleSessionError(err, 'Unable to start checkout.')),
        finalize(() => this.state.setLoading(false)),
      );
  }

  public loadSession(sessionId: string): Observable<CheckoutSessionDto> {
    this.state.setLoading(true);
    this.state.setError(null, false);

    return this.http
      .get<ApiSuccessResponse<{ session: CheckoutSessionDto }>>(
        `${this.endpoint}/${encodeURIComponent(sessionId)}`,
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.session),
        tap((session) => this.state.setSession(session)),
        catchError((err: unknown) =>
          this.handleSessionError(err, 'Unable to resume checkout session.'),
        ),
        finalize(() => this.state.setLoading(false)),
      );
  }

  public selectAddress(
    sessionId: string,
    addressId: string,
    advanceStep = true,
  ): Observable<CheckoutSessionDto> {
    this.state.setMutating(true);
    this.state.setError(null, false);

    return this.http
      .patch<ApiSuccessResponse<{ session: CheckoutSessionDto }>>(
        `${this.endpoint}/${encodeURIComponent(sessionId)}/address`,
        { addressId },
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.session),
        tap((session) => {
          this.state.setSession(session, advanceStep ? 2 : 1);
          this.state.setValidation(null);
        }),
        catchError((err: unknown) =>
          this.handleMutationError(err, 'Unable to update delivery address.'),
        ),
        finalize(() => this.state.setMutating(false)),
      );
  }

  public loadShippingMethods(sessionId: string): Observable<ShippingMethodsResponseData> {
    this.state.setMutating(true);

    return this.http
      .get<ApiSuccessResponse<ShippingMethodsResponseData>>(
        `${this.endpoint}/${encodeURIComponent(sessionId)}/shipping-methods`,
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data),
        tap((data) => this.state.setShippingOptions(data.options, data.deliveryNote)),
        catchError((err: unknown) =>
          this.handleMutationError(err, 'Unable to calculate shipping methods.'),
        ),
        finalize(() => this.state.setMutating(false)),
      );
  }

  public selectShippingMethod(
    sessionId: string,
    shippingMethod: ShippingMethodCode,
    advanceStep = true,
  ): Observable<CheckoutSessionDto> {
    this.state.setMutating(true);

    return this.http
      .patch<ApiSuccessResponse<{ session: CheckoutSessionDto }>>(
        `${this.endpoint}/${encodeURIComponent(sessionId)}/shipping`,
        { shippingMethod },
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.session),
        tap((session) => {
          this.state.setSession(session, advanceStep ? 3 : 2);
          this.state.setValidation(null);
        }),
        catchError((err: unknown) =>
          this.handleMutationError(err, 'Selected shipping method is not available.'),
        ),
        finalize(() => this.state.setMutating(false)),
      );
  }

  public validateSession(sessionId: string): Observable<CheckoutValidationResultDto> {
    this.state.setMutating(true);

    return this.http
      .post<ApiSuccessResponse<CheckoutValidationResultDto>>(
        `${this.endpoint}/${encodeURIComponent(sessionId)}/validate`,
        {},
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data),
        tap((validation) => this.state.setValidation(validation)),
        catchError((err: unknown) => this.handleMutationError(err, 'Checkout validation failed.')),
        finalize(() => this.state.setMutating(false)),
      );
  }

  public confirmReview(sessionId: string): Observable<CheckoutSessionDto> {
    this.state.setMutating(true);

    return this.http
      .post<ApiSuccessResponse<{ session: CheckoutSessionDto }>>(
        `${this.endpoint}/${encodeURIComponent(sessionId)}/confirm-review`,
        {},
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.session),
        tap((session) => {
          this.state.setSession(session, 4);
          this.toastService.showToast('Checkout review confirmed. Ready for Module 12 payment.');
        }),
        catchError((err: unknown) =>
          this.handleMutationError(err, 'Resolve checkout issues before proceeding.'),
        ),
        finalize(() => this.state.setMutating(false)),
      );
  }

  public applyCoupon(sessionId: string, code: string): Observable<CheckoutSessionDto | null> {
    if (this.couponPending()) return of(null);
    this.couponPending.set(true);
    this.couponError.set(null);
    this.couponSuccess.set(null);

    return this.http
      .post<ApiSuccessResponse<{ session: CheckoutSessionDto }>>(
        `${this.endpoint}/${encodeURIComponent(sessionId)}/apply-coupon`,
        { code },
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.session),
        tap((session) => {
          this.state.setSession(session, this.state.currentStep());
          this.couponSuccess.set(`Coupon "${code.trim().toUpperCase()}" applied.`);
          this.toastService.showToast(`Coupon "${code.trim().toUpperCase()}" applied to checkout.`);
        }),
        catchError((err: unknown) => {
          const msg =
            (err as { error?: { message?: string } })?.error?.message ??
            'Coupon could not be applied.';
          this.couponError.set(msg);
          this.toastService.showToast(msg);
          return of(null);
        }),
        finalize(() => this.couponPending.set(false)),
      );
  }

  public removeCoupon(sessionId: string, code?: string): Observable<CheckoutSessionDto | null> {
    if (this.couponPending()) return of(null);
    this.couponPending.set(true);
    this.couponError.set(null);
    this.couponSuccess.set(null);

    const url = code
      ? `${this.endpoint}/${encodeURIComponent(sessionId)}/remove-coupon?code=${encodeURIComponent(code)}`
      : `${this.endpoint}/${encodeURIComponent(sessionId)}/remove-coupon`;

    return this.http
      .delete<ApiSuccessResponse<{ session: CheckoutSessionDto }>>(url, { withCredentials: true })
      .pipe(
        map((res) => res.data.session),
        tap((session) => {
          this.state.setSession(session, this.state.currentStep());
          this.toastService.showToast('Coupon removed from checkout.');
        }),
        catchError((err: unknown) => {
          const msg =
            (err as { error?: { message?: string } })?.error?.message ?? 'Unable to remove coupon.';
          this.couponError.set(msg);
          return of(null);
        }),
        finalize(() => this.couponPending.set(false)),
      );
  }

  public reset(): void {
    this.state.reset();
  }

  private handleSessionError(err: unknown, fallback: string): Observable<never> {
    const expired = err instanceof HttpErrorResponse && err.status === 410;
    const msg = this.extractError(err, fallback);
    this.state.setError(msg, expired);
    return throwError(() => err);
  }

  private handleMutationError(err: unknown, fallback: string): Observable<never> {
    const expired = err instanceof HttpErrorResponse && err.status === 410;
    const msg = this.extractError(err, fallback);
    if (expired) {
      this.state.setError(msg, true);
    } else {
      this.toastService.showToast(msg);
    }
    return throwError(() => err);
  }

  private extractError(err: unknown, fallback: string): string {
    if (err instanceof HttpErrorResponse) {
      const body = err.error as Partial<ApiErrorResponse> | undefined;
      if (body?.message) {
        return body.message;
      }
    }
    return fallback;
  }
}
