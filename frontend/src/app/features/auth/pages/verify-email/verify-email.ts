import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  inject,
  type OnInit,
  signal,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import type { ApiErrorResponse } from '../../../../core/models/api-response.model';
import { AuthService } from '../../../../core/services/auth.service';
import { SeoService } from '../../../../core/services/seo.service';
import { AuthLayout } from '../../components/auth-layout/auth-layout';

@Component({
  selector: 'app-verify-email-page',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, AuthLayout],
  templateUrl: './verify-email.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VerifyEmailPage implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly authService = inject(AuthService);
  private readonly seoService = inject(SeoService);

  protected readonly verifying = signal(false);
  protected readonly verified = signal(false);
  protected readonly verifyError = signal<string | null>(null);
  protected readonly noticeMessage = signal<string | null>(null);

  protected readonly resending = signal(false);
  protected readonly resendMessage = signal<string | null>(null);
  protected readonly resendError = signal<string | null>(null);

  protected readonly resendForm = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email, Validators.maxLength(254)]],
  });

  constructor() {
    afterNextRender(() => {
      const token = this.route.snapshot.queryParamMap.get('token')?.trim();
      if (token) {
        this.verifyToken(token);
      }
    });
  }

  public ngOnInit(): void {
    this.seoService.updateMetadata({
      title: 'Verify Email | Aurelia Commerce',
      description: 'Confirm your email address to activate protected customer actions.',
      canonicalPath: '/verify-email',
      robots: 'noindex, nofollow',
    });

    const userEmail = this.authService.user()?.email;
    if (userEmail) {
      this.resendForm.controls.email.setValue(userEmail);
    }

    const reason = this.route.snapshot.queryParamMap.get('reason');
    if (reason === 'verification-required' || reason === 'pending') {
      this.noticeMessage.set(
        'Please verify your email address before modifying account credentials or sensitive profile settings.',
      );
    }
  }

  protected onResend(): void {
    if (this.resendForm.invalid || this.resending()) {
      this.resendForm.markAllAsTouched();
      return;
    }

    this.resending.set(true);
    this.resendError.set(null);
    this.resendMessage.set(null);
    const email = this.resendForm.controls.email.value.trim().toLowerCase();

    this.authService.resendVerification({ email }).subscribe({
      next: (res) => {
        this.resending.set(false);
        this.resendMessage.set(
          res.message ||
            'If an eligible account requires verification, a new verification email has been sent.',
        );
      },
      error: (err: unknown) => {
        this.resending.set(false);
        if (err instanceof HttpErrorResponse) {
          const body = err.error as Partial<ApiErrorResponse> | undefined;
          this.resendError.set(body?.message || 'Unable to resend verification email.');
          return;
        }
        this.resendError.set('Unable to resend verification email.');
      },
    });
  }

  private verifyToken(token: string): void {
    this.verifying.set(true);
    this.verifyError.set(null);

    this.authService.verifyEmail({ token }).subscribe({
      next: () => {
        this.verifying.set(false);
        this.verified.set(true);
      },
      error: (err: unknown) => {
        this.verifying.set(false);
        if (err instanceof HttpErrorResponse) {
          const body = err.error as Partial<ApiErrorResponse> | undefined;
          this.verifyError.set(body?.message || 'Verification link is invalid or has expired.');
          return;
        }
        this.verifyError.set('Verification failed. Please request a new verification link below.');
      },
    });
  }
}
