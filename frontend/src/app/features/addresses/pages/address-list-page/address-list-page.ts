import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, type OnInit, signal } from '@angular/core';
import type { ApiErrorResponse } from '../../../../core/models/api-response.model';
import { SeoService } from '../../../../core/services/seo.service';
import { AccountShell } from '../../../account/components/account-shell/account-shell';
import { AddressCard } from '../../components/address-card/address-card';
import { AddressForm } from '../../components/address-form/address-form';
import type { CustomerAddress, SaveAddressPayload } from '../../models/address.models';
import { AddressService } from '../../services/address.service';

@Component({
  selector: 'app-address-list-page',
  standalone: true,
  imports: [AccountShell, AddressCard, AddressForm],
  templateUrl: './address-list-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AddressListPage implements OnInit {
  protected readonly addressService = inject(AddressService);
  private readonly seoService = inject(SeoService);

  protected readonly formOpen = signal<boolean>(false);
  protected readonly editingAddress = signal<CustomerAddress | null>(null);
  protected readonly formServerError = signal<string | null>(null);
  protected readonly pendingDeleteTarget = signal<CustomerAddress | null>(null);

  public ngOnInit(): void {
    this.seoService.updateMetadata({
      title: 'Saved Addresses | Aurelia Commerce',
      description: 'Manage your delivery addresses and default shipping address.',
      canonicalPath: '/account/addresses',
      robots: 'noindex, nofollow',
    });

    this.addressService.loadAddresses().subscribe({ error: () => undefined });
  }

  protected openCreateForm(): void {
    this.editingAddress.set(null);
    this.formServerError.set(null);
    this.formOpen.set(true);
  }

  protected openEditForm(address: CustomerAddress): void {
    this.editingAddress.set(address);
    this.formServerError.set(null);
    this.formOpen.set(true);
  }

  protected closeForm(): void {
    this.formOpen.set(false);
    this.editingAddress.set(null);
    this.formServerError.set(null);
  }

  protected onSaveForm(payload: SaveAddressPayload): void {
    this.formServerError.set(null);
    const editing = this.editingAddress();

    const obs$ = editing
      ? this.addressService.updateAddress(editing.id, payload)
      : this.addressService.createAddress(payload);

    obs$.subscribe({
      next: () => {
        this.closeForm();
      },
      error: (err: unknown) => {
        this.formServerError.set(this.extractValidationError(err));
      },
    });
  }

  protected onSetDefault(address: CustomerAddress): void {
    this.addressService.setDefaultAddress(address.id).subscribe();
  }

  protected onConfirmDelete(): void {
    const target = this.pendingDeleteTarget();
    if (!target) {
      return;
    }
    this.addressService.deleteAddress(target.id).subscribe(() => {
      this.pendingDeleteTarget.set(null);
    });
  }

  protected retryLoad(): void {
    this.addressService.loadAddresses().subscribe({ error: () => undefined });
  }

  private extractValidationError(err: unknown): string {
    if (err instanceof HttpErrorResponse) {
      const body = err.error as Partial<ApiErrorResponse> | undefined;
      if (body?.errors && body.errors.length > 0 && body.errors[0]?.message) {
        return body.errors[0].message;
      }
      if (body?.message) {
        return body.message;
      }
    }
    return 'Unable to save address. Please check the form fields.';
  }
}
