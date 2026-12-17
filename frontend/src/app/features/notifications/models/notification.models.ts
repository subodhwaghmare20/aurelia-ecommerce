export type NotificationCategory =
  | 'account'
  | 'security'
  | 'orders'
  | 'payments'
  | 'shipping'
  | 'returns'
  | 'refunds'
  | 'support'
  | 'promotions'
  | 'system';

export type NotificationPriority = 'low' | 'normal' | 'high' | 'urgent';

export interface InAppNotificationItem {
  readonly id: string;
  readonly eventType: string;
  readonly category: NotificationCategory;
  readonly title: string;
  readonly message: string;
  readonly description: string | null;
  readonly entityType: string;
  readonly entityId: string;
  readonly actionUrl: string | null;
  readonly priority: NotificationPriority;
  readonly isRead: boolean;
  readonly readAt: string | null;
  readonly createdAt: string;
}

export interface NotificationPagination {
  readonly page: number;
  readonly limit: number;
  readonly totalItems: number;
  readonly totalPages: number;
  readonly hasNextPage: boolean;
  readonly hasPreviousPage: boolean;
}

export interface NotificationListData {
  readonly items: readonly InAppNotificationItem[];
  readonly unreadCount: number;
  readonly pagination: NotificationPagination;
}

export interface AdminNotificationStats {
  readonly totalDeliveries: number;
  readonly sentCount: number;
  readonly deliveredCount: number;
  readonly failedCount: number;
  readonly queuedCount: number;
  readonly suppressedCount: number;
  readonly cancelledCount: number;
  readonly outboxPendingCount: number;
  readonly outboxDeadLetterCount: number;
  readonly suppressionListCount: number;
  readonly activeEmailProvider: string;
  readonly emailProviderConfigured: boolean;
}

export interface AdminNotificationDeliveryItem {
  readonly id: string;
  readonly outboxEventId: string | null;
  readonly eventKey: string;
  readonly category: NotificationCategory;
  readonly recipientUserId: string | null;
  readonly recipientEmail: string | null;
  readonly channel: 'in_app' | 'email';
  readonly messageClass: 'transactional' | 'marketing' | 'security';
  readonly templateKey: string;
  readonly deliveryProvider: string;
  readonly status:
    'queued' | 'processing' | 'sent' | 'delivered' | 'failed' | 'cancelled' | 'suppressed';
  readonly retryCount: number;
  readonly maxRetries: number;
  readonly nextRetryAt: string | null;
  readonly providerMessageId: string | null;
  readonly failureReason: string | null;
  readonly sentAt: string | null;
  readonly deliveredAt: string | null;
  readonly openedAt: string | null;
  readonly cancelledAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface AdminNotificationTemplateItem {
  readonly id: string;
  readonly templateKey: string;
  readonly eventKey: string;
  readonly name: string;
  readonly description: string;
  readonly category: NotificationCategory;
  readonly messageClass: 'transactional' | 'marketing' | 'security';
  readonly channels: {
    readonly inApp: boolean;
    readonly email: boolean;
  };
  readonly isEnabled: boolean;
  readonly subjectTemplate: string;
  readonly titleTemplate: string;
  readonly updatedAt: string;
}
