import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  type OnInit,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import { AuthorizationService } from '../../../../../core/authorization/services/authorization.service';
import { SeoService } from '../../../../../core/services/seo.service';
import { StorefrontPreviewService } from '../../../../../core/services/storefront-preview.service';
import type {
  AdminNotificationDeliveryItem,
  AdminNotificationStats,
  AdminNotificationTemplateItem,
  InAppNotificationItem,
  NotificationPagination,
} from '../../../../notifications/models/notification.models';
import { NotificationCenterService } from '../../../../notifications/services/notification-center.service';
import { AdminLayoutComponent } from '../../../layout/admin-layout';
import { AdminNotificationApiService } from '../../services/admin-notification.service';

@Component({
  selector: 'app-admin-notifications-page',
  standalone: true,
  imports: [AdminLayoutComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-admin-layout sectionTitle="Operations" pageTitle="Notifications & Email Delivery">
      <div style="display: grid; gap: 1.25rem">
        @if (stats(); as s) {
          <section
            aria-label="Notification delivery summary"
            style="
              display: grid;
              grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
              gap: 0.85rem;
            "
          >
            <div class="admin-card" style="padding: 1rem">
              <div style="font-size: 0.78rem; color: #64748b">Provider Mode</div>
              <div style="font-size: 1.25rem; font-weight: 700; margin-top: 0.25rem">
                {{ s.activeEmailProvider.toUpperCase() }}
              </div>
              <div style="font-size: 0.75rem; color: #16a34a; margin-top: 0.2rem">
                {{ s.emailProviderConfigured ? 'Configured safely' : 'Check configuration' }}
              </div>
            </div>
            <div class="admin-card" style="padding: 1rem">
              <div style="font-size: 0.78rem; color: #64748b">Accepted / Sent</div>
              <div style="font-size: 1.4rem; font-weight: 700">{{ s.sentCount }}</div>
            </div>
            <div class="admin-card" style="padding: 1rem">
              <div style="font-size: 0.78rem; color: #64748b">Provider Delivered</div>
              <div style="font-size: 1.4rem; font-weight: 700; color: #15803d">
                {{ s.deliveredCount }}
              </div>
            </div>
            <div class="admin-card" style="padding: 1rem">
              <div style="font-size: 0.78rem; color: #64748b">Failed / Retry</div>
              <div style="font-size: 1.4rem; font-weight: 700; color: #dc2626">
                {{ s.failedCount }}
              </div>
            </div>
            <div class="admin-card" style="padding: 1rem">
              <div style="font-size: 0.78rem; color: #64748b">Suppressed</div>
              <div style="font-size: 1.4rem; font-weight: 700">{{ s.suppressedCount }}</div>
              <div style="font-size: 0.74rem; color: #64748b">
                {{ s.suppressionListCount }} blocked recipients
              </div>
            </div>
            <div class="admin-card" style="padding: 1rem">
              <div style="font-size: 0.78rem; color: #64748b">Outbox Pending / DLQ</div>
              <div style="font-size: 1.4rem; font-weight: 700">
                {{ s.outboxPendingCount }} / {{ s.outboxDeadLetterCount }}
              </div>
            </div>
          </section>
        }

        <div style="display: flex; gap: 0.5rem; flex-wrap: wrap">
          <button
            type="button"
            class="admin-btn"
            [class.admin-btn--secondary]="activeTab() !== 'deliveries'"
            (click)="selectTab('deliveries')"
          >
            Delivery Logs
          </button>
          <button
            type="button"
            class="admin-btn"
            [class.admin-btn--secondary]="activeTab() !== 'alerts'"
            (click)="selectTab('alerts')"
          >
            Operational Alerts ({{ center.unreadCount() }})
          </button>
          <button
            type="button"
            class="admin-btn"
            [class.admin-btn--secondary]="activeTab() !== 'templates'"
            (click)="selectTab('templates')"
          >
            Notification Templates
          </button>
        </div>

        @if (error()) {
          <div class="auth-alert auth-alert--error" role="alert">{{ error() }}</div>
        }

        @if (activeTab() === 'deliveries') {
          <section class="admin-card" style="padding: 1.15rem">
            <div
              style="
                display: flex;
                gap: 0.65rem;
                flex-wrap: wrap;
                align-items: center;
                margin-bottom: 1rem;
              "
            >
              <input
                type="search"
                placeholder="Search recipient, event key, or error..."
                style="padding: 0.48rem 0.75rem; border: 1px solid #cbd5e1; border-radius: 0.45rem; min-width: 220px"
                [value]="searchQuery()"
                (input)="searchQuery.set($any($event.target).value)"
                (keyup.enter)="loadDeliveries(1)"
              />
              <select
                aria-label="Filter delivery status"
                style="padding: 0.48rem 0.75rem; border: 1px solid #cbd5e1; border-radius: 0.45rem"
                [value]="statusFilter()"
                (change)="onStatusFilterChange($any($event.target).value)"
              >
                <option value="all">All Statuses</option>
                <option value="queued">Queued</option>
                <option value="processing">Processing</option>
                <option value="sent">Sent</option>
                <option value="delivered">Delivered</option>
                <option value="failed">Failed</option>
                <option value="suppressed">Suppressed</option>
                <option value="cancelled">Cancelled</option>
              </select>
              <select
                aria-label="Filter delivery channel"
                style="padding: 0.48rem 0.75rem; border: 1px solid #cbd5e1; border-radius: 0.45rem"
                [value]="channelFilter()"
                (change)="onChannelFilterChange($any($event.target).value)"
              >
                <option value="all">All Channels</option>
                <option value="email">Email</option>
                <option value="in_app">In-App</option>
              </select>
              <button
                type="button"
                class="admin-btn admin-btn--secondary"
                (click)="loadDeliveries(1)"
              >
                Apply Filters
              </button>
            </div>

            @if (loadingDeliveries()) {
              <p style="color: #64748b">Loading delivery records...</p>
            } @else if (deliveries().length === 0) {
              <p style="color: #64748b">No notification delivery logs found.</p>
            } @else {
              <div style="overflow-x: auto">
                <table class="admin-table">
                  <thead>
                    <tr>
                      <th>Event</th>
                      <th>Channel</th>
                      <th>Recipient</th>
                      <th>Provider</th>
                      <th>Status</th>
                      <th>Retries</th>
                      <th>Details</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (row of deliveries(); track row.id) {
                      <tr>
                        <td>
                          <strong>{{ row.eventKey }}</strong>
                          <div style="font-size: 0.75rem; color: #64748b">{{ row.category }}</div>
                        </td>
                        <td>{{ row.channel }}</td>
                        <td>{{ row.recipientEmail || row.recipientUserId || '—' }}</td>
                        <td>{{ row.deliveryProvider }}</td>
                        <td>
                          <span>{{ row.status }}</span>
                        </td>
                        <td>{{ row.retryCount }} / {{ row.maxRetries }}</td>
                        <td style="max-width: 240px; font-size: 0.8rem; color: #475569">
                          {{ row.failureReason || row.providerMessageId || 'OK' }}
                        </td>
                        <td>
                          <div style="display: flex; gap: 0.35rem">
                            @if (row.channel === 'email' && row.status === 'failed' && canRetry()) {
                              <button
                                type="button"
                                class="admin-btn admin-btn--secondary"
                                (click)="retry(row)"
                              >
                                Retry
                              </button>
                            }
                            @if (
                              (row.status === 'queued' || row.status === 'failed') && canManage()
                            ) {
                              <button
                                type="button"
                                class="admin-btn admin-btn--secondary"
                                (click)="cancel(row)"
                              >
                                Cancel
                              </button>
                            }
                          </div>
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>

              @if (deliveryPagination(); as pg) {
                <div
                  style="
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    margin-top: 1rem;
                  "
                >
                  <span style="font-size: 0.84rem; color: #64748b">
                    Page {{ pg.page }} of {{ pg.totalPages }}
                  </span>
                  <div style="display: flex; gap: 0.5rem">
                    <button
                      type="button"
                      class="admin-btn admin-btn--secondary"
                      [disabled]="!pg.hasPreviousPage"
                      (click)="loadDeliveries(pg.page - 1)"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      class="admin-btn admin-btn--secondary"
                      [disabled]="!pg.hasNextPage"
                      (click)="loadDeliveries(pg.page + 1)"
                    >
                      Next
                    </button>
                  </div>
                </div>
              }
            }
          </section>
        }

        @if (activeTab() === 'alerts') {
          <section class="admin-card" style="padding: 1.15rem">
            <div
              style="
                display: flex;
                justify-content: space-between;
                align-items: center;
                margin-bottom: 1rem;
              "
            >
              <h2 style="margin: 0; font-size: 1.05rem">Operational Admin Notifications</h2>
              <button
                type="button"
                class="admin-btn admin-btn--secondary"
                [disabled]="!center.hasUnread()"
                (click)="markAllAlertsRead()"
              >
                Mark all read
              </button>
            </div>

            @if (alerts().length === 0) {
              <p style="color: #64748b">No operational alerts for your role.</p>
            } @else {
              <ul style="list-style: none; padding: 0; margin: 0; display: grid; gap: 0.7rem">
                @for (alert of alerts(); track alert.id) {
                  <li
                    [style.background]="alert.isRead ? '#ffffff' : '#eff6ff'"
                    style="
                      border: 1px solid #e2e8f0;
                      border-radius: 0.65rem;
                      padding: 0.85rem 1rem;
                      display: flex;
                      justify-content: space-between;
                      gap: 1rem;
                    "
                  >
                    <div>
                      <strong>{{ alert.title }}</strong>
                      <p style="margin: 0.25rem 0; font-size: 0.86rem; color: #475569">
                        {{ alert.message }}
                      </p>
                      <span style="font-size: 0.75rem; color: #64748b">
                        {{ alert.category }} · {{ center.formatRelativeTime(alert.createdAt) }}
                      </span>
                    </div>
                    @if (alert.actionUrl) {
                      <button
                        type="button"
                        class="admin-btn admin-btn--secondary"
                        (click)="openAlert(alert)"
                      >
                        Inspect
                      </button>
                    }
                  </li>
                }
              </ul>
            }
          </section>
        }

        @if (activeTab() === 'templates') {
          <section class="admin-card" style="padding: 1.15rem">
            <h2 style="margin: 0 0 0.85rem; font-size: 1.05rem">
              Notification Templates &amp; Channel Controls
            </h2>
            @if (loadingTemplates()) {
              <p style="color: #64748b">Loading templates...</p>
            } @else {
              <div style="overflow-x: auto">
                <table class="admin-table">
                  <thead>
                    <tr>
                      <th>Template</th>
                      <th>Category / Class</th>
                      <th>Subject Template</th>
                      <th>In-App</th>
                      <th>Email</th>
                      <th>Enabled</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (tpl of templates(); track tpl.id) {
                      <tr>
                        <td>
                          <strong>{{ tpl.name }}</strong>
                          <div style="font-size: 0.75rem; color: #64748b">
                            {{ tpl.templateKey }}
                          </div>
                        </td>
                        <td>{{ tpl.category }} / {{ tpl.messageClass }}</td>
                        <td style="font-size: 0.82rem; color: #334155">
                          {{ tpl.subjectTemplate }}
                        </td>
                        <td>
                          <input
                            type="checkbox"
                            aria-label="Enable in-app channel"
                            [checked]="tpl.channels.inApp"
                            [disabled]="!canManageTemplates()"
                            (change)="toggleChannel(tpl, 'inApp', $any($event.target).checked)"
                          />
                        </td>
                        <td>
                          <input
                            type="checkbox"
                            aria-label="Enable email channel"
                            [checked]="tpl.channels.email"
                            [disabled]="!canManageTemplates()"
                            (change)="toggleChannel(tpl, 'email', $any($event.target).checked)"
                          />
                        </td>
                        <td>
                          <input
                            type="checkbox"
                            aria-label="Enable template"
                            [checked]="tpl.isEnabled"
                            [disabled]="!canManageTemplates()"
                            (change)="toggleTemplate(tpl, $any($event.target).checked)"
                          />
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
          </section>
        }
      </div>
    </app-admin-layout>
  `,
})
export class AdminNotificationsPage implements OnInit {
  private readonly adminApi = inject(AdminNotificationApiService);
  protected readonly center = inject(NotificationCenterService);
  private readonly authorizationService = inject(AuthorizationService);
  private readonly seo = inject(SeoService);
  private readonly toast = inject(StorefrontPreviewService);
  private readonly router = inject(Router);

  protected readonly activeTab = signal<'deliveries' | 'alerts' | 'templates'>('deliveries');
  protected readonly stats = signal<AdminNotificationStats | null>(null);
  protected readonly deliveries = signal<readonly AdminNotificationDeliveryItem[]>([]);
  protected readonly deliveryPagination = signal<NotificationPagination | null>(null);
  protected readonly templates = signal<readonly AdminNotificationTemplateItem[]>([]);
  protected readonly alerts = computed(() => this.center.items());

  protected readonly loadingDeliveries = signal(false);
  protected readonly loadingTemplates = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly searchQuery = signal('');
  protected readonly statusFilter = signal('all');
  protected readonly channelFilter = signal('all');

  protected readonly canRetry = computed(() =>
    this.authorizationService.hasPermission('notifications:retry'),
  );
  protected readonly canManage = computed(() =>
    this.authorizationService.hasPermission('notifications:manage'),
  );
  protected readonly canManageTemplates = computed(() =>
    this.authorizationService.hasPermission('notification_templates:manage'),
  );

  public ngOnInit(): void {
    this.seo.updateMetadata({
      title: 'Notifications & Delivery | Admin',
      description: 'Manage admin operational notifications, email delivery logs, and templates.',
      canonicalPath: '/admin/notifications',
      robots: 'noindex, nofollow',
    });
    this.loadStats();
    this.loadDeliveries(1);
  }

  protected selectTab(tab: 'deliveries' | 'alerts' | 'templates'): void {
    this.activeTab.set(tab);
    if (tab === 'alerts') {
      this.center.loadNotifications({ page: 1, limit: 25 }).subscribe({ error: () => undefined });
    } else if (tab === 'templates' && this.templates().length === 0) {
      this.loadTemplates();
    }
  }

  protected loadStats(): void {
    this.adminApi.getStats().subscribe({
      next: (data) => this.stats.set(data),
      error: () => undefined,
    });
  }

  protected loadDeliveries(page: number): void {
    this.loadingDeliveries.set(true);
    this.error.set(null);
    this.adminApi
      .listDeliveries({
        status: this.statusFilter(),
        channel: this.channelFilter(),
        search: this.searchQuery(),
        page,
        limit: 20,
      })
      .subscribe({
        next: (data) => {
          this.deliveries.set(data.items);
          this.deliveryPagination.set(data.pagination);
          this.loadingDeliveries.set(false);
        },
        error: () => {
          this.error.set('Unable to load notification deliveries.');
          this.loadingDeliveries.set(false);
        },
      });
  }

  protected onStatusFilterChange(value: string): void {
    this.statusFilter.set(value);
    this.loadDeliveries(1);
  }

  protected onChannelFilterChange(value: string): void {
    this.channelFilter.set(value);
    this.loadDeliveries(1);
  }

  protected retry(row: AdminNotificationDeliveryItem): void {
    this.adminApi.retryDelivery(row.id).subscribe({
      next: (updated) => {
        this.deliveries.update((list) => list.map((d) => (d.id === updated.id ? updated : d)));
        this.toast.showToast(`Delivery ${updated.eventKey} retried (${updated.status}).`);
        this.loadStats();
      },
      error: () => this.toast.showToast('Unable to retry delivery.'),
    });
  }

  protected cancel(row: AdminNotificationDeliveryItem): void {
    this.adminApi.cancelDelivery(row.id, 'Cancelled from admin panel').subscribe({
      next: (updated) => {
        this.deliveries.update((list) => list.map((d) => (d.id === updated.id ? updated : d)));
        this.toast.showToast(`Delivery ${updated.eventKey} cancelled.`);
        this.loadStats();
      },
      error: () => this.toast.showToast('Unable to cancel delivery.'),
    });
  }

  protected loadTemplates(): void {
    this.loadingTemplates.set(true);
    this.adminApi.listTemplates().subscribe({
      next: (list) => {
        this.templates.set(list);
        this.loadingTemplates.set(false);
      },
      error: () => {
        this.error.set('Unable to load notification templates.');
        this.loadingTemplates.set(false);
      },
    });
  }

  protected toggleTemplate(tpl: AdminNotificationTemplateItem, isEnabled: boolean): void {
    this.adminApi.updateTemplate(tpl.id, { isEnabled }).subscribe({
      next: (updated) => {
        this.templates.update((list) => list.map((t) => (t.id === updated.id ? updated : t)));
        this.toast.showToast(`Template "${updated.name}" updated.`);
      },
      error: () => this.toast.showToast('Failed to update template.'),
    });
  }

  protected toggleChannel(
    tpl: AdminNotificationTemplateItem,
    channel: 'inApp' | 'email',
    enabled: boolean,
  ): void {
    this.adminApi
      .updateTemplate(tpl.id, {
        channels: {
          inApp: channel === 'inApp' ? enabled : tpl.channels.inApp,
          email: channel === 'email' ? enabled : tpl.channels.email,
        },
      })
      .subscribe({
        next: (updated) => {
          this.templates.update((list) => list.map((t) => (t.id === updated.id ? updated : t)));
          this.toast.showToast(`Channel setting updated for ${updated.name}.`);
        },
        error: () => this.toast.showToast('Failed to update template channel.'),
      });
  }

  protected markAllAlertsRead(): void {
    this.center.markAllAsRead().subscribe({ error: () => undefined });
  }

  protected openAlert(alert: InAppNotificationItem): void {
    if (!alert.isRead) {
      this.center.markAsRead(alert.id).subscribe({ error: () => undefined });
    }
    if (alert.actionUrl && alert.actionUrl.startsWith('/')) {
      void this.router.navigateByUrl(alert.actionUrl);
    }
  }
}
