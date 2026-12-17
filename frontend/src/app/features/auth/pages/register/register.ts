import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, type OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { ApiErrorResponse } from '../../../../core/models/api-response.model';
import type { RegisterRequest } from '../../../../core/models/auth.model';
import { AuthService } from '../../../../core/services/auth.service';
import { SeoService } from '../../../../core/services/seo.service';
import { AuthLayout } from '../../components/auth-layout/auth-layout';
import { RegisterForm } from '../../components/register-form/register-form';

@Component({
  selector: 'app-register-page',
  standalone: true,
  imports: [RouterLink, AuthLayout, RegisterForm],
  templateUrl: './register.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RegisterPage implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly seoService = inject(SeoService);

  protected readonly submitting = signal(false);
  protected readonly serverError = signal<string | null>(null);
  protected readonly registeredEmail = signal<string | null>(null);
  protected readonly verificationEmailSent = signal<boolean>(false);

  public ngOnInit(): void {
    this.seoService.updateMetadata({
      title: 'Create Account | Aurelia Commerce',
      description: 'Register a new customer account at Aurelia Commerce.',
      canonicalPath: '/register',
      robots: 'noindex, nofollow',
    });
  }

  protected onRegister(payload: RegisterRequest): void {
    this.submitting.set(true);
    this.serverError.set(null);

    this.authService.register(payload).subscribe({
      next: (res) => {
        this.submitting.set(false);
        this.registeredEmail.set(res.data.user.email);
        this.verificationEmailSent.set(res.data.verificationEmailSent);
      },
      error: (err: unknown) => {
        this.submitting.set(false);
        if (err instanceof HttpErrorResponse) {
          const body = err.error as Partial<ApiErrorResponse> | undefined;
          const detail = body?.errors?.[0]?.message;
          this.serverError.set(detail || body?.message || 'Registration failed.');
          return;
        }
        this.serverError.set('Unable to complete registration. Please try again.');
      },
    });
  }
}
