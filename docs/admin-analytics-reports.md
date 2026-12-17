# Module 15 — Admin Dashboard, Analytics, Reports & Management Overview

## 1. Architecture Overview

Module 15 introduces a dedicated, strictly read/export-oriented Admin Intelligence & Reporting subsystem integrated cleanly with existing RBAC, Order, Payment, Product, Customer, Inventory, and Review collections.

- **Backend Module**: `backend/src/features/admin-analytics/`
  - `config/analytics-rules.config.ts` — accounting, status, timezone, low-stock threshold, cache TTL, and CSV export limits.
  - `utils/date-range.util.ts` — timezone-aware (`BUSINESS_TIMEZONE`, default `Asia/Kolkata`) date window resolution (`today`, `yesterday`, `7d`, `30d`, `this_month`, `last_month`, `this_year`, `custom`) with equal-duration/calendar previous period comparison and gap-free time-bucket generation.
  - `utils/analytics-cache.util.ts` — short-TTL non-PII aggregate query cache (`ANALYTICS_CACHE_TTL_MS`, default `45000ms`), bypassable via `?refresh=true`.
  - `utils/csv-export.util.ts` — RFC-4180 CSV serialization with formula-injection neutralization (prefixes leading `=`, `+`, `-`, `@`, `\t`, `\r` with `'`) and streaming chunked writes capped at `5,000` rows.
  - `validators/analytics.validator.ts` — strict query validation rejecting inverted dates, oversized windows (`ANALYTICS_MAX_RANGE_DAYS`), invalid sort keys, and unsupported report types with HTTP `400`.
  - `services/admin-analytics.service.ts` — dashboard KPIs and domain analytics pipelines.
  - `services/admin-reports.service.ts` — paginated structured reports (`sales`, `orders`, `products`, `customers`, `payments`), safe CSV streaming, and security audit logging (`report_exported`).
  - `controllers/admin-analytics.controller.ts` & `routes/admin-analytics.routes.ts` — mounted inside `backend/src/modules/admin/routes/admin.routes.ts`.

- **Frontend Feature**: `frontend/src/app/features/admin/`
  - `layout/` — responsive `AdminLayoutComponent`, `AdminSidebarComponent` (active modules + clearly marked upcoming modules), `AdminHeaderComponent`.
  - `shared/` — `AdminStatCardComponent`, `AdminChartComponent` (SSR-safe responsive `<svg>` charts), `AdminDataTableComponent`, `AdminDateFilterComponent`, `AdminEmptyStateComponent`.
  - `dashboard/` (`/admin/dashboard`), `analytics/` (`/admin/analytics`), `reports/` (`/admin/reports`).

---

## 2. RBAC & Security Controls

All `/api/v1/admin/*` endpoints inherit:
1. `verifyOriginHeader` and `requireJsonPayload`
2. `requireAuthentication()` (valid active session + current `authorizationVersion`)
3. `requireVerifiedEmail()`
4. `requireAnyRole(ADMIN_PANEL_ROLES)`
5. Per-endpoint fine-grained `requirePermission` / `requireAllPermissions`:
   - `/admin/dashboard/summary`: `dashboard:read`
   - `/admin/analytics/revenue`, `/admin/analytics/payments`: `analytics:read` + `payments:read`
   - `/admin/analytics/orders`: `analytics:read` + `orders:read`
   - `/admin/analytics/products`: `analytics:read` + `products:read`
   - `/admin/analytics/customers`: `analytics:read` + `customers:read`
   - `/admin/analytics/inventory`: `analytics:read` + `inventory:read`
   - `/admin/analytics/reviews`: `analytics:read` + `reviews:read`
   - `/admin/reports/:reportType`: `reports:read` + domain resource permission
   - `/admin/reports/:reportType/export`: `reports:read` + `reports:export` + domain resource permission

CSV exports also record a `report_exported` audit entry in `auth_audit_logs` via `recordSecurityAuditEvent`. Sensitive credentials (`passwordHash`, reset/verification tokens, refresh tokens, gateway secrets) are strictly excluded from analytics and exports.

---

## 3. Accounting Rules & Data Honesty

- **Gross Revenue**: Sum of `PaymentModel.amountMinor` across verified (`verificationStatus = 'verified'`) transactions in `captured`, `partially_refunded`, or `refunded` states. `failed`, `cancelled`, `expired`, `created`, and `pending` attempts are never included.
- **Net Revenue**: `grossRevenue - refundedAmountMinor` across qualifying verified payments.
- **Test vs. Live Environment**: Controlled via `ANALYTICS_EXCLUDE_TEST_PAYMENTS` (defaults to `true` in `production`, `false` in `development`/`test`) and query flag `?includeTest=true|false`. Every summary/revenue/payment response exposes `accountingRules.environmentScope` explicitly.
- **Average Order Value (AOV)**: Sum of `pricing.grandTotalPaise` on non-cancelled/non-returned paid orders divided by their count (`0` when zero).
- **Returning Customers**: Dynamically derived from customers with `>= 2` qualifying non-cancelled paid orders.
- **Product View Tracking**: `ProductModel` does not track global product view counts (only per-user capped recently-viewed history exists). `/admin/analytics/products` transparently returns `viewTracking: { available: false, reason: ... }` instead of fabricating metrics.
- **Inventory Cost Valuation**: Projects `pricing.costPrice` explicitly and reports `costPriceCoverageCount` / `totalProductCount` so partial or missing cost data is never misrepresented.

---

## 4. Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `BUSINESS_TIMEZONE` | `Asia/Kolkata` | IANA timezone for preset and bucket calculations |
| `ANALYTICS_EXCLUDE_TEST_PAYMENTS` | `false` (`true` in prod) | Excludes `environment: 'test'` payment records by default |
| `ANALYTICS_CACHE_TTL_MS` | `45000` | In-memory aggregate KPI cache TTL (0 disables caching) |
| `ANALYTICS_MAX_RANGE_DAYS` | `366` | Maximum allowed custom range span in days |
| `ANALYTICS_LOW_STOCK_THRESHOLD` | `10` | Default threshold for low-stock alerts |
