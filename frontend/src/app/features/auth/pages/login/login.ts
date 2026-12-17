import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, type OnInit, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import type { ApiErrorResponse } from '../../../../core/models/api-response.model';
import type { LoginRequest } from '../../../../core/models/auth.model';
import { AuthService } from '../../../../core/services/auth.service';
import { SeoService } from '../../../../core/services/seo.service';
import { AuthLayout } from '../../components/auth-layout/auth-layout';
import { LoginForm } from '../../components/login-form/login-form';

@Component({
  selector: 'app-login-page',
  standalone: true,
  imports: [AuthLayout, LoginForm],
  templateUrl: './login.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginPage implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly seoService = inject(SeoService);

  protected readonly submitting = signal(false);
  protected readonly serverError = signal<string | null>(null);

  public ngOnInit(): void {
    this.seoService.updateMetadata({
      title: 'Sign In | Aurelia Commerce',
      description: 'Sign in securely to your Aurelia Commerce customer account.',
      canonicalPath: '/login',
      robots: 'noindex, nofollow',
    });
  }

  protected onLogin(payload: LoginRequest): void {
    this.submitting.set(true);
    this.serverError.set(null);

    this.authService.login(payload).subscribe({
      next: (res) => {
        this.submitting.set(false);
        const rawReturnUrl = this.route.snapshot.queryParamMap.get('returnUrl') ?? '';
        const safeReturnUrl =
          rawReturnUrl.startsWith('/') && !rawReturnUrl.startsWith('//') ? rawReturnUrl : '/';

        if (res.data.requiresEmailVerification && safeReturnUrl === '/') {
          void this.router.navigate(['/verify-email'], {
            queryParams: { reason: 'pending' },
          });
          return;
        }
        void this.router.navigateByUrl(safeReturnUrl);
      },
      error: (err: unknown) => {
        this.submitting.set(false);
        if (err instanceof HttpErrorResponse) {
          const body = err.error as Partial<ApiErrorResponse> | undefined;
          this.serverError.set(body?.message || 'Unable to sign in with the provided credentials.');
          return;
        }
        this.serverError.set('Unable to complete sign-in. Please try again.');
      },
    });
  }
}
