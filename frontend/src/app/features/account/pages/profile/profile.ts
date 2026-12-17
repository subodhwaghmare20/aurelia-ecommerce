import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, type OnInit, signal } from '@angular/core';
import type { ApiErrorResponse } from '../../../../core/models/api-response.model';
import { AuthService } from '../../../../core/services/auth.service';
import { SeoService } from '../../../../core/services/seo.service';
import { StorefrontPreviewService } from '../../../../core/services/storefront-preview.service';
import { AccountShell } from '../../components/account-shell/account-shell';
import { ProfileForm } from '../../components/profile-form/profile-form';
import { ProfileImageUpload } from '../../components/profile-image-upload/profile-image-upload';
import type { ProfileUpdatePayload } from '../../models/account.models';
import { ProfileService } from '../../services/profile.service';

@Component({
  selector: 'app-account-profile-page',
  standalone: true,
  imports: [AccountShell, ProfileImageUpload, ProfileForm],
  templateUrl: './profile.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountProfilePage implements OnInit {
  private readonly profileService = inject(ProfileService);
  private readonly seoService = inject(SeoService);
  private readonly toastService = inject(StorefrontPreviewService);
  protected readonly authService = inject(AuthService);

  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly loadError = signal<string | null>(null);
  protected readonly serverError = signal<string | null>(null);
  protected readonly successMessage = signal<string | null>(null);
  protected readonly verificationNotice = signal<string | null>(null);

  public ngOnInit(): void {
    this.seoService.updateMetadata({
      title: 'My Profile | Aurelia Commerce',
      description: 'Edit personal details and profile photo for your customer account.',
      canonicalPath: '/account/profile',
      robots: 'noindex, nofollow',
    });

    this.fetchProfile();
  }

  protected fetchProfile(): void {
    this.loading.set(true);
    this.loadError.set(null);

    this.profileService.getProfile().subscribe({
      next: () => {
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set('Unable to load your profile information.');
      },
    });
  }

  protected onSaveProfile(payload: ProfileUpdatePayload): void {
    this.saving.set(true);
    this.serverError.set(null);
    this.successMessage.set(null);
    this.verificationNotice.set(null);

    this.profileService.updateProfile(payload).subscribe({
      next: (res) => {
        this.saving.set(false);
        this.successMessage.set(res.message || 'Profile details saved successfully.');
        this.toastService.showToast('Profile saved.');

        if (payload.email) {
          this.verificationNotice.set(
            res.data.emailVerificationDispatched
              ? 'Verification required for your new email address — check your inbox.'
              : 'Your email changed and is now marked unverified. Request verification on the Verify Email page.',
          );
        } else if (payload.mobileNumber) {
          this.verificationNotice.set(
            'Your mobile number was updated and marked unverified until SMS verification is enabled.',
          );
        }
      },
      error: (err: unknown) => {
        this.saving.set(false);
        const body =
          err instanceof HttpErrorResponse ? (err.error as Partial<ApiErrorResponse>) : undefined;
        const msg =
          body?.errors?.[0]?.message || body?.message || 'Unable to save profile updates.';
        this.serverError.set(msg);
        this.toastService.showToast(msg);
      },
    });
  }
}
