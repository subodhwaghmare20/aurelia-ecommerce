import { NgOptimizedImage } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, input, signal } from '@angular/core';
import type { CatalogImage } from '../../../../core/models/catalog.model';

const FALLBACK_IMAGE_URL = '/images/products/headphones.svg';

@Component({
  selector: 'app-product-gallery',
  standalone: true,
  imports: [NgOptimizedImage],
  templateUrl: './product-gallery.html',
  styleUrl: './product-gallery.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductGallery {
  public readonly images = input.required<readonly CatalogImage[]>();
  public readonly productName = input.required<string>();

  protected readonly activeIndex = signal(0);
  protected readonly isZoomed = signal(false);
  protected readonly isHoverZooming = signal(false);
  protected readonly zoomOriginX = signal(50);
  protected readonly zoomOriginY = signal(50);
  protected readonly isFullscreenOpen = signal(false);
  protected readonly isImageLoading = signal(false);
  protected readonly brokenUrls = signal<ReadonlySet<string>>(new Set());

  private touchStartX: number | null = null;

  protected readonly normalizedImages = computed<readonly CatalogImage[]>(() => {
    const list = this.images();
    if (list.length === 0) {
      return [{ url: FALLBACK_IMAGE_URL, alt: this.productName(), width: 400, height: 400 }];
    }
    return list;
  });

  protected readonly activeImage = computed(() => {
    const list = this.normalizedImages();
    const candidate = list[this.activeIndex()] ?? list[0]!;
    if (this.brokenUrls().has(candidate.url)) {
      return { ...candidate, url: FALLBACK_IMAGE_URL };
    }
    return candidate;
  });

  constructor() {
    effect(() => {
      // Reset to primary image when variant images list changes
      this.images();
      this.activeIndex.set(0);
      this.isZoomed.set(false);
    });
  }

  protected selectImage(index: number): void {
    const list = this.normalizedImages();
    if (index < 0 || index >= list.length) {
      return;
    }
    this.activeIndex.set(index);
    this.isImageLoading.set(true);
  }

  protected previousImage(): void {
    const len = this.normalizedImages().length;
    this.selectImage((this.activeIndex() - 1 + len) % len);
  }

  protected nextImage(): void {
    const len = this.normalizedImages().length;
    this.selectImage((this.activeIndex() + 1) % len);
  }

  protected toggleClickZoom(): void {
    this.isZoomed.update((z) => !z);
  }

  protected onMouseMove(event: MouseEvent): void {
    const target = event.currentTarget as HTMLElement | null;
    if (!target) {
      return;
    }
    const rect = target.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }
    const x = Math.min(100, Math.max(0, ((event.clientX - rect.left) / rect.width) * 100));
    const y = Math.min(100, Math.max(0, ((event.clientY - rect.top) / rect.height) * 100));
    this.zoomOriginX.set(x);
    this.zoomOriginY.set(y);
    this.isHoverZooming.set(true);
  }

  protected onMouseLeave(): void {
    this.isHoverZooming.set(false);
  }

  protected openFullscreen(): void {
    this.isFullscreenOpen.set(true);
  }

  protected closeFullscreen(): void {
    this.isFullscreenOpen.set(false);
  }

  protected onImageLoad(): void {
    this.isImageLoading.set(false);
  }

  protected onImageError(url: string): void {
    this.isImageLoading.set(false);
    if (url === FALLBACK_IMAGE_URL) {
      return;
    }
    const next = new Set(this.brokenUrls());
    next.add(url);
    this.brokenUrls.set(next);
  }

  protected onTouchStart(event: TouchEvent): void {
    this.touchStartX = event.changedTouches[0]?.clientX ?? null;
  }

  protected onTouchEnd(event: TouchEvent): void {
    if (this.touchStartX === null) {
      return;
    }
    const endX = event.changedTouches[0]?.clientX ?? this.touchStartX;
    const delta = endX - this.touchStartX;
    this.touchStartX = null;

    if (Math.abs(delta) < 40) {
      return;
    }
    if (delta < 0) {
      this.nextImage();
    } else {
      this.previousImage();
    }
  }

  protected onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      this.previousImage();
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      this.nextImage();
    } else if (event.key === 'Escape' && this.isFullscreenOpen()) {
      event.preventDefault();
      this.closeFullscreen();
    }
  }
}
