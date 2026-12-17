# Module 21: Complete Notification System & Email Integration

## Architecture Overview

Notifications are decoupled from core business transactions through a **MongoDB-backed Outbox & Worker** pattern inside `backend/src/features/notifications/`:

1. **Business Event Published**: Services (`auth`, `orders`, `order-inventory`, `payments`, `shipments`, `returns`, `refunds`, `support`, `promotions`) call non-blocking `notificationDispatcherService.publishUserNotificationSafely(...)` or `publishAdminAlertSafely(...)`.
2. **Idempotent Outbox Persistence**: Events are stored in `notification_outbox_events` (`NotificationOutboxModel`) keyed by a unique `idempotencyKey`. Stale `processing` locks (>120s) recover automatically after restarts.
3. **Preference, Template & Suppression Evaluation**:
   - `NotificationTemplateModel` lets admins toggle templates (`isEnabled`) and per-channel flags (`inApp`, `email`).
   - `UserModel.notificationPreferences` governs optional transactional (`orderUpdates`, `shipmentUpdates`, `returnUpdates`, `supportUpdates`, `emailNotifications`, `inAppNotifications`) and marketing (`promotionalEmails`, `productAnnouncements`) deliveries. Security notices (`user.registered`, `user.password_reset_requested`, `user.password_changed`, `user.email_changed`, `user.security_alert`) always deliver to protect accounts.
   - `EmailSuppressionModel` suppresses non-security emails to `hard_bounce` or `spam_complaint` recipients.
4. **Channel Delivery & Retry**:
   - **In-App**: Persisted in `in_app_notifications` (`InAppNotificationModel`) and streamed live on authenticated per-user SSE (`GET /api/v1/notifications/stream`) with polling fallback.
   - **Email**: Rendered cleanly through HTML-escaped branded templates (`email-template.renderer.ts`), sent through configurable `EmailProviderInterface` (`dev`, `resend`, `smtp`, `ethereal`), and tracked in `notification_deliveries` (`NotificationDeliveryModel`) with exponential backoff retries (`retryCount` / `nextRetryAt`) and admin manual retry/cancel controls.
5. **Email Webhooks**: `POST /api/v1/webhooks/email/:provider` (mounted raw before JSON parsing) verifies signatures (Svix HMAC-SHA256 for Resend, secret header for dev tests), deduplicates via `email_webhook_events`, upgrades `sent` -> `delivered` only on provider confirmation, and records bounces/complaints into `email_suppressions`.

## Environment Configuration

Configure in `backend/.env` (never commit real secrets):

- `EMAIL_PROVIDER`: `dev` (safe non-network local outbox, default for development/test) | `resend` | `smtp` | `ethereal`
- `RESEND_API_KEY` / `EMAIL_API_KEY`: Server-side provider key or SMTP password
- `EMAIL_FROM`, `EMAIL_FROM_NAME`, `EMAIL_FROM_ADDRESS`, `EMAIL_REPLY_TO`
- `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USER` (SMTP mode)
- `EMAIL_WEBHOOK_SECRET` (Resend Svix `whsec_...` webhook secret)
- `NOTIFICATION_WORKER_ENABLED`: `true` (`false` automatically when `NODE_ENV=test`)
- `NOTIFICATION_WORKER_INTERVAL_MS`: Background worker polling cadence (default `5000`)
- `NOTIFICATION_MAX_RETRIES`: Max email retries before stopping automatic attempts (default `5`)
- `NOTIFICATION_UNSUBSCRIBE_SECRET`: HMAC key for signed promotional unsubscribe links (defaults to `JWT_REFRESH_SECRET` if omitted)
- `NOTIFICATION_REALTIME_ENABLED`: Enable/disable authenticated SSE stream (`true` default)

### Production Email Activation Checklist

1. Verify sending domain DNS records (**SPF**, **DKIM**, **DMARC**) with Resend or SMTP provider.
2. Set `EMAIL_PROVIDER=resend` (or `smtp`), `RESEND_API_KEY`, verified `EMAIL_FROM`, and `EMAIL_WEBHOOK_SECRET`.
3. Configure provider webhook endpoint to `https://<api-domain>/api/v1/webhooks/email/resend` subscribed to `email.sent`, `email.delivered`, `email.bounced`, `email.complained`, `email.opened`.
4. Confirm transactional vs marketing preferences and test promotional unsubscribe link routing to `<FRONTEND_URL>/unsubscribe?token=...`.

## API Endpoints & Permissions

### Customer & Public Endpoints

- `GET /api/v1/notifications` (supports `page`, `limit`, `unreadOnly`, `category`)
- `GET /api/v1/notifications/unread-count`
- `GET /api/v1/notifications/stream` (authenticated per-user SSE stream)
- `GET /api/v1/notifications/:notificationId`
- `PATCH|POST /api/v1/notifications/:notificationId/read`
- `PATCH|POST /api/v1/notifications/read-all`
- `DELETE /api/v1/notifications/:notificationId`
- `GET|PATCH /api/v1/users/me/notification-preferences` & `/api/v1/users/me/email-preferences` (and `/api/v1/users/me/notifications/preferences`)
- `GET|POST /api/v1/notifications/unsubscribe` (signed promotional opt-out token)
- `POST /api/v1/webhooks/email/:provider` (raw body provider webhook)

### Admin Endpoints

Protected by authentication, verified email, admin panel role, and granular RBAC permissions:

- `GET /api/v1/admin/notifications` (`notifications:read`)
- `GET /api/v1/admin/notifications/stats` (`notifications:read`)
- `GET /api/v1/admin/notification-deliveries` (`notifications:read`)
- `GET /api/v1/admin/notification-deliveries/:deliveryId` (`notifications:read`)
- `POST /api/v1/admin/notification-deliveries/:deliveryId/retry` (`notifications:retry`, CSRF)
- `POST /api/v1/admin/notification-deliveries/:deliveryId/cancel` (`notifications:manage`, CSRF)
- `GET /api/v1/admin/notification-templates` (`notifications:read`)
- `PATCH /api/v1/admin/notification-templates/:templateId` (`notification_templates:manage`, CSRF)
