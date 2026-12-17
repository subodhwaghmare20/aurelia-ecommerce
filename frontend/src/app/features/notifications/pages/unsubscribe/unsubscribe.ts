import { isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  inject,
  type OnInit,
  PLATFORM_ID,
  signal,
} from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { SeoService } from '../../../../core/services/seo.service';
import { NotificationCenterService } from '../../services/notification-center.service';

@Component({
  selector: 'app-unsubscribe-page',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main
      style="
        max-width: 560px;
        margin: 3rem auto;
        padding: 2rem;
        border: 1px solid #e2e8f0;
        border-radius: 1rem;
        background: #ffffff;
      "
    >
      <h1 style="margin: 0 0 0.75rem; font-size: 1.5rem; color: #0f172a">
        Email Communication Preferences
      </h1>

      @if (status() === 'processing') {
        <p style="color: #475569">Updating your promotional email preference...</p>
      } @else if (status() === 'success') {
        <div class="auth-alert auth-alert--success" role="status" style="margin-bottom: 1rem">
          You have been unsubscribed from promotional emails and marketing campaigns. Essential
          account security and order transaction notices remain active.
        </div>
        <div style="display: flex; gap: 0.75rem; flex-wrap: wrap">
          <a routerLink="/account/notifications" class="auth-btn" style="width: auto">
            Manage Notification Settings
          </a>
          <a routerLink="/" class="auth-btn auth-btn--secondary" style="width: auto">
            Back to Storefront
          </a>
        </div>
      } @else {
        <div class="auth-alert auth-alert--error" role="alert" style="margin-bottom: 1rem">
          {{ errorMessage() }}
        </div>
        <a
          routerLink="/account/notifications"
          class="auth-btn auth-btn--secondary"
          style="width: auto"
        >
          Manage Preferences in Account
        </a>
      }
    </main>
  `,
})
export class UnsubscribePage implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly center = inject(NotificationCenterService);
  private readonly seo = inject(SeoService);
  private readonly platformId = inject(PLATFORM_ID);

  protected readonly status = signal<'processing' | 'success' | 'error'>('processing');
  protected readonly errorMessage = signal<string>(
    'This unsubscribe link is invalid or has expired.',
  );

  public ngOnInit(): void {
    this.seo.updateMetadata({
      title: 'Unsubscribe | Aurelia Commerce',
      description: 'Update promotional email communication settings.',
      canonicalPath: '/unsubscribe',
      robots: 'noindex, nofollow',
    });

    const token = this.route.snapshot.queryParamMap.get('token')?.trim() ?? '';
    if (!token) {
      this.status.set('error');
      this.errorMessage.set('Missing unsubscribe verification token.');
      return;
    }

    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    this.center.unsubscribeWithToken(token).subscribe({
      next: () => this.status.set('success'),
      error: () => {
        this.status.set('error');
        this.errorMessage.set('Unsubscribe link could not be verified or has expired.');
      },
    });
  }
}
