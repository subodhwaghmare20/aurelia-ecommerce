import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, type OnInit, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import type { ApiErrorResponse } from '../../../../core/models/api-response.model';
import { AuthService } from '../../../../core/services/auth.service';
import { SeoService } from '../../../../core/services/seo.service';
import { AuthLayout } from '../../components/auth-layout/auth-layout';
import { PasswordInput } from '../../components/password-input/password-input';
import {
  fieldsMatchValidator,
  strongPasswordValidator,
} from '../../validators/auth-form.validators';

@Component({
  selector: 'app-reset-password-page',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, AuthLayout, PasswordInput],
  templateUrl: './reset-password.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ResetPasswordPage implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly authService = inject(AuthService);
  private readonly seoService = inject(SeoService);

  protected readonly submitting = signal(false);
  protected readonly resetSuccess = signal(false);
  protected readonly serverError = signal<string | null>(null);
  protected readonly hasTokenInUrl = signal(false);

  protected readonly form = this.fb.nonNullable.group(
    {
      token: ['', [Validators.required, Validators.minLength(16)]],
      newPassword: [
        '',
        [Validators.required, strongPasswordValidator(), Validators.maxLength(128)],
      ],
      confirmNewPassword: ['', [Validators.required]],
    },
    { validators: fieldsMatchValidator('newPassword', 'confirmNewPassword') },
  );

  public ngOnInit(): void {
    this.seoService.updateMetadata({
      title: 'Set New Password | Aurelia Commerce',
      description: 'Choose a new password for your Aurelia Commerce account.',
      canonicalPath: '/reset-password',
      robots: 'noindex, nofollow',
    });

    const queryToken = this.route.snapshot.queryParamMap.get('token')?.trim() ?? '';
    if (queryToken) {
      this.hasTokenInUrl.set(true);
      this.form.controls.token.setValue(queryToken);
    }
  }

  protected get hasPasswordMismatch(): boolean {
    return (
      this.form.hasError('passwordMismatch') &&
      (this.form.controls.confirmNewPassword.touched || this.form.controls.confirmNewPassword.dirty)
    );
  }

  protected onSubmit(): void {
    if (this.form.invalid || this.submitting()) {
      this.form.markAllAsTouched();
      return;
    }

    this.submitting.set(true);
    this.serverError.set(null);
    const raw = this.form.getRawValue();

    this.authService
      .resetPassword({
        token: raw.token.trim(),
        newPassword: raw.newPassword,
        confirmNewPassword: raw.confirmNewPassword,
      })
      .subscribe({
        next: () => {
          this.submitting.set(false);
          this.resetSuccess.set(true);
        },
        error: (err: unknown) => {
          this.submitting.set(false);
          if (err instanceof HttpErrorResponse) {
            const body = err.error as Partial<ApiErrorResponse> | undefined;
            this.serverError.set(body?.message || 'Password reset token is invalid or expired.');
            return;
          }
          this.serverError.set('Unable to reset password. Please request a new reset link.');
        },
      });
  }
}
