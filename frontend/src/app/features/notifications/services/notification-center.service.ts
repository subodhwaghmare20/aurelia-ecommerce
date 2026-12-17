import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, PLATFORM_ID, signal } from '@angular/core';
import { map, tap, type Observable } from 'rxjs';
import { API_CONFIG } from '../../../core/config/api.config';
import type { ApiSuccessResponse } from '../../../core/models/api-response.model';
import type {
  InAppNotificationItem,
  NotificationListData,
  NotificationPagination,
} from '../models/notification.models';

@Injectable({ providedIn: 'root' })
export class NotificationCenterService {
  private readonly http = inject(HttpClient);
  private readonly apiConfig = inject(API_CONFIG);
  private readonly platformId = inject(PLATFORM_ID);

  private readonly baseUrl = `${this.apiConfig.baseUrl}/notifications`;

  public readonly items = signal<readonly InAppNotificationItem[]>([]);
  public readonly unreadCount = signal<number>(0);
  public readonly loading = signal<boolean>(false);
  public readonly error = signal<string | null>(null);
  public readonly pagination = signal<NotificationPagination | null>(null);
  public readonly realtimeConnected = signal<boolean>(false);

  public readonly hasUnread = computed(() => this.unreadCount() > 0);
  public readonly recentPreview = computed(() => this.items().slice(0, 6));

  private eventSource: EventSource | null = null;
  private pollTimer: number | null = null;
  private initializedForUserId: string | null = null;

  public initializeForUser(userId: string): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }
    if (this.initializedForUserId === userId) {
      return;
    }
    this.initializedForUserId = userId;
    this.refreshUnreadCount().subscribe({ error: () => undefined });
    this.connectRealtime();
  }

  public resetSession(): void {
    this.initializedForUserId = null;
    this.items.set([]);
    this.unreadCount.set(0);
    this.pagination.set(null);
    this.error.set(null);
    this.disconnectRealtime();
  }

  public refreshUnreadCount(): Observable<number> {
    return this.http
      .get<ApiSuccessResponse<{ unreadCount: number }>>(`${this.baseUrl}/unread-count`, {
        withCredentials: true,
      })
      .pipe(
        map((res) => res.data.unreadCount),
        tap((count) => this.unreadCount.set(count)),
      );
  }

  public loadNotifications(options?: {
    readonly page?: number;
    readonly limit?: number;
    readonly unreadOnly?: boolean;
    readonly category?: string;
    readonly syncState?: boolean;
  }): Observable<NotificationListData> {
    const page = options?.page ?? 1;
    const limit = options?.limit ?? 15;
    const params = new URLSearchParams();
    params.set('page', String(page));
    params.set('limit', String(limit));
    if (options?.unreadOnly) {
      params.set('unreadOnly', 'true');
    }
    if (options?.category && options.category !== 'all') {
      params.set('category', options.category);
    }

    if (options?.syncState !== false) {
      this.loading.set(true);
      this.error.set(null);
    }

    return this.http
      .get<ApiSuccessResponse<NotificationListData>>(`${this.baseUrl}?${params.toString()}`, {
        withCredentials: true,
      })
      .pipe(
        map((res) => res.data),
        tap({
          next: (data) => {
            this.items.set(data.items);
            this.unreadCount.set(data.unreadCount);
            this.pagination.set(data.pagination);
            this.loading.set(false);
          },
          error: () => {
            this.error.set('Unable to load notifications right now.');
            this.loading.set(false);
          },
        }),
      );
  }

  public markAsRead(notificationId: string): Observable<boolean> {
    return this.http
      .patch<ApiSuccessResponse<{ updated: boolean }>>(
        `${this.baseUrl}/${encodeURIComponent(notificationId)}/read`,
        {},
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.updated),
        tap((updated) => {
          if (!updated) {
            return;
          }
          let decremented = false;
          this.items.update((list) =>
            list.map((entry) => {
              if (entry.id === notificationId && !entry.isRead) {
                decremented = true;
                return { ...entry, isRead: true, readAt: new Date().toISOString() };
              }
              return entry;
            }),
          );
          if (decremented) {
            this.unreadCount.update((c) => Math.max(0, c - 1));
          }
        }),
      );
  }

  public markAllAsRead(): Observable<number> {
    return this.http
      .patch<ApiSuccessResponse<{ modifiedCount: number }>>(
        `${this.baseUrl}/read-all`,
        {},
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.modifiedCount),
        tap(() => {
          const now = new Date().toISOString();
          this.items.update((list) =>
            list.map((entry) => ({ ...entry, isRead: true, readAt: entry.readAt ?? now })),
          );
          this.unreadCount.set(0);
        }),
      );
  }

  public dismissNotification(notificationId: string): Observable<boolean> {
    return this.http
      .delete<ApiSuccessResponse<{ deleted: boolean }>>(
        `${this.baseUrl}/${encodeURIComponent(notificationId)}`,
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data.deleted),
        tap((deleted) => {
          if (!deleted) {
            return;
          }
          const target = this.items().find((i) => i.id === notificationId);
          this.items.update((list) => list.filter((i) => i.id !== notificationId));
          if (target && !target.isRead) {
            this.unreadCount.update((c) => Math.max(0, c - 1));
          }
        }),
      );
  }

  public unsubscribeWithToken(
    token: string,
  ): Observable<{ readonly unsubscribed: boolean; readonly scope: string }> {
    return this.http
      .post<ApiSuccessResponse<{ readonly unsubscribed: boolean; readonly scope: string }>>(
        `${this.baseUrl}/unsubscribe`,
        { token },
        { withCredentials: true },
      )
      .pipe(map((res) => res.data));
  }

  public formatRelativeTime(isoDate: string): string {
    const diffMs = Date.now() - new Date(isoDate).getTime();
    if (!Number.isFinite(diffMs) || diffMs < 60_000) {
      return 'Just now';
    }
    const mins = Math.floor(diffMs / 60_000);
    if (mins < 60) {
      return `${mins}m ago`;
    }
    const hours = Math.floor(mins / 60);
    if (hours < 24) {
      return `${hours}h ago`;
    }
    const days = Math.floor(hours / 24);
    if (days < 7) {
      return `${days}d ago`;
    }
    return new Date(isoDate).toLocaleDateString();
  }

  private connectRealtime(): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }
    this.disconnectRealtime();

    if (typeof EventSource !== 'undefined') {
      try {
        const es = new EventSource(`${this.baseUrl}/stream`, { withCredentials: true });
        es.addEventListener('connected', () => {
          this.realtimeConnected.set(true);
        });
        es.addEventListener('notification', (event: MessageEvent<string>) => {
          try {
            const incoming = JSON.parse(event.data) as InAppNotificationItem;
            this.items.update((prev) => {
              if (prev.some((n) => n.id === incoming.id)) {
                return prev;
              }
              return [incoming, ...prev];
            });
            if (!incoming.isRead) {
              this.unreadCount.update((c) => c + 1);
            }
          } catch {
            // Ignore malformed SSE payload
          }
        });
        es.onerror = () => {
          this.realtimeConnected.set(false);
        };
        this.eventSource = es;
      } catch {
        this.realtimeConnected.set(false);
      }
    }

    // Gentle periodic unread fallback polling every 45s in browser
    this.pollTimer = window.setInterval(() => {
      if (this.initializedForUserId) {
        this.refreshUnreadCount().subscribe({ error: () => undefined });
      }
    }, 45_000);
  }

  private disconnectRealtime(): void {
    if (this.eventSource) {
      this.eventSource.close();
      this.eventSource = null;
    }
    if (this.pollTimer !== null && isPlatformBrowser(this.platformId)) {
      window.clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    this.realtimeConnected.set(false);
  }
}
