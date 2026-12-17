import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, type OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { ApiErrorResponse } from '../../../../core/models/api-response.model';
import type { NotificationPreferences } from '../../../../core/models/auth.model';
import { SeoService } from '../../../../core/services/seo.service';
import { StorefrontPreviewService } from '../../../../core/services/storefront-preview.service';
import { AccountShell } from '../../components/account-shell/account-shell';
import { PreferenceToggle } from '../../components/preference-toggle/preference-toggle';
import { PreferencesService } from '../../services/preferences.service';

@Component({
  selector: 'app-account-notifications-page',
  standalone: true,
  imports: [AccountShell, PreferenceToggle, RouterLink],
  templateUrl: './notifications.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountNotificationsPage implements OnInit {
  private readonly preferencesService = inject(PreferencesService);
  private readonly seoService = inject(SeoService);
  private readonly toastService = inject(StorefrontPreviewService);

  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly saveMessage = signal<string | null>(null);

  protected readonly prefs = signal<NotificationPreferences>({
    inAppNotifications: true,
    emailNotifications: true,
    orderUpdates: true,
    shipmentUpdates: true,
    returnUpdates: true,
    supportUpdates: true,
    promotions: false,
    promotionalEmails: false,
    promotionalSms: false,
    productAnnouncements: false,
    securityAlerts: true,
  });

  public ngOnInit(): void {
    this.seoService.updateMetadata({
      title: 'Notification Preferences | Aurelia Commerce',
      description: 'Control transactional, shipment, and promotional notification settings.',
      canonicalPath: '/account/notifications',
      robots: 'noindex, nofollow',
    });

    this.loadNotificationPreferences();
  }

  protected loadNotificationPreferences(): void {
    this.loading.set(true);
    this.error.set(null);

    this.preferencesService.getNotificationPreferences().subscribe({
      next: (data) => {
        this.prefs.set(data);
        this.loading.set(false);
      },
      error: () => {
        this.error.set('Unable to load notification settings.');
        this.loading.set(false);
      },
    });
  }

  protected updateField(
    key:
      | 'inAppNotifications'
      | 'emailNotifications'
      | 'orderUpdates'
      | 'shipmentUpdates'
      | 'returnUpdates'
      | 'supportUpdates'
      | 'promotionalEmails'
      | 'promotionalSms'
      | 'productAnnouncements'
      | 'securityAlerts',
    value: boolean,
  ): void {
    this.prefs.update((current) => ({ ...current, [key]: value }));
  }

  protected saveSettings(): void {
    if (this.saving()) {
      return;
    }

    this.saving.set(true);
    this.error.set(null);
    this.saveMessage.set(null);
    const current = this.prefs();

    this.preferencesService
      .updateNotificationPreferences({
        inAppNotifications: current.inAppNotifications ?? true,
        emailNotifications: current.emailNotifications ?? true,
        orderUpdates: current.orderUpdates,
        shipmentUpdates: current.shipmentUpdates ?? true,
        returnUpdates: current.returnUpdates ?? true,
        supportUpdates: current.supportUpdates ?? true,
        promotionalEmails: current.promotionalEmails ?? current.promotions,
        promotionalSms: current.promotionalSms ?? false,
        productAnnouncements: current.productAnnouncements ?? false,
        securityAlerts: current.securityAlerts,
      })
      .subscribe({
        next: (res) => {
          this.prefs.set(res.data.notificationPreferences);
          this.saving.set(false);
          this.saveMessage.set('Notification preferences saved.');
          this.toastService.showToast('Notification settings updated.');
        },
        error: (err: unknown) => {
          this.saving.set(false);
          const body =
            err instanceof HttpErrorResponse ? (err.error as Partial<ApiErrorResponse>) : undefined;
          this.error.set(body?.message || 'Unable to save notification preferences.');
        },
      });
  }
}
