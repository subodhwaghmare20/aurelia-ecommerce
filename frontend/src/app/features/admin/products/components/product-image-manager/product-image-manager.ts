import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
  type OnDestroy,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HasPermissionDirective } from '../../../../../core/authorization/directives/has-permission.directive';
import { PlatformService } from '../../../../../core/services/platform.service';
import type { AdminProductImageAsset, QueuedLocalImage } from '../../models/admin-product.model';
import { ProductImageService } from '../../services/product-image.service';

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_SIZE_BYTES = 5 * 1024 * 1024;
const MAX_IMAGES = 10;

@Component({
  selector: 'app-product-image-manager',
  standalone: true,
  imports: [CommonModule, FormsModule, HasPermissionDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="admin-panel" aria-label="Product image gallery manager">
      <header class="admin-panel__header">
        <div>
          <h3 class="admin-panel__title">3. Product Images</h3>
          <p class="admin-panel__subtitle">
            JPG, PNG, or WebP up to 5 MB each (max 10 images). Drag & drop or browse to upload.
          </p>
        </div>
        <span class="admin-panel__pill">{{ totalCount() }} / 10 images</span>
      </header>

      <div
        *appHasPermission="['products:manage_images', 'products:manage']; mode: 'any'"
        class="admin-dropzone"
        [class.is-dragover]="isDragOver()"
        (dragover)="onDragOver($event)"
        (dragleave)="isDragOver.set(false)"
        (drop)="onDrop($event)"
      >
        <p>Drop JPG, PNG, or WebP images here, or select files from your device.</p>
        <input
          #fileInput
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp"
          (change)="onFileSelected($event)"
          class="admin-file-input-hidden"
          aria-label="Choose product images"
        />
        <button type="button" class="admin-btn admin-btn--secondary" (click)="fileInput.click()">
          Select Images
        </button>
      </div>

      @if (uploadPercent() !== null) {
        <div
          class="admin-upload-progress"
          role="progressbar"
          [attr.aria-valuenow]="uploadPercent()"
        >
          <div class="admin-upload-progress__bar" [style.width.%]="uploadPercent()"></div>
          <span>Uploading… {{ uploadPercent() }}%</span>
        </div>
      }

      @if (localError(); as err) {
        <p class="admin-alert admin-alert--error" role="alert">{{ err }}</p>
      }

      @if (productId() && savedImages().length > 0) {
        <div class="admin-image-grid">
          @for (img of savedImages(); track getImageKey(img); let idx = $index) {
            <article class="admin-image-card" [class.is-primary]="idx === 0">
              <div class="admin-image-card__preview">
                <img [src]="img.url" [alt]="img.alt" loading="lazy" />
                @if (idx === 0) {
                  <span class="admin-image-card__primary-badge">Primary</span>
                }
              </div>

              <div class="admin-image-card__meta">
                <input
                  type="text"
                  [value]="img.alt"
                  (blur)="
                    onMetaBlur(getImageKey(img), $any($event.target).value, img.caption ?? '')
                  "
                  placeholder="Alt text"
                  aria-label="Image alt text"
                />
                <input
                  type="text"
                  [value]="img.caption ?? ''"
                  (blur)="onMetaBlur(getImageKey(img), img.alt, $any($event.target).value)"
                  placeholder="Caption (optional)"
                  aria-label="Image caption"
                />
              </div>

              <div
                class="admin-image-card__actions"
                *appHasPermission="['products:manage_images', 'products:manage']; mode: 'any'"
              >
                @if (idx !== 0) {
                  <button
                    type="button"
                    class="admin-btn admin-btn--ghost"
                    (click)="setPrimary(getImageKey(img))"
                  >
                    Set Primary
                  </button>
                }
                <button
                  type="button"
                  class="admin-btn admin-btn--ghost"
                  [disabled]="idx === 0"
                  (click)="moveImage(idx, -1)"
                >
                  ←
                </button>
                <button
                  type="button"
                  class="admin-btn admin-btn--ghost"
                  [disabled]="idx === savedImages().length - 1"
                  (click)="moveImage(idx, 1)"
                >
                  →
                </button>
                <label class="admin-btn admin-btn--ghost">
                  Replace
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    class="admin-file-input-hidden"
                    (change)="onReplaceFile(getImageKey(img), $event)"
                  />
                </label>
                <button
                  type="button"
                  class="admin-btn admin-btn--danger-ghost"
                  (click)="removeSavedImage(getImageKey(img))"
                >
                  Delete
                </button>
              </div>
            </article>
          }
        </div>
      }

      @if (queuedImages().length > 0) {
        <div>
          <p class="admin-cell-sub">Pending images (will upload with product save):</p>
          <div class="admin-image-grid">
            @for (q of queuedImages(); track q.tempId; let idx = $index) {
              <article class="admin-image-card">
                <div class="admin-image-card__preview">
                  <img [src]="q.previewUrl" [alt]="q.alt" />
                </div>
                <div class="admin-image-card__meta">
                  <input
                    type="text"
                    [ngModel]="q.alt"
                    (ngModelChange)="updateQueuedAlt(idx, $event)"
                    placeholder="Alt text"
                  />
                  <input
                    type="text"
                    [ngModel]="q.caption"
                    (ngModelChange)="updateQueuedCaption(idx, $event)"
                    placeholder="Caption"
                  />
                </div>
                <div class="admin-image-card__actions">
                  <button
                    type="button"
                    class="admin-btn admin-btn--danger-ghost"
                    (click)="removeQueued(idx)"
                  >
                    Remove
                  </button>
                </div>
              </article>
            }
          </div>
        </div>
      }
    </section>
  `,
})
export class ProductImageManagerComponent implements OnDestroy {
  private readonly imageService = inject(ProductImageService);
  private readonly platformService = inject(PlatformService);

  public readonly productId = input<string | null>(null);
  public readonly productName = input<string>('Product');
  public readonly mainImage = input<AdminProductImageAsset | null>(null);
  public readonly galleryImages = input<readonly AdminProductImageAsset[]>([]);

  public readonly imagesUpdated = output<void>();
  public readonly queuedChanged = output<readonly QueuedLocalImage[]>();

  protected readonly isDragOver = signal(false);
  protected readonly localError = signal<string | null>(null);
  protected readonly uploadPercent = signal<number | null>(null);
  protected readonly queuedImages = signal<QueuedLocalImage[]>([]);

  protected readonly savedImages = computed(() => {
    const main = this.mainImage();
    const gallery = this.galleryImages();
    const all: AdminProductImageAsset[] = [];
    if (main && main.url && !main.url.includes('placeholder-draft')) {
      all.push(main);
    }
    for (const g of gallery) {
      all.push(g);
    }
    return all;
  });

  protected readonly totalCount = computed(
    () => this.savedImages().length + this.queuedImages().length,
  );

  public ngOnDestroy(): void {
    this.clearQueued();
  }

  public clearQueued(): void {
    if (this.platformService.isBrowser) {
      for (const q of this.queuedImages()) {
        URL.revokeObjectURL(q.previewUrl);
      }
    }
    this.queuedImages.set([]);
    this.queuedChanged.emit([]);
  }

  protected getImageKey(img: AdminProductImageAsset): string {
    return img.id || img.publicId || img.url;
  }

  protected onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.isDragOver.set(true);
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    this.isDragOver.set(false);
    const files = event.dataTransfer?.files;
    if (files && files.length > 0) {
      this.handleFiles(Array.from(files));
    }
  }

  protected onFileSelected(event: Event): void {
    const inputEl = event.target as HTMLInputElement;
    if (inputEl.files && inputEl.files.length > 0) {
      this.handleFiles(Array.from(inputEl.files));
      inputEl.value = '';
    }
  }

  private handleFiles(files: File[]): void {
    this.localError.set(null);

    if (this.totalCount() + files.length > MAX_IMAGES) {
      this.localError.set(`Maximum ${MAX_IMAGES} images allowed per product.`);
      return;
    }

    const prepared: QueuedLocalImage[] = [];
    for (const file of files) {
      if (!ALLOWED_MIME_TYPES.has(file.type)) {
        this.localError.set(`Unsupported format (${file.name}). Only JPG, PNG, and WebP allowed.`);
        return;
      }
      if (file.size > MAX_SIZE_BYTES || file.size === 0) {
        this.localError.set(`${file.name} must be non-empty and under 5 MB.`);
        return;
      }
      const previewUrl = this.platformService.isBrowser ? URL.createObjectURL(file) : '';
      prepared.push({
        tempId: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        file,
        previewUrl,
        alt: this.productName() || file.name,
        caption: '',
      });
    }

    const pid = this.productId();
    if (!pid) {
      const next = [...this.queuedImages(), ...prepared];
      this.queuedImages.set(next);
      this.queuedChanged.emit(next);
      return;
    }

    this.uploadPercent.set(0);
    this.imageService.uploadImagesWithProgress(pid, prepared).subscribe({
      next: (ev) => {
        if (ev.type === 'progress') {
          this.uploadPercent.set(ev.percent);
        } else {
          this.uploadPercent.set(null);
          for (const p of prepared) {
            if (this.platformService.isBrowser) URL.revokeObjectURL(p.previewUrl);
          }
          this.imagesUpdated.emit();
        }
      },
      error: (err: { error?: { message?: string } }) => {
        this.uploadPercent.set(null);
        for (const p of prepared) {
          if (this.platformService.isBrowser) URL.revokeObjectURL(p.previewUrl);
        }
        this.localError.set(err?.error?.message ?? 'Image upload failed.');
      },
    });
  }

  protected updateQueuedAlt(index: number, alt: string): void {
    const next = this.queuedImages().map((q, i) => (i === index ? { ...q, alt } : q));
    this.queuedImages.set(next);
    this.queuedChanged.emit(next);
  }

  protected updateQueuedCaption(index: number, caption: string): void {
    const next = this.queuedImages().map((q, i) => (i === index ? { ...q, caption } : q));
    this.queuedImages.set(next);
    this.queuedChanged.emit(next);
  }

  protected removeQueued(index: number): void {
    const target = this.queuedImages()[index];
    if (target && this.platformService.isBrowser) {
      URL.revokeObjectURL(target.previewUrl);
    }
    const next = this.queuedImages().filter((_, i) => i !== index);
    this.queuedImages.set(next);
    this.queuedChanged.emit(next);
  }

  protected setPrimary(imageId: string): void {
    const pid = this.productId();
    if (!pid) return;
    this.localError.set(null);
    this.imageService.setPrimaryImage(pid, imageId).subscribe({
      next: () => this.imagesUpdated.emit(),
      error: (err: { error?: { message?: string } }) =>
        this.localError.set(err?.error?.message ?? 'Could not promote image.'),
    });
  }

  protected moveImage(index: number, direction: -1 | 1): void {
    const pid = this.productId();
    const list = [...this.savedImages()];
    const swapIdx = index + direction;
    if (!pid || swapIdx < 0 || swapIdx >= list.length) return;

    const tmp = list[index];
    list[index] = list[swapIdx];
    list[swapIdx] = tmp;

    this.imageService
      .reorderImages(
        pid,
        list.map((img) => this.getImageKey(img)),
      )
      .subscribe({
        next: () => this.imagesUpdated.emit(),
        error: (err: { error?: { message?: string } }) =>
          this.localError.set(err?.error?.message ?? 'Could not reorder images.'),
      });
  }

  protected onMetaBlur(imageId: string, alt: string, caption: string): void {
    const pid = this.productId();
    if (!pid) return;
    this.imageService.updateImageMetadata(pid, imageId, { alt, caption }).subscribe({
      next: () => this.imagesUpdated.emit(),
      error: (err: { error?: { message?: string } }) =>
        this.localError.set(err?.error?.message ?? 'Failed to save image metadata.'),
    });
  }

  protected onReplaceFile(imageId: string, event: Event): void {
    const pid = this.productId();
    const inputEl = event.target as HTMLInputElement;
    const file = inputEl.files?.[0];
    inputEl.value = '';
    if (!pid || !file) return;

    if (!ALLOWED_MIME_TYPES.has(file.type) || file.size > MAX_SIZE_BYTES) {
      this.localError.set('Replacement must be JPG, PNG, or WebP under 5 MB.');
      return;
    }

    this.imageService.replaceImage(pid, imageId, file).subscribe({
      next: () => this.imagesUpdated.emit(),
      error: (err: { error?: { message?: string } }) =>
        this.localError.set(err?.error?.message ?? 'Image replacement failed.'),
    });
  }

  protected removeSavedImage(imageId: string): void {
    const pid = this.productId();
    if (!pid) return;
    this.localError.set(null);
    this.imageService.deleteImage(pid, imageId).subscribe({
      next: () => this.imagesUpdated.emit(),
      error: (err: { error?: { message?: string } }) =>
        this.localError.set(err?.error?.message ?? 'Failed to remove image.'),
    });
  }
}
