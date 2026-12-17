import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { catchError, finalize, map, of, tap, throwError, type Observable } from 'rxjs';
import { API_CONFIG } from '../../../core/config/api.config';
import type { ApiErrorResponse, ApiSuccessResponse } from '../../../core/models/api-response.model';
import { StorefrontPreviewService } from '../../../core/services/storefront-preview.service';
import type {
  AddressListResponseData,
  CustomerAddress,
  SaveAddressPayload,
} from '../models/address.models';

@Injectable({ providedIn: 'root' })
export class AddressService {
  private readonly http = inject(HttpClient);
  private readonly apiConfig = inject(API_CONFIG);
  private readonly toastService = inject(StorefrontPreviewService);

  private readonly endpoint = `${this.apiConfig.baseUrl}/users/me/addresses`;

  private readonly addressesSignal = signal<readonly CustomerAddress[]>([]);
  private readonly maxAllowedSignal = signal<number>(15);
  private readonly loadingSignal = signal<boolean>(false);
  private readonly savingSignal = signal<boolean>(false);
  private readonly errorSignal = signal<string | null>(null);

  public readonly addresses = this.addressesSignal.asReadonly();
  public readonly maxAllowed = this.maxAllowedSignal.asReadonly();
  public readonly isLoading = this.loadingSignal.asReadonly();
  public readonly isSaving = this.savingSignal.asReadonly();
  public readonly errorMessage = this.errorSignal.asReadonly();
  public readonly defaultAddress = computed(
    () => this.addressesSignal().find((a) => a.isDefault) ?? this.addressesSignal()[0] ?? null,
  );

  public loadAddresses(): Observable<AddressListResponseData> {
    this.loadingSignal.set(true);
    this.errorSignal.set(null);

    return this.http
      .get<ApiSuccessResponse<AddressListResponseData>>(this.endpoint, {
        withCredentials: true,
      })
      .pipe(
        map((res) => res.data),
        tap((data) => {
          this.addressesSignal.set(data.addresses);
          this.maxAllowedSignal.set(data.maxAllowed);
        }),
        catchError((err: unknown) => {
          const msg = this.extractErrorMessage(err, 'Unable to load saved addresses right now.');
          this.errorSignal.set(msg);
          return throwError(() => err);
        }),
        finalize(() => this.loadingSignal.set(false)),
      );
  }

  public createAddress(payload: SaveAddressPayload): Observable<CustomerAddress> {
    this.savingSignal.set(true);
    return this.http
      .post<ApiSuccessResponse<{ address: CustomerAddress }>>(this.endpoint, payload, {
        withCredentials: true,
      })
      .pipe(
        map((res) => res.data.address),
        tap((created) => {
          this.upsertAddressInSignal(created);
          this.toastService.showToast('New delivery address saved.');
        }),
        finalize(() => this.savingSignal.set(false)),
      );
  }

  public updateAddress(
    addressId: string,
    payload: Partial<SaveAddressPayload>,
  ): Observable<CustomerAddress> {
    this.savingSignal.set(true);
    return this.http
      .patch<ApiSuccessResponse<{ address: CustomerAddress }>>(
        `${this.endpoint}/${encodeURIComponent(addressId)}`,
        payload,
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.address),
        tap((updated) => {
          this.upsertAddressInSignal(updated);
          this.toastService.showToast('Address updated successfully.');
        }),
        finalize(() => this.savingSignal.set(false)),
      );
  }

  public setDefaultAddress(addressId: string): Observable<CustomerAddress | null> {
    this.savingSignal.set(true);
    return this.http
      .patch<ApiSuccessResponse<{ address: CustomerAddress }>>(
        `${this.endpoint}/${encodeURIComponent(addressId)}/default`,
        {},
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.address),
        tap((updated) => {
          this.upsertAddressInSignal(updated);
          this.toastService.showToast('Default delivery address updated.');
        }),
        catchError((err: unknown) => {
          this.toastService.showToast(
            this.extractErrorMessage(err, 'Unable to update default address.'),
          );
          return of(null);
        }),
        finalize(() => this.savingSignal.set(false)),
      );
  }

  public deleteAddress(addressId: string): Observable<boolean> {
    this.savingSignal.set(true);
    return this.http
      .delete<ApiSuccessResponse<{ deleted: boolean; promotedDefaultId: string | null }>>(
        `${this.endpoint}/${encodeURIComponent(addressId)}`,
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data),
        tap((res) => {
          this.addressesSignal.update((list) =>
            list
              .filter((a) => a.id !== addressId)
              .map((a) => ({
                ...a,
                isDefault: res.promotedDefaultId ? a.id === res.promotedDefaultId : a.isDefault,
              })),
          );
          this.toastService.showToast('Saved address removed.');
        }),
        map(() => true),
        catchError((err: unknown) => {
          this.toastService.showToast(
            this.extractErrorMessage(err, 'Unable to remove saved address.'),
          );
          return of(false);
        }),
        finalize(() => this.savingSignal.set(false)),
      );
  }

  public resetState(): void {
    this.addressesSignal.set([]);
    this.errorSignal.set(null);
  }

  private upsertAddressInSignal(addr: CustomerAddress): void {
    this.addressesSignal.update((list) => {
      const normalizedList = addr.isDefault
        ? list.map((item) => ({ ...item, isDefault: item.id === addr.id }))
        : [...list];

      const idx = normalizedList.findIndex((item) => item.id === addr.id);
      if (idx >= 0) {
        normalizedList[idx] = addr;
      } else {
        normalizedList.unshift(addr);
      }

      return normalizedList.sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
    });
  }

  private extractErrorMessage(err: unknown, fallback: string): string {
    if (err instanceof HttpErrorResponse) {
      const body = err.error as Partial<ApiErrorResponse> | undefined;
      if (body?.errors && body.errors.length > 0 && body.errors[0]?.message) {
        return body.errors[0].message;
      }
      if (body?.message) {
        return body.message;
      }
    }
    return fallback;
  }
}
