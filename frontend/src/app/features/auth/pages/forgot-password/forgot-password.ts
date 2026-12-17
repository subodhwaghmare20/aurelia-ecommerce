import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, type OnInit, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import type { ApiErrorResponse } from '../../../../core/models/api-response.model';
import { AuthService } from '../../../../core/services/auth.service';
import { SeoService } from '../../../../core/services/seo.service';
import { AuthLayout } from '../../components/auth-layout/auth-layout';

@Component({
  selector: 'app-forgot-password-page',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, AuthLayout],
  templateUrl: './forgot-password.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ForgotPasswordPage implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly authService = inject(AuthService);
  private readonly seoService = inject(SeoService);

  protected readonly submitting = signal(false);
  protected readonly submittedMessage = signal<string | null>(null);
  protected readonly serverError = signal<string | null>(null);

  protected readonly form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email, Validators.maxLength(254)]],
  });

  public ngOnInit(): void {
    this.seoService.updateMetadata({
      title: 'Forgot Password | Aurelia Commerce',
      description: 'Request a password reset link for your Aurelia Commerce account.',
      canonicalPath: '/forgot-password',
      robots: 'noindex, nofollow',
    });
  }

  protected onSubmit(): void {
    if (this.form.invalid || this.submitting()) {
      this.form.markAllAsTouched();
      return;
    }

    this.submitting.set(true);
    this.serverError.set(null);
    const email = this.form.controls.email.value.trim().toLowerCase();

    this.authService.forgotPassword({ email }).subscribe({
      next: (res) => {
        this.submitting.set(false);
        this.submittedMessage.set(
          res.message ||
            'If an account exists for that email address, a password reset link has been sent.',
        );
      },
      error: (err: unknown) => {
        this.submitting.set(false);
        if (err instanceof HttpErrorResponse) {
          const body = err.error as Partial<ApiErrorResponse> | undefined;
          this.serverError.set(body?.message || 'Unable to process request.');
          return;
        }
        this.serverError.set('Unable to process password reset request.');
      },
    });
  }
}
