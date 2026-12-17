# Production Architecture — Aurelia Commerce

**Platform:** Full-Stack MEAN E-Commerce Platform (Angular 22 SSR + Express 5 / Node 22 + MongoDB / Mongoose 9)  
**Topology Strategy:** Containerized Two-Tier Application + Reverse Proxy + Managed Database & Object Storage

---

## 1. Hosting & Provider Evaluation

Because the storefront uses **Angular 22 Server-Side Rendering (`@angular/ssr`)**, static-only CDNs (GitHub Pages, standard static S3 website buckets, or pure static hosting plans) cannot execute `frontend/dist/frontend/server/server.mjs` and would break dynamic SEO metadata, JSON-LD injection, canonicals, server-side API hydration, and dynamic 404 HTTP status codes.

Selected production stack based on Node 22 compatibility, persistent worker execution, TLS/cookie behavior, operational predictability, and cost efficiency:

| Layer | Selected Component / Provider | Rationale |
|---|---|---|
| **DNS, TLS Edge & CDN** | Cloudflare / Cloud Load Balancer | Terminates HTTPS (`TLS 1.2+`), enforces HTTP -> HTTPS redirects, accelerates static assets, protects origin IPs. |
| **Ingress / Reverse Proxy** | Nginx (`nginx:1.27-alpine` in `deploy/nginx/default.conf`) or Managed Platform Router | Unifies `https://shop.example.com` so `/api/*`, `/uploads/*`, and SSR pages share a same-origin surface, avoiding third-party cookie friction (`SameSite=Lax`) and extra CORS preflights. |
| **Frontend SSR Server** | Node 22 (`frontend/Dockerfile`, port `4000`) on Container PaaS / VM (e.g., Render Web Service, Railway, Fly.io, AWS ECS, or Docker Compose VPS) | Executes compiled `dist/frontend/server/server.mjs` using `AngularNodeAppEngine`, honors `TransferState` runtime URLs (`SSR_API_BASE_URL` / `PUBLIC_API_BASE_URL`), proxies `/robots.txt` + `/sitemap*.xml`, and exposes `/health`. |
| **Backend API & Workers** | Node 22 Express 5 (`backend/Dockerfile`, port `5000`) | Runs `dist/server.js`, exposes REST APIs (`/api/v1/*`) + raw-body webhooks (`/api/v1/webhooks/*`), runs `NotificationDispatcherService` outbox worker and `ProductionMaintenanceService` sweep cleanly in-process (or single-worker replica with leader lock / dedicated worker replica). |
| **Managed Database** | MongoDB Atlas (M10+ Replica Set in production, TLS required) | Required for multi-document ACID transactions (`executeWithOptionalTransaction`), MongoDB TTL expiration indexes, automated continuous snapshots, and strict IP allowlists. |
| **Object Storage** | Amazon S3 / Cloudflare R2 (`MEDIA_STORAGE_PROVIDER=s3`) or persistent mounted volume (`/app/backend/uploads`, `/app/backend/private-uploads`) | Prevents ephemeral container disk loss on redeploy; note runtime writes default to `LocalStorageProvider` unless an S3/R2 adapter is wired when migrating off persistent disk. |
| **Payments** | Razorpay (`PAYMENT_ENVIRONMENT=test` until KYC & live keys approved) | Server-side order creation, cryptographic signature checks, raw-body webhook deduplication. |
| **Transactional Email** | Resend (`EMAIL_PROVIDER=resend`) or authenticated SMTP | Separated from synchronous request paths via `NotificationOutboxModel` queue with retry backoff. |

---

## 2. System Topology & Request Flow Diagram

```mermaid
flowchart LR
  User["Customer / Admin Browser"] --> Edge["CDN + TLS Edge HTTPS"]
  Crawler["Search Crawlers"] --> Edge
  Razorpay["Razorpay Webhooks"] --> Edge

  Edge --> Proxy["Nginx Reverse Proxy (deploy/nginx/default.conf)"]

  Proxy -->|"SSR pages, /robots.txt, /sitemap*.xml, static JS/CSS"| SSR["Angular SSR Server (:4000)"]
  Proxy -->|"/api/v1/*, /api/v1/webhooks/*, /uploads/*"| API["Express 5 Backend (:5000)"]

  SSR -->|"Internal SSR API fetch (SSR_API_BASE_URL)"| API
  API -->|"TLS connection pool (maxPoolSize=10)"| DB["MongoDB Atlas Replica Set"]
  API -->|"Outbox & Maintenance Workers"| Workers["Notification + Maintenance Timers"]
  API -->|"HTTPS SDK"| Pay["Razorpay API"]
  API -->|"HTTPS API"| Mail["Resend / SMTP Provider"]
```

---

## 3. Service Responsibilities

### Nginx Reverse Proxy ([default.conf](file:///d:/Project/E-Comm/deploy/nginx/default.conf))
- Preserves `Host`, `X-Real-IP`, `X-Forwarded-For`, `X-Forwarded-Proto`, and `X-Forwarded-Host` for Express (`trust proxy = 1`) and Angular SSR canonical links.
- Routes `/api/` and `/uploads/` directly to `backend:5000` and sets long-lived `immutable` browser caching only on fingerprinted static bundles (`.js`, `.css`, `.woff2`, media).
- Delegates SSR HTML cacheability strictly to Express SSR response headers (`no-store, private` for private/authenticated routes; short public SWR for anonymous catalog pages).

### Angular SSR Server ([server.ts](file:///d:/Project/E-Comm/frontend/src/server.ts), [api.config.ts](file:///d:/Project/E-Comm/frontend/src/app/core/config/api.config.ts))
- Forwards incoming `cookie` headers during SSR ONLY for credentialed private requests (`auth.interceptor.ts`) so SSR remains request-isolated per visitor.
- Injects `PUBLIC_API_BASE_URL` cleanly via Angular `TransferState` (`aurelia_public_api_base_url`) during SSR so the browser hydrates with the exact environment API base URL without rebuilding Docker images.
- Serves `/health` (`200 OK`) for container readiness probes and handles `SIGINT`/`SIGTERM` gracefully.

### Express Backend ([app.ts](file:///d:/Project/E-Comm/backend/src/app.ts), [server.ts](file:///d:/Project/E-Comm/backend/src/server.ts))
- Validates cryptographic secrets, CORS origins (no `*`), cookie flags (`COOKIE_SECURE=true`), and Razorpay mode alignment at boot (`env.config.ts`).
- Exposes `GET /api/v1/health` returning `200` when MongoDB ping succeeds or `503` when degraded, without leaking credentials.
- Runs in-process `NotificationDispatcherService` outbox worker and `ProductionMaintenanceService` sweep (`backend/src/services/production-maintenance.service.ts`) with `.unref()` and coordinated `SIGTERM`/`SIGINT` shutdown.

---

## 4. Deployment Dependencies & Scaling Notes

1. **Single-Origin vs Subdomain Cookies:** Using Nginx same-origin ingress (`https://shop.example.com` + `PUBLIC_API_BASE_URL=/api/v1`) keeps cookies first-party (`COOKIE_SAME_SITE=lax`, `COOKIE_SECURE=true`). If hosting API on a separate subdomain (`https://api.example.com`), set `COOKIE_DOMAIN=.example.com` or `COOKIE_SAME_SITE=none` + `COOKIE_SECURE=true`, and add `https://shop.example.com` to `FRONTEND_URL`.
2. **Background Worker Concurrency:** `NotificationOutboxModel` uses atomic claim locking and `ProductionMaintenanceService` queries idempotently; however, running a single backend worker or moving the maintenance/notification loop to a dedicated worker container avoids duplicate periodic sweeps when horizontally scaling web replicas.
3. **Database Index Lifecycle:** `database.config.ts` disables Mongoose `autoIndex` when `NODE_ENV=production`. Run `npm --prefix backend run db:sync-indexes:prod` during controlled releases before routing traffic to new schema queries.
