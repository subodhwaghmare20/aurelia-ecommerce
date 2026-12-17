import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, effect, inject, input, output } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import type { PublicUser, UserGender } from '../../../../core/models/auth.model';
import { ACCOUNT_COUNTRY_CODES, type ProfileUpdatePayload } from '../../models/account.models';

@Component({
  selector: 'app-profile-form',
  standalone: true,
  imports: [ReactiveFormsModule, DatePipe],
  templateUrl: './profile-form.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfileForm {
  private readonly fb = inject(FormBuilder);

  public readonly user = input.required<PublicUser>();
  public readonly saving = input<boolean>(false);
  public readonly serverError = input<string | null>(null);
  public readonly successMessage = input<string | null>(null);
  public readonly verificationNotice = input<string | null>(null);

  public readonly saved = output<ProfileUpdatePayload>();

  protected readonly countryCodes = ACCOUNT_COUNTRY_CODES;

  protected readonly form = this.fb.nonNullable.group({
    firstName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(80)]],
    lastName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(80)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(254)]],
    countryCode: ['+91', [Validators.required]],
    mobileDigits: ['', [Validators.required, Validators.pattern(/^\d{8,13}$/)]],
    dateOfBirth: [''],
    gender: ['' as '' | UserGender],
  });

  constructor() {
    effect(() => {
      const u = this.user();
      const { code, digits } = this.splitPhoneNumber(u.mobileNumber);
      this.form.reset(
        {
          firstName: u.firstName,
          lastName: u.lastName,
          email: u.email,
          countryCode: code,
          mobileDigits: digits,
          dateOfBirth: u.dateOfBirth ?? '',
          gender: u.gender ?? '',
        },
        { emitEvent: false },
      );
      this.form.markAsPristine();
    });
  }

  protected get hasMobileLengthError(): boolean {
    const code = this.form.controls.countryCode.value;
    const digits = this.form.controls.mobileDigits.value.trim();
    if (!digits || !/^\d+$/.test(digits)) {
      return false;
    }
    const cfg = this.countryCodes.find((c) => c.code === code);
    if (!cfg) {
      return digits.length < 8 || digits.length > 13;
    }
    return digits.length < cfg.minDigits || digits.length > cfg.maxDigits;
  }

  protected onSubmit(): void {
    if (this.form.invalid || this.hasMobileLengthError || this.saving() || this.form.pristine) {
      this.form.markAllAsTouched();
      return;
    }

    const raw = this.form.getRawValue();
    const u = this.user();
    const fullMobile = `${raw.countryCode}${raw.mobileDigits.trim()}`;

    const payload: {
      firstName?: string;
      lastName?: string;
      email?: string;
      mobileNumber?: string;
      dateOfBirth?: string | null;
      gender?: UserGender | null;
    } = {};

    const first = raw.firstName.trim();
    const last = raw.lastName.trim();
    const email = raw.email.trim().toLowerCase();
    const dob = raw.dateOfBirth ? raw.dateOfBirth : null;
    const gender = raw.gender ? (raw.gender as UserGender) : null;

    if (first !== u.firstName) payload.firstName = first;
    if (last !== u.lastName) payload.lastName = last;
    if (email !== u.email) payload.email = email;
    if (fullMobile !== u.mobileNumber) payload.mobileNumber = fullMobile;
    if (dob !== u.dateOfBirth) payload.dateOfBirth = dob;
    if (gender !== u.gender) payload.gender = gender;

    if (Object.keys(payload).length === 0) {
      this.form.markAsPristine();
      return;
    }

    this.saved.emit(payload);
  }

  private splitPhoneNumber(rawMobile: string): { code: string; digits: string } {
    const cleaned = rawMobile.trim().replace(/[\s\-()]/g, '');
    for (const cfg of this.countryCodes) {
      if (cleaned.startsWith(cfg.code)) {
        return { code: cfg.code, digits: cleaned.slice(cfg.code.length) };
      }
    }
    return { code: '+91', digits: cleaned.replace(/^\+/, '') };
  }
}
