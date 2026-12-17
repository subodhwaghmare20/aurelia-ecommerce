import { NgOptimizedImage } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { PlatformService } from '../../../../core/services/platform.service';
import { HERO_SLIDES } from '../../data/home-data';

@Component({
  selector: 'app-hero-banner',
  standalone: true,
  imports: [NgOptimizedImage, RouterLink],
  templateUrl: './hero-banner.html',
  styleUrl: './hero-banner.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HeroBanner {
  private readonly platformService = inject(PlatformService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly slides = HERO_SLIDES;
  protected readonly activeIndex = signal(0);
  protected readonly isAutoPaused = signal(false);

  protected readonly activeSlide = computed(
    () => this.slides[this.activeIndex()] ?? this.slides[0]!,
  );

  constructor() {
    afterNextRender(() => {
      const win = this.platformService.getWindow();
      if (!win) {
        return;
      }

      if (this.platformService.prefersReducedMotion()) {
        this.isAutoPaused.set(true);
        return;
      }

      const intervalId = win.setInterval(() => {
        if (!this.isAutoPaused()) {
          this.nextSlide();
        }
      }, 6000);

      this.destroyRef.onDestroy(() => {
        win.clearInterval(intervalId);
      });
    });
  }

  protected previousSlide(): void {
    this.activeIndex.update((index) => (index - 1 + this.slides.length) % this.slides.length);
  }

  protected nextSlide(): void {
    this.activeIndex.update((index) => (index + 1) % this.slides.length);
  }

  protected goToSlide(index: number): void {
    this.activeIndex.set(index);
  }

  protected setPaused(paused: boolean): void {
    this.isAutoPaused.set(paused);
  }

  protected toggleAutoPlay(): void {
    this.isAutoPaused.update((paused) => !paused);
  }
}
