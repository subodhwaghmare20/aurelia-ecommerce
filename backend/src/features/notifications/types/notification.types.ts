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

export type NotificationChannel = 'in_app' | 'email';

export type NotificationPriority = 'low' | 'normal' | 'high' | 'urgent';

export type NotificationMessageClass = 'transactional' | 'marketing' | 'security';

export type NotificationRelatedEntityType =
  | 'user'
  | 'order'
  | 'payment'
  | 'shipment'
  | 'return_request'
  | 'cancellation_request'
  | 'refund'
  | 'support_ticket'
  | 'product'
  | 'promotion'
  | 'coupon'
  | 'system';

export type NotificationEventKey =
  | 'user.registered'
  | 'user.email_verified'
  | 'user.password_reset_requested'
  | 'user.password_changed'
  | 'user.email_changed'
  | 'user.security_alert'
  | 'order.created'
  | 'order.confirmed'
  | 'order.processing'
  | 'order.cancelled'
  | 'payment.succeeded'
  | 'payment.failed'
  | 'shipment.created'
  | 'shipment.shipped'
  | 'shipment.tracking_updated'
  | 'shipment.delivered'
  | 'shipment.exception'
  | 'return.requested'
  | 'return.approved'
  | 'return.rejected'
  | 'return.pickup_updated'
  | 'return.received'
  | 'return.inspection_completed'
  | 'refund.initiated'
  | 'refund.succeeded'
  | 'refund.failed'
  | 'support.ticket_created'
  | 'support.ticket_replied'
  | 'support.ticket_resolved'
  | 'inventory.low_stock'
  | 'promotion.campaign_launched'
  | 'coupon.available'
  | 'system.announcement';

export type DeliveryStatus =
  'queued' | 'processing' | 'sent' | 'delivered' | 'failed' | 'cancelled' | 'suppressed';

export type OutboxStatus =
  'pending' | 'processing' | 'processed' | 'failed' | 'dead_letter' | 'cancelled';

export type SuppressionReason = 'hard_bounce' | 'spam_complaint' | 'unsubscribed' | 'admin_blocked';

export interface NotificationDeliveryDto {
  readonly id: string;
  readonly outboxEventId: string | null;
  readonly notificationId: string | null;
  readonly eventKey: string;
  readonly category: NotificationCategory;
  readonly recipientUserId: string | null;
  readonly recipientEmail: string | null;
  readonly channel: NotificationChannel;
  readonly messageClass: NotificationMessageClass;
  readonly templateKey: string;
  readonly deliveryProvider: string;
  readonly status: DeliveryStatus;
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

export interface NotificationTemplateDto {
  readonly id: string;
  readonly templateKey: string;
  readonly eventKey: string;
  readonly name: string;
  readonly description: string;
  readonly category: NotificationCategory;
  readonly messageClass: NotificationMessageClass;
  readonly channels: {
    readonly inApp: boolean;
    readonly email: boolean;
  };
  readonly isEnabled: boolean;
  readonly subjectTemplate: string;
  readonly titleTemplate: string;
  readonly updatedAt: string;
}
