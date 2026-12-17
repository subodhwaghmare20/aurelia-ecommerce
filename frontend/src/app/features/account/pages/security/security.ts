import { DatePipe, isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  inject,
  type OnInit,
  PLATFORM_ID,
  signal,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import type { ApiErrorResponse } from '../../../../core/models/api-response.model';
import { SeoService } from '../../../../core/services/seo.service';
import { StorefrontPreviewService } from '../../../../core/services/storefront-preview.service';
import { PasswordInput } from '../../../auth/components/password-input/password-input';
import {
  fieldsMatchValidator,
  strongPasswordValidator,
} from '../../../auth/validators/auth-form.validators';
import { AccountShell } from '../../components/account-shell/account-shell';
import type { SecurityOverviewResponse } from '../../models/account.models';
import { AccountService } from '../../services/account.service';

@Component({
  selector: 'app-account-security-page',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, DatePipe, AccountShell, PasswordInput],
  templateUrl: './security.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountSecurityPage implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly accountService = inject(AccountService);
  private readonly seoService = inject(SeoService);
  private readonly toastService = inject(StorefrontPreviewService);
  private readonly router = inject(Router);
  private readonly platformId = inject(PLATFORM_ID);

  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  protected readonly security = signal<SecurityOverviewResponse | null>(null);

  protected readonly changingPassword = signal(false);
  protected readonly pwdError = signal<string | null>(null);
  protected readonly pwdSuccess = signal<string | null>(null);

  protected readonly revokingSessionId = signal<string | null>(null);
  protected readonly revokingOthers = signal(false);
  protected readonly confirmLogoutAllOpen = signal(false);
  protected readonly loggingOutAll = signal(false);
  protected readonly exportingPrivacy = signal(false);
  protected readonly privacyStatusMessage = signal<string | null>(null);
  protected readonly confirmAnonymizeOpen = signal(false);
  protected readonly anonymizePassword = signal('');
  protected readonly anonymizeReason = signal('');
  protected readonly anonymizing = signal(false);
  protected readonly anonymizeError = signal<string | null>(null);

  protected readonly passwordForm = this.fb.nonNullable.group(
    {
      currentPassword: ['', [Validators.required, Validators.maxLength(128)]],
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
      title: 'Account Security | Aurelia Commerce',
      description: 'Change password, review active sessions, and monitor security activity.',
      canonicalPath: '/account/security',
      robots: 'noindex, nofollow',
    });

    this.loadSecurity();
  }

  protected get hasPasswordMismatch(): boolean {
    return (
      this.passwordForm.hasError('passwordMismatch') &&
      (this.passwordForm.controls.confirmNewPassword.touched ||
        this.passwordForm.controls.confirmNewPassword.dirty)
    );
  }

  protected loadSecurity(): void {
    this.loading.set(true);
    this.loadError.set(null);

    this.accountService.getSecurityOverview().subscribe({
      next: (data) => {
        this.security.set(data);
        this.loading.set(false);
      },
      error: () => {
        this.loadError.set('Unable to load security overview.');
        this.loading.set(false);
      },
    });
  }

  protected onChangePassword(): void {
    if (this.passwordForm.invalid || this.changingPassword()) {
      this.passwordForm.markAllAsTouched();
      return;
    }

    this.changingPassword.set(true);
    this.pwdError.set(null);
    this.pwdSuccess.set(null);

    const raw = this.passwordForm.getRawValue();
    this.accountService.changePassword(raw).subscribe({
      next: (res) => {
        this.changingPassword.set(false);
        this.passwordForm.reset();
        this.pwdSuccess.set(res.message || 'Password updated successfully.');
        this.toastService.showToast('Password updated and other sessions revoked.');
        this.loadSecurity();
      },
      error: (err: unknown) => {
        this.changingPassword.set(false);
        const body =
          err instanceof HttpErrorResponse ? (err.error as Partial<ApiErrorResponse>) : undefined;
        const msg = body?.errors?.[0]?.message || body?.message || 'Unable to update password.';
        this.pwdError.set(msg);
      },
    });
  }

  protected revokeSession(sessionId: string): void {
    if (this.revokingSessionId()) {
      return;
    }
    this.revokingSessionId.set(sessionId);

    this.accountService.revokeSession(sessionId).subscribe({
      next: () => {
        this.revokingSessionId.set(null);
        this.toastService.showToast('Session revoked.');
        this.loadSecurity();
      },
      error: () => {
        this.revokingSessionId.set(null);
        this.toastService.showToast('Failed to revoke session.');
      },
    });
  }

  protected confirmLogoutAll(): void {
    if (this.loggingOutAll()) {
      return;
    }
    this.loggingOutAll.set(true);

    this.accountService.logoutAllSessions().subscribe({
      next: () => {
        this.loggingOutAll.set(false);
        this.confirmLogoutAllOpen.set(false);
        this.toastService.showToast('All active sessions have been signed out.');
        void this.router.navigate(['/login']);
      },
      error: () => {
        this.loggingOutAll.set(false);
        this.confirmLogoutAllOpen.set(false);
        this.toastService.showToast('Unable to revoke all sessions.');
      },
    });
  }

  protected logoutCurrent(): void {
    this.accountService.logoutCurrentSession().subscribe();
  }

  protected revokeOtherSessions(): void {
    if (this.revokingOthers()) {
      return;
    }
    this.revokingOthers.set(true);
    this.accountService.revokeOtherSessions().subscribe({
      next: () => {
        this.revokingOthers.set(false);
        this.toastService.showToast('All other sessions have been signed out.');
        this.loadSecurity();
      },
      error: () => {
        this.revokingOthers.set(false);
        this.toastService.showToast('Unable to revoke other sessions.');
      },
    });
  }

  protected downloadPrivacyExport(): void {
    if (this.exportingPrivacy()) {
      return;
    }
    this.exportingPrivacy.set(true);
    this.privacyStatusMessage.set(null);
    this.accountService.exportPrivacyData().subscribe({
      next: (payload) => {
        this.exportingPrivacy.set(false);
        if (isPlatformBrowser(this.platformId)) {
          const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = 'aurelia-account-data-export.json';
          link.click();
          URL.revokeObjectURL(url);
        }
        this.privacyStatusMessage.set(
          'Personal data export downloaded cleanly (passwords and tokens excluded).',
        );
      },
      error: () => {
        this.exportingPrivacy.set(false);
        this.toastService.showToast('Unable to export personal data right now.');
      },
    });
  }

  protected submitAnonymization(): void {
    if (this.anonymizing() || !this.anonymizePassword().trim()) {
      return;
    }
    this.anonymizing.set(true);
    this.anonymizeError.set(null);
    this.accountService
      .anonymizeAccount(this.anonymizePassword(), this.anonymizeReason())
      .subscribe({
        next: (res) => {
          this.anonymizing.set(false);
          this.confirmAnonymizeOpen.set(false);
          this.toastService.showToast(res.retainedRecordsNotice);
          void this.router.navigate(['/login']);
        },
        error: (err: unknown) => {
          this.anonymizing.set(false);
          const body =
            err instanceof HttpErrorResponse ? (err.error as Partial<ApiErrorResponse>) : undefined;
          this.anonymizeError.set(
            body?.message || 'Unable to verify password or deactivate account.',
          );
        },
      });
  }
}
