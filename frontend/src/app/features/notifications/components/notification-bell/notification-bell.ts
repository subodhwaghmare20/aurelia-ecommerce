import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../../core/services/auth.service';
import type { InAppNotificationItem } from '../../models/notification.models';
import { NotificationCenterService } from '../../services/notification-center.service';

@Component({
  selector: 'app-notification-bell',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .notif-bell {
      position: relative;
      display: inline-flex;
      align-items: center;
    }
    .notif-bell__trigger {
      position: relative;
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      background: transparent;
      border: 1px solid transparent;
      border-radius: 0.5rem;
      padding: 0.45rem 0.55rem;
      cursor: pointer;
      color: inherit;
      font: inherit;
    }
    .notif-bell__trigger:hover,
    .notif-bell__trigger:focus-visible {
      border-color: rgba(15, 23, 42, 0.16);
      background: rgba(15, 23, 42, 0.04);
      outline: none;
    }
    .notif-bell__badge {
      position: absolute;
      top: 0;
      right: 0;
      min-width: 1.15rem;
      height: 1.15rem;
      padding: 0 0.28rem;
      border-radius: 999px;
      background: #dc2626;
      color: #ffffff;
      font-size: 0.68rem;
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      line-height: 1;
    }
    .notif-bell__panel {
      position: absolute;
      right: 0;
      top: calc(100% + 0.5rem);
      width: min(370px, 92vw);
      background: #ffffff;
      color: #0f172a;
      border: 1px solid #e2e8f0;
      border-radius: 0.85rem;
      box-shadow: 0 18px 40px rgba(15, 23, 42, 0.16);
      z-index: 60;
      overflow: hidden;
    }
    .notif-bell__header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0.85rem 1rem;
      border-bottom: 1px solid #e2e8f0;
      background: #f8fafc;
    }
    .notif-bell__title {
      margin: 0;
      font-size: 0.92rem;
      font-weight: 700;
    }
    .notif-bell__mark-all {
      border: none;
      background: transparent;
      color: #2563eb;
      font-size: 0.78rem;
      font-weight: 600;
      cursor: pointer;
    }
    .notif-bell__mark-all:disabled {
      opacity: 0.45;
      cursor: default;
    }
    .notif-bell__list {
      max-height: 360px;
      overflow-y: auto;
      list-style: none;
      margin: 0;
      padding: 0;
    }
    .notif-bell__item {
      border-bottom: 1px solid #f1f5f9;
      list-style: none;
    }
    .notif-bell__item-btn {
      width: 100%;
      border: none;
      background: transparent;
      text-align: left;
      font: inherit;
      color: inherit;
      display: flex;
      gap: 0.65rem;
      align-items: flex-start;
      padding: 0.8rem 1rem;
      cursor: pointer;
      transition: background 0.15s ease;
    }
    .notif-bell__item-btn:hover,
    .notif-bell__item-btn:focus-visible {
      background: #f8fafc;
      outline: none;
    }
    .notif-bell__item-btn.is-unread {
      background: #eff6ff;
    }
    .notif-bell__dot {
      width: 0.5rem;
      height: 0.5rem;
      border-radius: 999px;
      background: #2563eb;
      margin-top: 0.4rem;
      flex-shrink: 0;
    }
    .notif-bell__dot.is-read {
      background: #cbd5e1;
    }
    .notif-bell__item-body {
      flex: 1;
      min-width: 0;
    }
    .notif-bell__item-title {
      font-size: 0.84rem;
      font-weight: 600;
      margin: 0 0 0.2rem;
    }
    .notif-bell__item-msg {
      font-size: 0.78rem;
      color: #475569;
      margin: 0 0 0.3rem;
      line-height: 1.35;
    }
    .notif-bell__item-meta {
      display: flex;
      gap: 0.5rem;
      font-size: 0.72rem;
      color: #64748b;
    }
    .notif-bell__empty {
      padding: 1.5rem 1rem;
      text-align: center;
      font-size: 0.84rem;
      color: #64748b;
    }
    .notif-bell__footer {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 0.7rem 1rem;
      border-top: 1px solid #e2e8f0;
      background: #f8fafc;
      font-size: 0.8rem;
    }
    .notif-bell__link {
      color: #0f172a;
      font-weight: 600;
      text-decoration: none;
    }
    .notif-bell__link:hover {
      text-decoration: underline;
    }
  `,
  template: `
    <div class="notif-bell">
      <button
        type="button"
        class="notif-bell__trigger"
        aria-label="Toggle notifications"
        [attr.aria-expanded]="isOpen()"
        (click)="toggleDropdown()"
      >
        <svg
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          stroke-width="1.75"
          aria-hidden="true"
        >
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            d="M14.857 17.082a23.848 23.848 0 0 0 5.454-1.31A8.967 8.967 0 0 1 18 9.75V9A6 6 0 0 0 6 9v.75a8.967 8.967 0 0 1-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 0 1-5.714 0m5.714 0a3 3 0 1 1-5.714 0"
          />
        </svg>
        @if (badgeLabel()) {
          <span class="notif-bell__badge" data-testid="notification-unread-badge">
            {{ badgeLabel() }}
          </span>
        }
      </button>

      @if (isOpen()) {
        <section class="notif-bell__panel" aria-label="Recent notifications">
          <div class="notif-bell__header">
            <h2 class="notif-bell__title">Notifications ({{ center.unreadCount() }})</h2>
            <button
              type="button"
              class="notif-bell__mark-all"
              [disabled]="!center.hasUnread()"
              (click)="markAllRead()"
            >
              Mark all read
            </button>
          </div>

          @if (center.loading() && center.recentPreview().length === 0) {
            <div class="notif-bell__empty">Loading recent alerts...</div>
          } @else if (center.error()) {
            <div class="notif-bell__empty">{{ center.error() }}</div>
          } @else if (center.recentPreview().length === 0) {
            <div class="notif-bell__empty">You are completely caught up.</div>
          } @else {
            <ul class="notif-bell__list">
              @for (item of center.recentPreview(); track item.id) {
                <li class="notif-bell__item">
                  <button
                    type="button"
                    class="notif-bell__item-btn"
                    [class.is-unread]="!item.isRead"
                    (click)="openNotification(item)"
                  >
                    <span
                      class="notif-bell__dot"
                      [class.is-read]="item.isRead"
                      aria-hidden="true"
                    ></span>
                    <div class="notif-bell__item-body">
                      <p class="notif-bell__item-title">{{ item.title }}</p>
                      <p class="notif-bell__item-msg">{{ item.message }}</p>
                      <div class="notif-bell__item-meta">
                        <span>{{ item.category }}</span>
                        <span>·</span>
                        <span>{{ center.formatRelativeTime(item.createdAt) }}</span>
                      </div>
                    </div>
                  </button>
                </li>
              }
            </ul>
          }

          <div class="notif-bell__footer">
            <a [routerLink]="viewAllRoute()" class="notif-bell__link" (click)="close()">
              View all notifications
            </a>
            @if (!adminMode()) {
              <a routerLink="/account/notifications" class="notif-bell__link" (click)="close()">
                Preferences
              </a>
            }
          </div>
        </section>
      }
    </div>
  `,
})
export class NotificationBellComponent {
  private readonly authService = inject(AuthService);
  protected readonly center = inject(NotificationCenterService);
  private readonly router = inject(Router);

  public readonly adminMode = input<boolean>(false);
  protected readonly isOpen = signal(false);

  protected readonly viewAllRoute = computed(() =>
    this.adminMode() ? '/admin/notifications' : '/account/notifications/inbox',
  );

  protected readonly badgeLabel = computed(() => {
    const count = this.center.unreadCount();
    if (count <= 0) {
      return '';
    }
    return count > 99 ? '99+' : String(count);
  });

  protected toggleDropdown(): void {
    const next = !this.isOpen();
    this.isOpen.set(next);
    if (next && this.authService.user()?.emailVerified) {
      this.center.loadNotifications({ page: 1, limit: 8 }).subscribe({ error: () => undefined });
    }
  }

  protected close(): void {
    this.isOpen.set(false);
  }

  protected markAllRead(): void {
    this.center.markAllAsRead().subscribe({ error: () => undefined });
  }

  protected openNotification(item: InAppNotificationItem): void {
    if (!item.isRead) {
      this.center.markAsRead(item.id).subscribe({ error: () => undefined });
    }
    this.isOpen.set(false);
    if (item.actionUrl && item.actionUrl.startsWith('/')) {
      void this.router.navigateByUrl(item.actionUrl);
    }
  }
}
