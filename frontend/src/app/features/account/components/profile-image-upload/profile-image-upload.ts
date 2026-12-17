import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { API_CONFIG } from '../../../../core/config/api.config';
import type { ApiErrorResponse } from '../../../../core/models/api-response.model';
import type { PublicUser } from '../../../../core/models/auth.model';
import { PlatformService } from '../../../../core/services/platform.service';
import { StorefrontPreviewService } from '../../../../core/services/storefront-preview.service';
import { ProfileService } from '../../services/profile.service';

const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_SIZE_BYTES = 2 * 1024 * 1024;

@Component({
  selector: 'app-profile-image-upload',
  standalone: true,
  templateUrl: './profile-image-upload.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfileImageUpload {
  private readonly profileService = inject(ProfileService);
  private readonly apiConfig = inject(API_CONFIG);
  private readonly platformService = inject(PlatformService);
  private readonly toastService = inject(StorefrontPreviewService);

  public readonly user = input.required<PublicUser>();

  protected readonly selectedFile = signal<File | null>(null);
  protected readonly previewUrl = signal<string | null>(null);
  protected readonly uploading = signal(false);
  protected readonly deleting = signal(false);
  protected readonly confirmRemoveOpen = signal(false);
  protected readonly errorMessage = signal<string | null>(null);

  protected get currentAvatarUrl(): string | null {
    const preview = this.previewUrl();
    if (preview) {
      return preview;
    }
    const raw = this.user().profileImage?.trim();
    if (!raw) {
      return null;
    }
    if (raw.startsWith('/uploads/')) {
      const apiOrigin = this.apiConfig.baseUrl.replace(/\/api\/v\d+$/i, '');
      return `${apiOrigin}${raw}`;
    }
    return raw;
  }

  protected onFileSelected(event: Event): void {
    const inputEl = event.target as HTMLInputElement;
    const file = inputEl.files?.[0] ?? null;
    this.errorMessage.set(null);

    if (!file) {
      this.clearSelection();
      return;
    }

    if (!ALLOWED_MIMES.has(file.type.toLowerCase())) {
      this.errorMessage.set('Unsupported file type. Select a JPG, PNG, or WebP image.');
      this.clearSelection();
      return;
    }

    if (file.size > MAX_SIZE_BYTES) {
      this.errorMessage.set('Image exceeds 2 MB size limit.');
      this.clearSelection();
      return;
    }

    this.selectedFile.set(file);

    if (this.platformService.isBrowser && typeof FileReader !== 'undefined') {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          this.previewUrl.set(reader.result);
        }
      };
      reader.readAsDataURL(file);
    }
  }

  protected uploadSelected(): void {
    const file = this.selectedFile();
    if (!file || this.uploading()) {
      return;
    }

    this.uploading.set(true);
    this.errorMessage.set(null);

    this.profileService.uploadProfileImage(file).subscribe({
      next: () => {
        this.uploading.set(false);
        this.clearSelection();
        this.toastService.showToast('Profile picture updated successfully.');
      },
      error: (err: unknown) => {
        this.uploading.set(false);
        const body =
          err instanceof HttpErrorResponse ? (err.error as Partial<ApiErrorResponse>) : undefined;
        this.errorMessage.set(body?.message || 'Unable to upload profile image.');
      },
    });
  }

  protected confirmRemove(): void {
    if (this.deleting()) {
      return;
    }
    this.deleting.set(true);
    this.errorMessage.set(null);

    this.profileService.deleteProfileImage().subscribe({
      next: () => {
        this.deleting.set(false);
        this.confirmRemoveOpen.set(false);
        this.clearSelection();
        this.toastService.showToast('Profile picture removed.');
      },
      error: (err: unknown) => {
        this.deleting.set(false);
        this.confirmRemoveOpen.set(false);
        const body =
          err instanceof HttpErrorResponse ? (err.error as Partial<ApiErrorResponse>) : undefined;
        this.errorMessage.set(body?.message || 'Failed to remove profile picture.');
      },
    });
  }

  protected clearSelection(): void {
    this.selectedFile.set(null);
    this.previewUrl.set(null);
  }
}
