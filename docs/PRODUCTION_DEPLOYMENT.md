# Production Deployment Guide — Aurelia Commerce

This guide covers building, configuring, bootstrapping, and deploying the existing Aurelia Commerce application cleanly without running destructive development seeds or exposing secrets.

---

## 1. Hosting Architecture & Artifacts Included in Repository

- **Architecture Reference:** [PRODUCTION_ARCHITECTURE.md](file:///d:/Project/E-Comm/docs/PRODUCTION_ARCHITECTURE.md)
- **Containers:** [backend/Dockerfile](file:///d:/Project/E-Comm/backend/Dockerfile) (`node:22-alpine`, non-root `node` user) and [frontend/Dockerfile](file:///d:/Project/E-Comm/frontend/Dockerfile) (`node:22-alpine`, SSR `server.mjs`, non-root `node` user)
- **Stack Orchestration:** [docker-compose.prod.yml](file:///d:/Project/E-Comm/docker-compose.prod.yml)
- **Reverse Proxy:** [deploy/nginx/default.conf](file:///d:/Project/E-Comm/deploy/nginx/default.conf)
- **CI/CD Workflow:** [.github/workflows/ci-cd.yml](file:///d:/Project/E-Comm/.github/workflows/ci-cd.yml)
- **Environment Templates:** [deploy/.env.production.example](file:///d:/Project/E-Comm/deploy/.env.production.example) and [backend/.env.example](file:///d:/Project/E-Comm/backend/.env.example)

---

## 2. Environment Separation & Secret Management

Never commit `.env`, `.env.production`, or live credentials. Supply secrets through the hosting provider's secret manager (or protected CI/CD environment variables):

1. Copy [deploy/.env.production.example](file:///d:/Project/E-Comm/deploy/.env.production.example) to your secure secret store / host `deploy/.env.production` (gitignored).
2. Generate distinct 64-char hex secrets for `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `AUDIT_HASH_SECRET`, and `NOTIFICATION_UNSUBSCRIBE_SECRET`:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
3. Startup validation in [env.config.ts](file:///d:/Project/E-Comm/backend/src/config/env.config.ts) automatically rejects placeholder values (`replace-with-`, `changeme`, `dev-`, `test-`), identical access/refresh secrets, wildcard CORS (`*`), `COOKIE_SAME_SITE=none` without `COOKIE_SECURE=true`, and mismatched `rzp_test_`/`rzp_live_` Razorpay keys.

---

## 3. Production MongoDB Setup & Non-Destructive Index Sync

1. Provision a managed **MongoDB Atlas M10+ Replica Set** (multi-document transactions require replica sets) in the same cloud region as your application containers.
2. Create a dedicated least-privilege database user (`readWrite` scoped exclusively to `aurelia_commerce_prod`). Do **not** grant cluster-wide admin roles to the application URI.
3. Restrict Network Access to your backend egress IPs / VPC Peering / Private Endpoint and require TLS (`tls=true`).
4. Enable Automated Cloud Backups / Continuous Point-in-Time Recovery in Atlas (verify backup snapshot schedule in Atlas UI before go-live).
5. Because `autoIndex` is `false` in production (`backend/src/config/database.config.ts`), ensure all schema indexes exist cleanly without touching data:
   ```bash
   NODE_ENV=production npm --prefix backend run db:sync-indexes:prod
   ```
   *(Verified across all `45` Mongoose models locally.)*
6. **CRITICAL:** Never run `npm --prefix backend run seed` against production. Development catalog/sample fixtures are strictly for local/staging testing.

---

## 4. Initial One-Time Super-Admin Bootstrap

Public registration strictly prevents privileged roles (`roles`, `role`). Create the single initial `super_admin` safely via [bootstrap-super-admin.ts](file:///d:/Project/E-Comm/backend/src/scripts/bootstrap-super-admin.ts):

```bash
NODE_ENV=production \
BOOTSTRAP_SUPER_ADMIN_FIRST_NAME="Platform" \
BOOTSTRAP_SUPER_ADMIN_LAST_NAME="Administrator" \
BOOTSTRAP_SUPER_ADMIN_EMAIL="admin@example.com" \
BOOTSTRAP_SUPER_ADMIN_MOBILE="+919000000000" \
BOOTSTRAP_SUPER_ADMIN_PASSWORD="<strong-one-time-password>" \
node backend/dist/scripts/bootstrap-super-admin.js
```

- Permanently locks once `super_admin` count > 0 (`Bootstrap blocked: a super_admin account already exists`).
- Immediately remove `BOOTSTRAP_SUPER_ADMIN_*` variables from environment/shell history after initialization.

---

## 5. Backend, Frontend SSR & Reverse Proxy Deployment Steps

### Option A — Containerized Deployment (`docker-compose.prod.yml`)
```bash
# 1. Place protected secrets in deploy/.env.production
# 2. Build and launch backend, frontend-ssr, and nginx proxy cleanly
docker compose -f docker-compose.prod.yml up -d --build

# 3. Verify non-destructive index creation inside the healthy backend container
docker compose -f docker-compose.prod.yml exec backend npm run db:sync-indexes:prod

# 4. Run one-time super-admin bootstrap (first deploy only)
docker compose -f docker-compose.prod.yml exec backend node dist/scripts/bootstrap-super-admin.js
```

### Option B — Managed Node.js PaaS (Separate Services, e.g., Render / Railway / Cloud Run)
1. **Backend Service:**
   - Root/Build: `npm --prefix backend ci && npm --prefix backend run build`
   - Start: `NODE_ENV=production node backend/dist/server.js`
   - Health Check Path: `/api/v1/health` (`200 OK` when DB connected, `503` otherwise)
   - Set `TRUST_PROXY=1`, `FRONTEND_URL=https://shop.example.com`, `PUBLIC_SITE_URL=https://shop.example.com`
2. **Frontend SSR Service:**
   - Build: `npm --prefix frontend ci && npm --prefix frontend run build`
   - Start: `NODE_ENV=production node frontend/dist/frontend/server/server.mjs`
   - Health Check Path: `/health`
   - Runtime Env: `PORT=4000`, `SSR_API_BASE_URL=https://api.example.com/api/v1` (or internal service URL), `PUBLIC_API_BASE_URL=https://api.example.com/api/v1`

---

## 6. Domain, DNS & SSL Configuration (Manual Provider Steps)

Configure these records with your DNS provider / TLS edge (not automated from the repository):
1. `A` / `ALIAS` or `CNAME` for root domain `example.com` / `shop.example.com` -> edge load balancer / proxy IP.
2. Optional `CNAME` for `www.shop.example.com` -> canonical `shop.example.com` (301 redirect `www` -> apex or vice versa).
3. If using separate API subdomain, `CNAME` for `api.example.com` -> backend ingress endpoint, plus `COOKIE_DOMAIN=.example.com` (or `COOKIE_SAME_SITE=none; COOKIE_SECURE=true`).
4. Provision TLS certificates (Let's Encrypt Certbot or Cloudflare/Cloud LB managed SSL), force `HTTP -> HTTPS` permanent redirects, and verify HSTS header (`envConfig.isProduction && envConfig.cookieSecure`).

---

## 7. Object Storage, Payments & Email Configuration

### Persistent Storage (`MEDIA_STORAGE_PROVIDER`)
- If using `docker-compose.prod.yml` on a single node, `aurelia_public_uploads` and `aurelia_private_uploads` volumes persist media across container rebuilds.
- For horizontally scaled or stateless containers (Render/Cloud Run/ECS), wire an S3/R2 `StorageProvider` implementation matching `StorageProvider` (`backend/src/storage/storage-provider.interface.ts`), configure `MEDIA_STORAGE_PROVIDER=s3`, `MEDIA_S3_BUCKET`, `MEDIA_S3_REGION`, and `MEDIA_CLOUD_CDN_BASE_URL`, and restrict bucket public access to product/category/brand prefixes while keeping `support/`, `returns/`, and `inspections/` objects private behind authenticated presigned/streamed access.

### Payment Gateway (`RAZORPAY_*`)
- Deployed defaults use `PAYMENT_ENVIRONMENT=test` (`rzp_test_*`).
- **Manual Live Activation Checklist:**
  1. Complete Razorpay live business KYC approval.
  2. Configure live webhook endpoint `https://shop.example.com/api/v1/webhooks/razorpay` (subscribing to `payment.captured`, `payment.failed`, `refund.processed`) in Razorpay Dashboard.
  3. Set live secrets (`PAYMENT_ENVIRONMENT=live`, `RAZORPAY_KEY_ID=rzp_live_...`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`) and `ANALYTICS_EXCLUDE_TEST_PAYMENTS=true`.
  4. Never switch to live mode automatically or charge real customer cards for smoke verification.

### Transactional Email (`EMAIL_PROVIDER`)
- Set `EMAIL_PROVIDER=resend` (or `smtp`), configure `RESEND_API_KEY`, verified sender domain (`EMAIL_FROM_ADDRESS`), and `EMAIL_WEBHOOK_SECRET`.
- Configure **SPF**, **DKIM**, and **DMARC** TXT records at your DNS provider for the sending domain before enabling live customer notifications.

---

## 8. Background Jobs & Workers

`backend/dist/server.js` automatically runs two graceful, `.unref()`-safe background workers unless disabled:
- `NotificationDispatcherService` (`NOTIFICATION_WORKER_ENABLED=true`, interval `5000ms`): polls `NotificationOutboxModel` with atomic claim locking, retries transient failures up to `NOTIFICATION_MAX_RETRIES`, and records delivery attempts.
- `ProductionMaintenanceService` (`MAINTENANCE_WORKER_ENABLED=true`, interval `300000ms`): expires lapsed `CheckoutSessionModel` documents, releases held pending `CouponRedemptionModel` reservations so `currentUsageCount` never leaks quota, and transitions overdue coupons/campaigns to `expired`.
- MongoDB TTL indexes handle automatic expiration for `Cart`, `CheckoutSession` (`+24h`), `RefreshSession` (`+24h`), `InAppNotification`, and `AuthAuditLog` (`AUDIT_RETENTION_DAYS`).

---

## 9. CI/CD Release & Rollback Procedure

- **Automated Pipeline:** [.github/workflows/ci-cd.yml](file:///d:/Project/E-Comm/.github/workflows/ci-cd.yml) enforces: `npm ci` -> `format:check` -> `typecheck` -> `lint` -> backend Vitest -> frontend Vitest -> production builds -> `npm run audit:security` -> Docker build checks -> guarded `production` environment deployment + smoke `curl` checks.
- **Rollback Steps:**
  1. Re-point the container tag / PaaS release to the previously known-good git SHA image (`aurelia-backend:<prev-sha>`, `aurelia-frontend-ssr:<prev-sha>`).
  2. Verify `/api/v1/health` (`200 OK`) and SSR `/health` (`200 OK`).
  3. Because database index scripts are strictly additive (`createIndexes()`), previous application releases remain backward-compatible without destructive rollbacks.
