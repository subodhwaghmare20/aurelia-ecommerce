import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import type { AddressType, CustomerAddress, SaveAddressPayload } from '../../models/address.models';

export const COUNTRY_OPTIONS: readonly {
  readonly code: string;
  readonly name: string;
  readonly hint: string;
}[] = [
  { code: 'IN', name: 'India', hint: '6-digit PIN (e.g. 560001)' },
  { code: 'US', name: 'United States', hint: '5-digit ZIP (e.g. 94107)' },
  { code: 'GB', name: 'United Kingdom', hint: 'UK postcode (e.g. SW1A 1AA)' },
  { code: 'CA', name: 'Canada', hint: 'Postal code (e.g. M5V 2T6)' },
  { code: 'AU', name: 'Australia', hint: '4-digit postcode (e.g. 2000)' },
  { code: 'SG', name: 'Singapore', hint: '6-digit code (e.g. 018956)' },
  { code: 'AE', name: 'United Arab Emirates', hint: 'Alphanumeric code' },
];

@Component({
  selector: 'app-address-form',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './address-form.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AddressForm {
  private readonly fb = inject(FormBuilder);

  public readonly initialAddress = input<CustomerAddress | null>(null);
  public readonly submitting = input<boolean>(false);
  public readonly serverError = input<string | null>(null);

  public readonly submitted = output<SaveAddressPayload>();
  public readonly cancelled = output<void>();

  protected readonly countries = COUNTRY_OPTIONS;
  protected readonly addressTypes: readonly AddressType[] = ['home', 'work', 'other'];
  protected readonly selectedCountryHint = signal<string>(COUNTRY_OPTIONS[0]!.hint);

  protected readonly form = this.fb.nonNullable.group({
    fullName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(100)]],
    mobile: ['', [Validators.required, Validators.pattern(/^\+?[1-9]\d{7,14}$/)]],
    alternateMobile: ['', [Validators.pattern(/^$|^\+?[1-9]\d{7,14}$/)]],
    addressLine1: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(150)]],
    addressLine2: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(150)]],
    landmark: ['', [Validators.maxLength(150)]],
    city: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(100)]],
    state: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(100)]],
    country: ['IN', [Validators.required]],
    postalCode: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(16)]],
    addressType: ['home' as AddressType, [Validators.required]],
    isDefault: [false],
  });

  constructor() {
    effect(() => {
      const addr = this.initialAddress();
      if (addr) {
        this.form.reset({
          fullName: addr.fullName,
          mobile: addr.mobile,
          alternateMobile: addr.alternateMobile ?? '',
          addressLine1: addr.addressLine1,
          addressLine2: addr.addressLine2,
          landmark: addr.landmark ?? '',
          city: addr.city,
          state: addr.state,
          country: addr.country,
          postalCode: addr.postalCode,
          addressType: addr.addressType,
          isDefault: addr.isDefault,
        });
      } else {
        this.form.reset({
          fullName: '',
          mobile: '',
          alternateMobile: '',
          addressLine1: '',
          addressLine2: '',
          landmark: '',
          city: '',
          state: '',
          country: 'IN',
          postalCode: '',
          addressType: 'home',
          isDefault: false,
        });
      }
      this.updatePostalHint(this.form.controls.country.value);
    });
  }

  protected onCountryChange(): void {
    this.updatePostalHint(this.form.controls.country.value);
  }

  protected onSubmit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const raw = this.form.getRawValue();
    this.submitted.emit({
      fullName: raw.fullName.trim(),
      mobile: raw.mobile.trim(),
      alternateMobile: raw.alternateMobile.trim() || null,
      addressLine1: raw.addressLine1.trim(),
      addressLine2: raw.addressLine2.trim(),
      landmark: raw.landmark.trim() || null,
      city: raw.city.trim(),
      state: raw.state.trim(),
      country: raw.country.trim().toUpperCase(),
      postalCode: raw.postalCode.trim().toUpperCase(),
      addressType: raw.addressType,
      isDefault: raw.isDefault,
    });
  }

  private updatePostalHint(code: string): void {
    const match = COUNTRY_OPTIONS.find((c) => c.code === code.toUpperCase());
    this.selectedCountryHint.set(match?.hint ?? 'Alphanumeric postal code');
  }
}
