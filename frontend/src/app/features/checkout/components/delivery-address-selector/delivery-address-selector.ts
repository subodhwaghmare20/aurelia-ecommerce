import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  type OnInit,
  output,
  signal,
} from '@angular/core';
import type { ApiErrorResponse } from '../../../../core/models/api-response.model';
import { AddressCard } from '../../../addresses/components/address-card/address-card';
import { AddressForm } from '../../../addresses/components/address-form/address-form';
import type { CustomerAddress, SaveAddressPayload } from '../../../addresses/models/address.models';
import { AddressService } from '../../../addresses/services/address.service';

@Component({
  selector: 'app-delivery-address-selector',
  standalone: true,
  imports: [AddressCard, AddressForm],
  templateUrl: './delivery-address-selector.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeliveryAddressSelector implements OnInit {
  protected readonly addressService = inject(AddressService);

  public readonly selectedAddressId = input<string | null>(null);
  public readonly submitting = input<boolean>(false);

  public readonly addressConfirmed = output<string>();

  protected readonly localSelectedId = signal<string | null>(null);
  protected readonly formOpen = signal<boolean>(false);
  protected readonly editingAddress = signal<CustomerAddress | null>(null);
  protected readonly formError = signal<string | null>(null);

  constructor() {
    effect(() => {
      const fromSession = this.selectedAddressId();
      if (fromSession) {
        this.localSelectedId.set(fromSession);
        return;
      }
      const fallbackDefault = this.addressService.defaultAddress();
      if (!this.localSelectedId() && fallbackDefault) {
        this.localSelectedId.set(fallbackDefault.id);
      }
    });
  }

  public ngOnInit(): void {
    this.addressService.loadAddresses().subscribe({
      next: (data) => {
        if (!this.localSelectedId() && data.addresses.length > 0) {
          const def = data.addresses.find((a) => a.isDefault) ?? data.addresses[0];
          if (def) {
            this.localSelectedId.set(def.id);
          }
        }
      },
      error: () => undefined,
    });
  }

  protected openCreateForm(): void {
    this.editingAddress.set(null);
    this.formError.set(null);
    this.formOpen.set(true);
  }

  protected openEditForm(addr: CustomerAddress): void {
    this.editingAddress.set(addr);
    this.formError.set(null);
    this.formOpen.set(true);
  }

  protected closeForm(): void {
    this.formOpen.set(false);
    this.editingAddress.set(null);
    this.formError.set(null);
  }

  protected onSaveAddress(payload: SaveAddressPayload): void {
    this.formError.set(null);
    const editing = this.editingAddress();
    const obs$ = editing
      ? this.addressService.updateAddress(editing.id, payload)
      : this.addressService.createAddress(payload);

    obs$.subscribe({
      next: (saved) => {
        this.localSelectedId.set(saved.id);
        this.closeForm();
      },
      error: (err: unknown) => {
        if (err instanceof HttpErrorResponse) {
          const body = err.error as Partial<ApiErrorResponse> | undefined;
          this.formError.set(
            body?.errors?.[0]?.message ?? body?.message ?? 'Invalid address data.',
          );
        } else {
          this.formError.set('Unable to save address.');
        }
      },
    });
  }

  protected onSetDefault(addr: CustomerAddress): void {
    this.addressService.setDefaultAddress(addr.id).subscribe((updated) => {
      if (updated) {
        this.localSelectedId.set(updated.id);
      }
    });
  }

  protected onDeleteAddress(addr: CustomerAddress): void {
    this.addressService.deleteAddress(addr.id).subscribe((ok) => {
      if (ok && this.localSelectedId() === addr.id) {
        this.localSelectedId.set(this.addressService.defaultAddress()?.id ?? null);
      }
    });
  }

  protected onContinue(): void {
    const chosenId = this.localSelectedId();
    if (!chosenId) {
      return;
    }
    this.addressConfirmed.emit(chosenId);
  }
}
