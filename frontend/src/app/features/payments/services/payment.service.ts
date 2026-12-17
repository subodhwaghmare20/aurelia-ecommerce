import { DOCUMENT } from '@angular/common';
import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, finalize, map, of, tap, throwError, type Observable } from 'rxjs';
import { API_CONFIG } from '../../../core/config/api.config';
import type { ApiErrorResponse, ApiSuccessResponse } from '../../../core/models/api-response.model';
import { PlatformService } from '../../../core/services/platform.service';
import { StorefrontPreviewService } from '../../../core/services/storefront-preview.service';
import type {
  PaymentHistoryResponseData,
  PaymentInitiationResponseDto,
  PublicPaymentDto,
  RazorpayCheckoutConstructor,
  RazorpayFailureCallbackPayload,
  RazorpaySuccessCallbackPayload,
  VerifyPaymentPayload,
} from '../models/payment.models';
import { PaymentStateService } from './payment-state.service';

const RAZORPAY_CHECKOUT_SCRIPT_URL = 'https://checkout.razorpay.com/v1/checkout.js';

@Injectable({ providedIn: 'root' })
export class PaymentService {
  private readonly http = inject(HttpClient);
  private readonly apiConfig = inject(API_CONFIG);
  private readonly platformService = inject(PlatformService);
  private readonly document = inject(DOCUMENT);
  private readonly toastService = inject(StorefrontPreviewService);
  private readonly state = inject(PaymentStateService);

  private readonly paymentsEndpoint = `${this.apiConfig.baseUrl}/payments`;
  private readonly historyEndpoint = `${this.apiConfig.baseUrl}/users/me/payments`;

  private scriptLoadPromise: Promise<boolean> | null = null;

  public readonly initiation = this.state.initiation;
  public readonly currentPayment = this.state.currentPayment;
  public readonly historyItems = this.state.historyItems;
  public readonly historyPagination = this.state.historyPagination;
  public readonly isLoading = this.state.isLoading;
  public readonly isProcessing = this.state.isProcessing;
  public readonly errorMessage = this.state.errorMessage;

  public initiatePayment(checkoutSessionId: string): Observable<PaymentInitiationResponseDto> {
    this.state.setLoading(true);
    this.state.setError(null);

    return this.http
      .post<ApiSuccessResponse<PaymentInitiationResponseDto>>(
        `${this.paymentsEndpoint}/initiate`,
        { checkoutSessionId, currency: 'INR' },
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data),
        tap((data) => this.state.setInitiation(data)),
        catchError((err: unknown) => {
          const msg = this.extractError(err, 'Unable to initialize payment gateway session.');
          this.state.setError(msg);
          return throwError(() => err);
        }),
        finalize(() => this.state.setLoading(false)),
      );
  }

  public verifyPayment(payload: VerifyPaymentPayload): Observable<PublicPaymentDto> {
    this.state.setProcessing(true);
    this.state.setError(null);

    return this.http
      .post<ApiSuccessResponse<{ payment: PublicPaymentDto }>>(
        `${this.paymentsEndpoint}/verify`,
        payload,
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.payment),
        tap((payment) => {
          this.state.setCurrentPayment(payment);
          this.toastService.showToast('Payment verified by server successfully.');
        }),
        catchError((err: unknown) => {
          const msg = this.extractError(err, 'Payment verification failed.');
          this.state.setError(msg);
          return throwError(() => err);
        }),
        finalize(() => this.state.setProcessing(false)),
      );
  }

  public getPayment(paymentId: string): Observable<PublicPaymentDto> {
    this.state.setLoading(true);
    this.state.setError(null);

    return this.http
      .get<ApiSuccessResponse<{ payment: PublicPaymentDto }>>(
        `${this.paymentsEndpoint}/${encodeURIComponent(paymentId)}`,
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.payment),
        tap((payment) => this.state.setCurrentPayment(payment)),
        catchError((err: unknown) => {
          const msg = this.extractError(err, 'Unable to load payment details.');
          this.state.setError(msg);
          return throwError(() => err);
        }),
        finalize(() => this.state.setLoading(false)),
      );
  }

  public markCancelled(paymentId: string, reason?: string): Observable<PublicPaymentDto | null> {
    return this.http
      .post<ApiSuccessResponse<{ payment: PublicPaymentDto }>>(
        `${this.paymentsEndpoint}/${encodeURIComponent(paymentId)}/cancel`,
        reason ? { reason } : {},
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.payment),
        tap((payment) => {
          this.state.setCurrentPayment(payment);
          this.toastService.showToast('Payment modal closed. You can retry whenever ready.');
        }),
        catchError(() => of(null)),
      );
  }

  public markFailed(
    paymentId: string,
    reason?: string,
    code?: string,
  ): Observable<PublicPaymentDto | null> {
    return this.http
      .post<ApiSuccessResponse<{ payment: PublicPaymentDto }>>(
        `${this.paymentsEndpoint}/${encodeURIComponent(paymentId)}/fail`,
        { reason, code },
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.payment),
        tap((payment) => {
          this.state.setCurrentPayment(payment);
          this.toastService.showToast(payment.failureReason ?? 'Payment attempt failed.');
        }),
        catchError(() => of(null)),
      );
  }

  public retryPayment(paymentId: string): Observable<PaymentInitiationResponseDto> {
    this.state.setProcessing(true);
    this.state.setError(null);

    return this.http
      .post<ApiSuccessResponse<PaymentInitiationResponseDto>>(
        `${this.paymentsEndpoint}/${encodeURIComponent(paymentId)}/retry`,
        {},
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data),
        tap((data) => this.state.setInitiation(data)),
        catchError((err: unknown) => {
          const msg = this.extractError(err, 'Unable to create a retry payment attempt.');
          this.state.setError(msg);
          return throwError(() => err);
        }),
        finalize(() => this.state.setProcessing(false)),
      );
  }

  public loadPaymentHistory(page = 1, limit = 10): Observable<PaymentHistoryResponseData> {
    this.state.setLoading(true);
    this.state.setError(null);
    const params = new HttpParams().set('page', String(page)).set('limit', String(limit));

    return this.http
      .get<ApiSuccessResponse<PaymentHistoryResponseData>>(this.historyEndpoint, {
        params,
        withCredentials: true,
      })
      .pipe(
        map((res) => res.data),
        tap((data) => this.state.setHistory(data.items, data.pagination)),
        catchError((err: unknown) => {
          const msg = this.extractError(err, 'Unable to load payment history.');
          this.state.setError(msg);
          return throwError(() => err);
        }),
        finalize(() => this.state.setLoading(false)),
      );
  }

  public loadRazorpayCheckoutScript(): Promise<boolean> {
    if (!this.platformService.isBrowser) {
      return Promise.resolve(false);
    }

    const win = this.platformService.getWindow() as
      (Window & { Razorpay?: RazorpayCheckoutConstructor }) | null;
    if (win?.Razorpay) {
      return Promise.resolve(true);
    }

    if (this.scriptLoadPromise) {
      return this.scriptLoadPromise;
    }

    this.scriptLoadPromise = new Promise<boolean>((resolve) => {
      const script = this.document.createElement('script');
      script.src = RAZORPAY_CHECKOUT_SCRIPT_URL;
      script.async = true;
      script.onload = () => resolve(true);
      script.onerror = () => {
        this.scriptLoadPromise = null;
        resolve(false);
      };
      this.document.body.appendChild(script);
    });

    return this.scriptLoadPromise;
  }

  public async openRazorpayCheckout(
    initData: PaymentInitiationResponseDto,
    callbacks: {
      readonly onVerified: (payment: PublicPaymentDto) => void;
      readonly onFailureOrCancel: (payment: PublicPaymentDto | null) => void;
    },
  ): Promise<void> {
    const loaded = await this.loadRazorpayCheckoutScript();
    const win = this.platformService.getWindow() as
      (Window & { Razorpay?: RazorpayCheckoutConstructor }) | null;

    if (!loaded || !win?.Razorpay) {
      this.state.setError('Unable to load Razorpay Checkout script. Please check your connection.');
      callbacks.onFailureOrCancel(null);
      return;
    }

    const { payment, checkoutOptions } = initData;
    let settledOrHandled = false;

    const rzp = new win.Razorpay({
      key: checkoutOptions.keyId,
      amount: checkoutOptions.amountMinor,
      currency: checkoutOptions.currency,
      name: checkoutOptions.businessName,
      description: checkoutOptions.description,
      order_id: checkoutOptions.providerOrderId,
      prefill: checkoutOptions.prefill,
      retry: { enabled: false },
      handler: (response: RazorpaySuccessCallbackPayload) => {
        settledOrHandled = true;
        this.verifyPayment({
          paymentId: payment.id,
          providerOrderId: response.razorpay_order_id,
          providerPaymentId: response.razorpay_payment_id,
          signature: response.razorpay_signature,
        }).subscribe({
          next: (verified) => callbacks.onVerified(verified),
          error: () => callbacks.onFailureOrCancel(this.state.currentPayment()),
        });
      },
      modal: {
        ondismiss: () => {
          if (settledOrHandled) {
            return;
          }
          settledOrHandled = true;
          this.markCancelled(payment.id, 'Customer closed Razorpay Checkout modal.').subscribe({
            next: (updated) => callbacks.onFailureOrCancel(updated),
          });
        },
      },
    });

    rzp.on('payment.failed', (failure: RazorpayFailureCallbackPayload) => {
      if (settledOrHandled) {
        return;
      }
      settledOrHandled = true;
      this.markFailed(
        payment.id,
        failure.error?.description ?? 'Gateway payment failed.',
        failure.error?.code,
      ).subscribe({
        next: (updated) => callbacks.onFailureOrCancel(updated),
      });
    });

    rzp.open();
  }

  public reset(): void {
    this.state.resetActive();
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
