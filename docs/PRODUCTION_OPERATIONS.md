# Production Operations & Incident Runbook — Aurelia Commerce

This runbook documents day-2 operations, observability, backup/restore verification, secret rotation, and incident response for Aurelia Commerce.

---

## 1. Service Health & Application Restarts

### Readiness Endpoints
- **Backend API & DB Health:** `GET /api/v1/health`
  - Returns HTTP `200` with `apiStatus: "operational"` and `databaseStatus: "connected"` when MongoDB ping succeeds.
  - Returns HTTP `503 Service Unavailable` when MongoDB is unreachable/disconnected (safe for container/load-balancer readiness checks; zero secrets exposed).
- **Frontend SSR Health:** `GET /health` on SSR server (`:4000`)
  - Returns HTTP `200` JSON (`{ status: "running", service: "frontend-ssr" }`).

### Graceful Restart Procedure
Both Express (`backend/dist/server.js`) and Angular SSR (`frontend/dist/frontend/server/server.mjs`) handle `SIGTERM`/`SIGINT` by closing HTTP listeners, stopping background workers (`NotificationDispatcherService`, `ProductionMaintenanceService`, SSE heartbeats), and closing Mongoose connections before exit:

```bash
# Containerized restart (rolling/graceful)
docker compose -f docker-compose.prod.yml restart backend frontend-ssr
```

---

## 2. Log Access & Monitoring

### Structured Request & Security Telemetry
- **Correlation Tracking:** Every HTTP request gets or propagates `X-Correlation-Id` ([request-logger.middleware.ts](file:///d:/Project/E-Comm/backend/src/middlewares/request-logger.middleware.ts)) and records in-memory rolling latency/slow-request metrics visible under Admin `/admin/analytics?tab=performance`.
- **SSR Latency:** Every SSR response emits `Server-Timing: ssr;dur=<ms>` for edge/browser inspection.
- **Audit Integrity:** Security and administrative actions append to `AuthAuditLogModel` (`AUDIT_RETENTION_DAYS`, tamper-evident hash chaining verified via `/admin/security/audit-logs`).

### Accessing Container Logs
```bash
docker compose -f docker-compose.prod.yml logs -f --tail=200 backend
docker compose -f docker-compose.prod.yml logs -f --tail=200 frontend-ssr
docker compose -f docker-compose.prod.yml logs -f --tail=200 nginx
```

### Mandatory Production Alerts to Configure in External Monitoring (UptimeRobot / Better Stack / CloudWatch / Grafana)
1. **API Down / DB Degraded:** Alert if `GET https://shop.example.com/api/v1/health` returns non-200 or times out for > 60s.
2. **SSR Down:** Alert if `GET https://shop.example.com/` returns 5xx or times out.
3. **Payment Webhook / Refund Failures:** Monitor `PaymentEvent` failures, `Webhook` signature rejections, and `5xx` spikes via log-based metrics and `/admin/security`.
4. **Notification Queue Backlog:** Monitor `NotificationOutbox` items in `failed` / repeated retry states in admin notifications.

---

## 3. Database Backup & Restoration Procedure

1. **Automated Backups (Managed Atlas):**
   - Configure MongoDB Atlas Cloud Backups (daily snapshots retained 30 days + continuous oplog/PITR when on M10+).
   - Never run `mongodump` / restore directly onto production collections without staging verification.
2. **Manual Encrypted Export Backup (Fallback/Self-Hosted):**
   ```bash
   mongodump --uri="$PROD_MONGODB_URI" --gzip --archive="aurelia-backup-$(date +%F).gz"
   ```
   Store archives in encrypted, access-restricted object storage (AES-256 / SSE-KMS).
3. **Safe Restoration Procedure (Staging Verification First):**
   - **CRITICAL:** Never restore directly over the live production database first.
   - Restore to an isolated staging database (`aurelia_commerce_staging`):
     ```bash
     mongorestore --uri="$STAGING_MONGODB_URI" --gzip --archive="aurelia-backup-YYYY-MM-DD.gz" --drop
     ```
   - Verify post-restore collection counts (`users`, `products`, `orders`, `payments`, `inventoryitems`), run `db:sync-indexes:prod`, verify audit hash chain integrity via `/admin/security/audit-logs`, and smoke-test order/inventory integrity before promoting or cutting over DNS/URI.

---

## 4. Storage Maintenance & Backup

- Enable bucket versioning and lifecycle expiration on incomplete multipart uploads for `MEDIA_S3_BUCKET`.
- Restrict bucket policy so public read applies only to `products/`, `categories/`, `brands/`, `promotions/`, `avatars/`, and `reviews/` prefixes (if CDN-served), while keeping `support/`, `returns/`, and `inspections/` objects strictly private.
- When running local Docker persistent volumes (`aurelia_public_uploads`, `aurelia_private_uploads`), schedule snapshot backups of the host/cloud volume alongside database snapshots.

---

## 5. Secret Rotation Policy

1. **JWT Keys (`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`):**
   - Rotate during planned low-traffic windows (`JWT_ACCESS_EXPIRY=15m` expires short-lived tokens naturally; rotating refresh secrets requires re-authentication or invalidating active `RefreshSession` docs).
2. **Payment & Email Keys (`RAZORPAY_*`, `RESEND_API_KEY`, `EMAIL_WEBHOOK_SECRET`):**
   - Generate secondary webhook/API secret in provider console, update server secrets, restart backend gracefully, then revoke old secret.
3. **Audit & Unsubscribe Secrets (`AUDIT_HASH_SECRET`, `NOTIFICATION_UNSUBSCRIBE_SECRET`):**
   - Preserve read compatibility when rotating signing keys or run integrity checkpointing beforehand.

---

## 6. Dependency Updates & Incident Troubleshooting

- **Weekly/Release Security Hygiene:** Run `npm run audit:security` (`--omit=dev`) cleanly on locked lockfiles (`package-lock.json`); apply patches via PRs verified against CI (`npm run qa:all`).
- **Common Production Triage:**
  - *`503 Service Unavailable` on `/api/v1/health`:* Verify Atlas IP allowlist, TLS URI credentials, and replica-set primary election.
  - *Repeated `401` / CSRF mismatch behind proxy:* Confirm `TRUST_PROXY=1`, `X-Forwarded-Proto=https`, matching `FRONTEND_URL`, and `COOKIE_SECURE=true` / `COOKIE_DOMAIN` alignment across SSR and API domains.
  - *Coupon quota stuck after unpaid checkout:* Confirm `MAINTENANCE_WORKER_ENABLED=true` in backend logs; inspect `ProductionMaintenance` sweep output.
  - *Razorpay webhook `400`/`401`:* Confirm raw request body reaches `/api/v1/webhooks/*` unmodified (mounted before `express.json()` in `app.ts`) and `RAZORPAY_WEBHOOK_SECRET` matches Razorpay Dashboard.
