import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import type { RegisterRequest } from '../../../../core/models/auth.model';
import {
  fieldsMatchValidator,
  mobileNumberValidator,
  strongPasswordValidator,
} from '../../validators/auth-form.validators';
import { PasswordInput } from '../password-input/password-input';

@Component({
  selector: 'app-register-form',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, PasswordInput],
  templateUrl: './register-form.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RegisterForm {
  private readonly fb = inject(FormBuilder);

  public readonly submitting = input<boolean>(false);
  public readonly serverError = input<string | null>(null);
  public readonly submitted = output<RegisterRequest>();

  protected readonly form = this.fb.nonNullable.group(
    {
      firstName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(80)]],
      lastName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(80)]],
      email: ['', [Validators.required, Validators.email, Validators.maxLength(254)]],
      mobileNumber: ['', [Validators.required, mobileNumberValidator()]],
      password: ['', [Validators.required, strongPasswordValidator(), Validators.maxLength(128)]],
      confirmPassword: ['', [Validators.required]],
      acceptedTerms: [false, [Validators.requiredTrue]],
    },
    { validators: fieldsMatchValidator('password', 'confirmPassword') },
  );

  protected get hasPasswordMismatch(): boolean {
    return (
      this.form.hasError('passwordMismatch') &&
      (this.form.controls.confirmPassword.touched || this.form.controls.confirmPassword.dirty)
    );
  }

  protected onSubmit(): void {
    if (this.form.invalid || this.submitting()) {
      this.form.markAllAsTouched();
      return;
    }

    const raw = this.form.getRawValue();
    this.submitted.emit({
      firstName: raw.firstName.trim(),
      lastName: raw.lastName.trim(),
      email: raw.email.trim().toLowerCase(),
      mobileNumber: raw.mobileNumber.trim(),
      password: raw.password,
      confirmPassword: raw.confirmPassword,
      acceptedTerms: raw.acceptedTerms,
    });
  }
}
