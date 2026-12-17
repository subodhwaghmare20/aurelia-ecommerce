import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { PlatformService } from '../../core/services/platform.service';
import { ANNOUNCEMENT_MESSAGES } from '../../shared/data/navigation-data';

@Component({
  selector: 'app-announcement-bar',
  standalone: true,
  templateUrl: './announcement-bar.html',
  styleUrl: './announcement-bar.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AnnouncementBar {
  private readonly platformService = inject(PlatformService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly messages = ANNOUNCEMENT_MESSAGES;
  protected readonly activeIndex = signal(0);
  protected readonly isDismissed = signal(false);
  protected readonly isPaused = signal(false);

  protected readonly currentMessage = computed(
    () => this.messages[this.activeIndex()] ?? this.messages[0],
  );

  constructor() {
    afterNextRender(() => {
      const win = this.platformService.getWindow();
      if (!win || this.platformService.prefersReducedMotion()) {
        return;
      }

      const intervalId = win.setInterval(() => {
        if (!this.isPaused() && !this.isDismissed()) {
          this.nextMessage();
        }
      }, 4500);

      this.destroyRef.onDestroy(() => {
        win.clearInterval(intervalId);
      });
    });
  }

  protected previousMessage(): void {
    this.activeIndex.update((index) => (index - 1 + this.messages.length) % this.messages.length);
  }

  protected nextMessage(): void {
    this.activeIndex.update((index) => (index + 1) % this.messages.length);
  }

  protected setPaused(paused: boolean): void {
    this.isPaused.set(paused);
  }

  protected dismiss(): void {
    this.isDismissed.set(true);
  }
}
