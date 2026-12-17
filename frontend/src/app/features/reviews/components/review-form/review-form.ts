import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  output,
  signal,
  type OnDestroy,
  type OnInit,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PlatformService } from '../../../../core/services/platform.service';
import type { ReviewMediaDto } from '../../models/review.models';
import { ReviewService } from '../../services/review.service';

interface PreviewUploadFile {
  readonly id: string;
  readonly file: File;
  readonly previewUrl: string;
}

export interface ReviewFormSubmitPayload {
  readonly rating: number;
  readonly title: string;
  readonly description: string;
  readonly files: readonly File[];
  readonly retainImageKeys?: readonly string[];
}

@Component({
  selector: 'app-review-form',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './review-form.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReviewForm implements OnInit, OnDestroy {
  private readonly platformService = inject(PlatformService);
  protected readonly reviewService = inject(ReviewService);

  public readonly initialRating = input<number>(5);
  public readonly initialTitle = input<string>('');
  public readonly initialDescription = input<string>('');
  public readonly existingImages = input<readonly ReviewMediaDto[]>([]);
  public readonly submitLabel = input<string>('Submit Review');
  public readonly submitting = input<boolean>(false);
  public readonly serverError = input<string | null>(null);

  public readonly submitted = output<ReviewFormSubmitPayload>();
  public readonly cancelled = output<void>();

  protected readonly rating = signal(5);
  protected readonly title = signal('');
  protected readonly description = signal('');
  protected readonly retainedImages = signal<readonly ReviewMediaDto[]>([]);
  protected readonly pendingPreviews = signal<readonly PreviewUploadFile[]>([]);
  protected readonly validationError = signal<string | null>(null);

  protected readonly stars = [1, 2, 3, 4, 5] as const;

  public ngOnInit(): void {
    this.rating.set(this.initialRating());
    this.title.set(this.initialTitle());
    this.description.set(this.initialDescription());
    this.retainedImages.set([...this.existingImages()]);
  }

  public ngOnDestroy(): void {
    if (this.platformService.isBrowser) {
      for (const item of this.pendingPreviews()) {
        if (item.previewUrl.startsWith('blob:')) {
          URL.revokeObjectURL(item.previewUrl);
        }
      }
    }
  }

  protected onFilesSelected(event: Event): void {
    const inputEl = event.target as HTMLInputElement;
    const files = Array.from(inputEl.files ?? []);
    inputEl.value = '';
    if (files.length === 0) {
      return;
    }

    const totalCurrent = this.retainedImages().length + this.pendingPreviews().length;
    if (totalCurrent + files.length > 5) {
      this.validationError.set('You can attach at most 5 images per review.');
      return;
    }

    const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
    const nextItems: PreviewUploadFile[] = [];

    for (const file of files) {
      if (!allowedTypes.has(file.type)) {
        this.validationError.set('Only JPG, PNG, and WebP images are supported.');
        return;
      }
      if (file.size > 2 * 1024 * 1024) {
        this.validationError.set(`"${file.name}" exceeds the 2 MB per-image size limit.`);
        return;
      }
      const previewUrl =
        this.platformService.isBrowser && typeof URL.createObjectURL === 'function'
          ? URL.createObjectURL(file)
          : '';
      nextItems.push({
        id: `${file.name}_${file.size}_${Math.random().toString(36).slice(2)}`,
        file,
        previewUrl,
      });
    }

    this.validationError.set(null);
    this.pendingPreviews.update((curr) => [...curr, ...nextItems]);
  }

  protected removePendingFile(id: string): void {
    const target = this.pendingPreviews().find((p) => p.id === id);
    if (target && this.platformService.isBrowser && target.previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(target.previewUrl);
    }
    this.pendingPreviews.update((curr) => curr.filter((p) => p.id !== id));
  }

  protected removeExistingImage(storageKey: string): void {
    this.retainedImages.update((curr) => curr.filter((img) => img.storageKey !== storageKey));
  }

  protected onSubmit(): void {
    const r = this.rating();
    const t = this.title().trim();
    const d = this.description().trim();

    if (!Number.isInteger(r) || r < 1 || r > 5) {
      this.validationError.set('Please select a rating from 1 to 5 stars.');
      return;
    }
    if (t.length > 120) {
      this.validationError.set('Review title cannot exceed 120 characters.');
      return;
    }
    if (d.length < 20) {
      this.validationError.set('Please write at least 20 characters in your review.');
      return;
    }
    if (d.length > 2000) {
      this.validationError.set('Review description cannot exceed 2000 characters.');
      return;
    }

    this.validationError.set(null);
    this.submitted.emit({
      rating: r,
      title: t,
      description: d,
      files: this.pendingPreviews().map((p) => p.file),
      retainImageKeys: this.retainedImages().map((img) => img.storageKey),
    });
  }
}
