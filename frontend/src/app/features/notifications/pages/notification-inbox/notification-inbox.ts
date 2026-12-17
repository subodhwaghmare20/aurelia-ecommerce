import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  type OnInit,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { SeoService } from '../../../../core/services/seo.service';
import { AccountShell } from '../../../account/components/account-shell/account-shell';
import type { InAppNotificationItem, NotificationCategory } from '../../models/notification.models';
import { NotificationCenterService } from '../../services/notification-center.service';

const CATEGORY_FILTERS: readonly { readonly value: string; readonly label: string }[] = [
  { value: 'all', label: 'All Categories' },
  { value: 'orders', label: 'Orders' },
  { value: 'payments', label: 'Payments' },
  { value: 'shipping', label: 'Shipping' },
  { value: 'returns', label: 'Returns' },
  { value: 'refunds', label: 'Refunds' },
  { value: 'support', label: 'Support' },
  { value: 'security', label: 'Security' },
  { value: 'promotions', label: 'Promotions' },
];

@Component({
  selector: 'app-notification-inbox-page',
  standalone: true,
  imports: [AccountShell, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-account-shell [loading]="loading()">
      <div class="acct-card">
        <div
          style="
            display: flex;
            flex-wrap: wrap;
            justify-content: space-between;
            align-items: center;
            gap: 0.75rem;
            margin-bottom: 1rem;
          "
        >
          <div>
            <h2 class="acct-card__title" style="margin-bottom: 0.25rem">Notification Inbox</h2>
            <p class="acct-card__desc" style="margin: 0">
              View account, order, shipping, refund, and support updates ({{ center.unreadCount() }}
              unread).
            </p>
          </div>
          <div style="display: flex; gap: 0.5rem; flex-wrap: wrap">
            <a
              routerLink="/account/notifications"
              class="auth-btn auth-btn--secondary"
              style="width: auto"
            >
              Preferences
            </a>
            <button
              type="button"
              class="auth-btn"
              style="width: auto"
              [disabled]="!center.hasUnread()"
              (click)="markAllRead()"
            >
              Mark All Read
            </button>
          </div>
        </div>

        <div
          style="
            display: flex;
            flex-wrap: wrap;
            gap: 0.75rem;
            align-items: center;
            margin-bottom: 1rem;
          "
        >
          <select
            aria-label="Filter notifications by category"
            style="
              padding: 0.5rem 0.75rem;
              border: 1px solid #cbd5e1;
              border-radius: 0.5rem;
              background: #fff;
            "
            [value]="selectedCategory()"
            (change)="onCategoryChange($any($event.target).value)"
          >
            @for (cat of categoryFilters; track cat.value) {
              <option [value]="cat.value">{{ cat.label }}</option>
            }
          </select>

          <label style="display: inline-flex; align-items: center; gap: 0.4rem; font-size: 0.9rem">
            <input
              type="checkbox"
              [checked]="unreadOnly()"
              (change)="toggleUnreadOnly($any($event.target).checked)"
            />
            Unread only
          </label>
        </div>

        @if (error()) {
          <div class="auth-alert auth-alert--error" role="alert" style="margin-bottom: 1rem">
            {{ error() }}
          </div>
        }

        @if (loading()) {
          <div class="acct-skeleton" style="height: 200px"></div>
        } @else if (items().length === 0) {
          <div
            style="
              padding: 2rem;
              text-align: center;
              border: 1px dashed #cbd5e1;
              border-radius: 0.75rem;
              color: #64748b;
            "
          >
            No notifications match this filter.
          </div>
        } @else {
          <ul style="list-style: none; margin: 0; padding: 0; display: grid; gap: 0.75rem">
            @for (item of items(); track item.id) {
              <li
                [style.background]="item.isRead ? '#ffffff' : '#eff6ff'"
                style="
                  border: 1px solid #e2e8f0;
                  border-radius: 0.75rem;
                  padding: 1rem;
                  display: flex;
                  justify-content: space-between;
                  gap: 1rem;
                  align-items: flex-start;
                "
              >
                <div style="min-width: 0; flex: 1">
                  <div
                    style="
                      display: flex;
                      gap: 0.5rem;
                      align-items: center;
                      margin-bottom: 0.35rem;
                      flex-wrap: wrap;
                    "
                  >
                    <span
                      style="
                        font-size: 0.72rem;
                        text-transform: uppercase;
                        letter-spacing: 0.04em;
                        padding: 0.15rem 0.45rem;
                        border-radius: 999px;
                        background: #e2e8f0;
                        color: #1e293b;
                        font-weight: 700;
                      "
                    >
                      {{ item.category }}
                    </span>
                    <span style="font-size: 0.78rem; color: #64748b">
                      {{ center.formatRelativeTime(item.createdAt) }}
                    </span>
                    @if (!item.isRead) {
                      <span style="font-size: 0.75rem; font-weight: 700; color: #2563eb">New</span>
                    }
                  </div>
                  <h3 style="margin: 0 0 0.25rem; font-size: 0.98rem; color: #0f172a">
                    {{ item.title }}
                  </h3>
                  <p style="margin: 0 0 0.5rem; font-size: 0.88rem; color: #475569">
                    {{ item.message }}
                  </p>
                  @if (item.actionUrl) {
                    <button
                      type="button"
                      class="auth-btn auth-btn--secondary"
                      style="width: auto; padding: 0.35rem 0.75rem; font-size: 0.82rem"
                      (click)="openItem(item)"
                    >
                      Open Details
                    </button>
                  }
                </div>

                <div style="display: flex; gap: 0.4rem; flex-shrink: 0">
                  @if (!item.isRead) {
                    <button
                      type="button"
                      class="auth-btn auth-btn--secondary"
                      style="width: auto; padding: 0.35rem 0.65rem; font-size: 0.78rem"
                      (click)="markRead(item)"
                    >
                      Mark Read
                    </button>
                  }
                  <button
                    type="button"
                    class="auth-btn auth-btn--secondary"
                    style="width: auto; padding: 0.35rem 0.65rem; font-size: 0.78rem"
                    (click)="dismiss(item)"
                  >
                    Dismiss
                  </button>
                </div>
              </li>
            }
          </ul>

          @if (pagination(); as pg) {
            <div
              style="
                display: flex;
                justify-content: space-between;
                align-items: center;
                margin-top: 1.25rem;
              "
            >
              <span style="font-size: 0.85rem; color: #64748b">
                Page {{ pg.page }} of {{ pg.totalPages }} ({{ pg.totalItems }} total)
              </span>
              <div style="display: flex; gap: 0.5rem">
                <button
                  type="button"
                  class="auth-btn auth-btn--secondary"
                  style="width: auto"
                  [disabled]="!pg.hasPreviousPage"
                  (click)="loadPage(pg.page - 1)"
                >
                  Previous
                </button>
                <button
                  type="button"
                  class="auth-btn auth-btn--secondary"
                  style="width: auto"
                  [disabled]="!pg.hasNextPage"
                  (click)="loadPage(pg.page + 1)"
                >
                  Next
                </button>
              </div>
            </div>
          }
        }
      </div>
    </app-account-shell>
  `,
})
export class NotificationInboxPage implements OnInit {
  protected readonly center = inject(NotificationCenterService);
  private readonly seoService = inject(SeoService);
  private readonly router = inject(Router);

  protected readonly categoryFilters = CATEGORY_FILTERS;
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly selectedCategory = signal<string>('all');
  protected readonly unreadOnly = signal<boolean>(false);
  protected readonly currentPage = signal<number>(1);
  protected readonly items = computed(() => this.center.items());
  protected readonly pagination = computed(() => this.center.pagination());

  public ngOnInit(): void {
    this.seoService.updateMetadata({
      title: 'Notification Inbox | Aurelia Commerce',
      description: 'Review your account, order, shipping, refund, and support notifications.',
      canonicalPath: '/account/notifications/inbox',
      robots: 'noindex, nofollow',
    });
    this.loadPage(1);
  }

  protected loadPage(page: number): void {
    this.currentPage.set(page);
    this.loading.set(true);
    this.error.set(null);
    this.center
      .loadNotifications({
        page,
        limit: 15,
        unreadOnly: this.unreadOnly(),
        category: this.selectedCategory() as NotificationCategory | 'all',
      })
      .subscribe({
        next: () => {
          this.loading.set(false);
        },
        error: () => {
          this.error.set('Unable to load notifications.');
          this.loading.set(false);
        },
      });
  }

  protected onCategoryChange(value: string): void {
    this.selectedCategory.set(value);
    this.loadPage(1);
  }

  protected toggleUnreadOnly(checked: boolean): void {
    this.unreadOnly.set(checked);
    this.loadPage(1);
  }

  protected markRead(item: InAppNotificationItem): void {
    this.center.markAsRead(item.id).subscribe({ error: () => undefined });
  }

  protected markAllRead(): void {
    this.center.markAllAsRead().subscribe({ error: () => undefined });
  }

  protected dismiss(item: InAppNotificationItem): void {
    this.center.dismissNotification(item.id).subscribe({ error: () => undefined });
  }

  protected openItem(item: InAppNotificationItem): void {
    if (!item.isRead) {
      this.center.markAsRead(item.id).subscribe({ error: () => undefined });
    }
    if (item.actionUrl && item.actionUrl.startsWith('/')) {
      void this.router.navigateByUrl(item.actionUrl);
    }
  }
}
