# Aurelia Commerce — MEAN Stack E-Commerce Platform

A large-scale, production-ready e-commerce web application built with the MEAN stack (MongoDB, Express.js, Angular with Server-Side Rendering, and Node.js).

> **Current Scope (Modules 01–18):** Full-stack MEAN storefront with Angular 22 SSR, MongoDB catalog & search, Argon2id/JWT customer authentication, centralized RBAC authorization, customer account dashboard, wishlist/recently viewed/comparison, production shopping cart, address book, multi-step checkout, Razorpay payment gateway integration, verified order placement/history/tracking, product reviews/Q&A with RBAC moderation, Admin Dashboard/Analytics/Reports, Admin Product Management, Category/Brand/Warehouse/Inventory Operations, and Admin Order, Shipment & Delivery Tracking.

---

## Technology Stack

### Frontend
- **Angular 22.x** (Standalone components, Angular Signals, Reactive Forms, Angular Router)
- **Angular SSR** (`@angular/ssr` with Node Express engine & client hydration with event replay)
- **TypeScript** (Strict mode)
- **RxJS**
- **SCSS** (Global design token architecture)

### Backend
- **Node.js** (v26 LTS)
- **Express.js 5.x**
- **TypeScript** (Strict mode)
- **MongoDB 9.x** with **Mongoose 9.x**
- **CORS** & **dotenv**

### Tooling
- **npm** monorepo scripts (`concurrently`)
- **ESLint** (flat config for backend TypeScript and Angular frontend)
- **Prettier**
- **Nodemon** + **tsx** (hot-reloading TypeScript backend development runner)
- **Git**

---

## Prerequisites

- **Node.js** >= 22.x / 26.x LTS
- **npm** >= 10.x
- **MongoDB 9.x** (Local MongoDB Community Server or MongoDB Atlas cluster)
- **Angular CLI** (`npm install -g @angular/cli`)
- **Git**

---

## Installation

1. **Install root, backend, and frontend dependencies:**

   ```bash
   npm run install:all
   ```

   Or install each workspace individually:

   ```bash
   npm install
   npm --prefix backend install
   npm --prefix frontend install
   ```

---

## Environment Configuration

### Backend Environment

Copy the example environment file and configure your local or MongoDB Atlas values:

```bash
cp backend/.env.example backend/.env
```

Required backend variables (`backend/.env`):

| Variable | Description | Example |
| --- | --- | --- |
| `PORT` | HTTP port for Express API server | `5000` |
| `NODE_ENV` | Runtime environment (`development` \| `production`) | `development` |
| `APP_NAME` | Application display name in health responses | `E-Commerce Platform API` |
| `API_VERSION` | API URL prefix version | `v1` |
| `MONGODB_URI` | Local MongoDB or MongoDB Atlas connection string | `mongodb://127.0.0.1:27017/ecommerce_platform` |
| `FRONTEND_URL` | Allowed CORS origins (comma-separated) | `http://localhost:4200,http://localhost:4000` |

> Never commit `.env` files to source control. `.gitignore` excludes all `.env` files while keeping `.env.example`.

### Frontend Environment

Frontend environment files live in `frontend/src/environments/`:

- `environment.ts` — Production API base URL and application configuration
- `environment.development.ts` — Development API base URL (`http://localhost:5000/api/v1`)

`frontend/proxy.conf.json` is also configured to proxy `/api` requests to `http://localhost:5000` during `ng serve`.

---

## MongoDB Setup

### Option A: Local MongoDB Development
1. Ensure MongoDB Server 9.x is installed and running on `127.0.0.1:27017`.
2. Set `MONGODB_URI=mongodb://127.0.0.1:27017/ecommerce_platform` in `backend/.env`.

### Option B: MongoDB Atlas Deployment
1. Create a cluster in MongoDB Atlas and configure network access & database user credentials.
2. Set `MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/ecommerce_platform?retryWrites=true&w=majority` in `backend/.env`.

---

## Running the Project

### Run Both Frontend & Backend Together
```bash
npm run dev
```

### Run Independently
- **Backend development server** (Nodemon + tsx on `http://localhost:5000`):
  ```bash
  npm run dev:backend
  ```
- **Frontend Angular dev server** (on `http://localhost:4200`):
  ```bash
  npm run dev:frontend
  ```

### Verify Backend Health API
```bash
curl http://localhost:5000/api/v1/health
```

---

## Build & Quality Commands

| Command | Description |
| --- | --- |
| `npm run build` | Builds both backend TypeScript (`dist/`) and frontend SSR bundle (`dist/frontend/`) |
| `npm run build:backend` | Compiles backend TypeScript to `backend/dist/` |
| `npm run build:frontend` | Builds Angular browser & SSR server bundles |
| `npm run start:backend` | Runs compiled Express backend (`node backend/dist/server.js`) |
| `npm run start:ssr` | Runs compiled Angular SSR Node server (`http://localhost:4000`) |
| `npm run lint` | Runs ESLint across both `backend` and `frontend` |
| `npm run format` | Formats source files with Prettier |
| `npm run format:check` | Checks Prettier formatting |

---

## SSR Verification Instructions

1. Build the Angular SSR application:
   ```bash
   npm run build:frontend
   ```
2. Start the backend server (so live health status renders during SSR) and start the Angular SSR Node server:
   ```bash
   npm run start:backend
   npm run start:ssr
   ```
3. Request the homepage HTML directly from the SSR server (without executing client JavaScript):
   ```bash
   curl -s http://localhost:4000/
   ```
4. Confirm the returned HTML contains rendered `<app-header>`, `<main>`, `<app-footer>`, the `<h1 id="hero-heading">`, SEO `<meta>` tags, and Angular hydration markers (`ng-server-context="ssr"`).

---

## Folder Architecture

```text
E-Comm/
├── backend/
│   ├── src/
│   │   ├── config/          # Environment, CORS, and Mongoose options
│   │   ├── constants/       # HTTP status codes and app defaults
│   │   ├── controllers/     # HTTP request/response handlers
│   │   ├── middlewares/     # Request logger, 404, centralized error handler
│   │   ├── models/          # Mongoose models (upcoming modules)
│   │   ├── repositories/    # Data-access layer
│   │   ├── routes/          # Versioned Express routers (/api/v1)
│   │   ├── services/        # Business & database connection services
│   │   ├── types/           # Shared TypeScript interfaces
│   │   ├── utils/           # ApiError, ApiResponse, asyncHandler, logger
│   │   ├── validators/      # Request validation schemas (upcoming modules)
│   │   ├── app.ts           # Express 5 application factory
│   │   └── server.ts        # Server bootstrap & graceful shutdown
│   ├── .env.example
│   ├── eslint.config.mjs
│   ├── nodemon.json
│   ├── package.json
│   └── tsconfig.json
├── frontend/
│   ├── src/
│   │   ├── app/
│   │   │   ├── core/        # API config, models, PlatformService, SeoService, HealthService
│   │   │   ├── shared/      # Reusable UI components & navigation interfaces
│   │   │   ├── layout/      # Announcement bar, Header, Footer, MainLayout
│   │   │   ├── features/    # Lazy-loaded feature pages (home, not-found)
│   │   │   ├── app.config.ts
│   │   │   ├── app.config.server.ts
│   │   │   ├── app.routes.ts
│   │   │   └── app.routes.server.ts
│   │   ├── assets/
│   │   ├── environments/
│   │   ├── styles/          # SCSS tokens, mixins, reset, utilities
│   │   ├── main.ts
│   │   ├── main.server.ts
│   │   └── server.ts
│   ├── angular.json
│   ├── eslint.config.mjs
│   ├── package.json
│   ├── proxy.conf.json
│   └── tsconfig.json
├── docs/
│   ├── admin-analytics-reports.md
│   ├── admin-orders-and-shipments.md
│   ├── admin-product-management.md
│   ├── address-and-checkout-system.md
│   ├── architecture.md
│   ├── authorization-system.md
│   ├── category-brand-inventory-warehouse.md
│   ├── customer-account-system.md
│   ├── order-management.md
│   ├── payment-gateway-integration.md
│   ├── promotions-and-coupons.md
│   ├── reviews-and-qa-system.md
│   ├── shopping-cart-system.md
│   ├── support-returns-refunds-cancellations.md
│   └── wishlist-recently-viewed-comparison.md
├── .gitignore
├── .prettierrc
├── package.json
└── README.md
```

---

## Authorization & Super-Admin Bootstrap

See [Authorization System Documentation](docs/authorization-system.md) for the complete RBAC roles/permissions matrix, middleware & guard examples, session invalidation rules, and the one-time CLI bootstrap guide (`npm --prefix backend run bootstrap:super-admin`).

---

## Order Placement, History & Tracking (Module 13)

- **Workflow**: Verified Razorpay payment capture -> `POST /api/v1/orders` -> authoritative backend cart/pricing revalidation -> transaction/conditional atomic stock deduction -> immutable order item & address snapshots -> `OrderStatusHistory` confirmation -> checkout completion & cart clearing -> `/order-confirmation/:orderNumber`, `/account/orders`, and `/account/orders/:orderNumber`.
- **Optional Business Summary Env Vars (`backend/.env`)**: `BUSINESS_LEGAL_NAME`, `BUSINESS_ADDRESS`, `BUSINESS_SUPPORT_EMAIL`, `BUSINESS_TAX_REGISTRATION_ID`, `ORDER_INVOICE_PREFIX`. Leave `BUSINESS_TAX_REGISTRATION_ID` blank unless verified tax registration credentials are present.
- See [Order Management Documentation](docs/order-management.md) for schemas, state transitions, idempotency guarantees, and API specifications.

---

## Product Reviews, Ratings & Q&A (Module 14)

- **Verified Reviews & Ratings**: Backend-verified delivered purchase eligibility, MongoDB `$group` star distribution synced to `ProductModel.rating`, sanitized text + magic-signature-checked multi-image uploads (`uploads/reviews/`), helpful voting, abuse reporting + auto-flagging, Q&A threads with server-derived author badges, and RBAC admin moderation APIs (`reviews:*`, `questions:*`).
- See [Reviews & Q&A Documentation](docs/reviews-and-qa-system.md) for endpoints, indexes, upload validation, and moderation permissions.

---

## Admin Dashboard, Analytics & Reports (Module 15)

- **Admin Workspace (`/admin/dashboard`, `/admin/analytics`, `/admin/reports`)**: Separated responsive Angular SSR-safe admin layout (`AdminLayoutComponent`, `AdminSidebarComponent`, `AdminHeaderComponent`), reusable SVG charts (`AdminChartComponent`), KPI cards, date presets/custom filters, structured paginated reports (`sales`, `orders`, `products`, `customers`, `payments`), and formula-injection-safe streaming CSV export (`GET /api/v1/admin/reports/:reportType/export`) with `AuthAuditLogModel` audit tracking.
- **Configuration (`backend/.env`)**: `BUSINESS_TIMEZONE`, `ANALYTICS_EXCLUDE_TEST_PAYMENTS`, `ANALYTICS_CACHE_TTL_MS`, `ANALYTICS_MAX_RANGE_DAYS`, `ANALYTICS_LOW_STOCK_THRESHOLD`.
- See [Admin Analytics & Reports Documentation](docs/admin-analytics-reports.md) for RBAC permissions, accounting definitions, and index tuning.

---

## Admin Product Management (Module 16)

- **Catalog Control (`/admin/products`, `/admin/products/create`, `/admin/products/edit/:productId`, `/admin/products/:productId`)**: Searchable/paginated product management table with bulk publish/unpublish/archive/delete, typed multi-section Reactive Form (Basic Info, Integer-Paise Pricing with role-restricted Cost Price, Magic-Byte Validated Drag-and-Drop Multi-Image Manager, Dynamic Specifications, Unique Variants, Shipping/Warranty/Returns, SEO metadata synced to Angular SSR, Visibility & Unsaved-Changes Guard), idempotent Duplication, and Historical Order Snapshot preservation (`archived_for_order_integrity`).
- **Storage Env Vars (`backend/.env`)**: `MEDIA_STORAGE_PROVIDER`, `MEDIA_S3_BUCKET`, `MEDIA_S3_REGION`, `MEDIA_CLOUD_CDN_BASE_URL`, `MEDIA_MAX_PRODUCT_IMAGES`, `MEDIA_PRODUCT_IMAGE_MAX_BYTES`.
- See [Admin Product Management Documentation](docs/admin-product-management.md) for API specifications, RBAC permissions, and storage security rules.

---

## Category, Brand, Inventory & Warehouse Operations (Module 17)

- **Catalog & Operations Suite (`/admin/categories`, `/admin/brands`, `/admin/inventory`, `/admin/inventory/receive`, `/admin/inventory/adjustments`, `/admin/inventory/transfers`, `/admin/inventory/low-stock`, `/admin/inventory/movements`, `/admin/inventory/warehouses`)**: Hierarchical category taxonomy with circular loop prevention, reordering, and child/product reassignment or archiving; brand management with product-integrity protection; multi-warehouse physical/reserved/available stock tracking synchronized automatically with storefront sellability; inter-warehouse stock transfers with reservation & release; RBAC-gated cost pricing (`inventory:view_cost`); immutable audit movement ledger; and formula-injection-safe CSV movement exports.
- See [Category, Brand, Inventory & Warehouse Documentation](docs/category-brand-inventory-warehouse.md) for invariants, state machines, RBAC rules, and endpoint references.

---

## Admin Order, Shipment & Delivery Tracking (Module 18)

- **Admin Operations (`/admin/orders`, `/admin/orders/:orderId`, `/admin/shipments`, `/admin/shipments/create`, `/admin/shipments/:shipmentId`)**: Server-filtered paginated order queues (`pending`, `processing`, `shipped`, `cancelled`), bulk status progression, RBAC phone redaction, manager & active warehouse assignment, append-only staff internal notes, partial/multi-shipment parcel creation preventing over-shipping, manual tracking timeline + HMAC-SHA256 carrier webhook ingestion (`POST /api/v1/webhooks/shipping/:provider`), and customer multi-shipment tracking (`GET /api/v1/users/me/orders/:orderId/tracking`, `GET /api/v1/users/me/shipments/:shipmentId`).
- **Carrier Env Vars (`backend/.env`)**: `SHIPPING_DEFAULT_PROVIDER` (`manual` by default), `SHIPPING_WEBHOOK_SECRET` (required for live carrier webhook HMAC verification).
- See [Admin Orders & Shipments Documentation](docs/admin-orders-and-shipments.md) for endpoints, state machines, webhook setup, and security guarantees.

---

## Coupons, Discounts & Promotional Campaigns (Module 19)

- **Centralized Promotion Engine**: Integer-paise calculation of percentage (with caps), fixed-amount, free shipping, product/category/brand targeting & exclusions, Buy X Get Y (cheapest eligible unit), cart discounts, stacking rules, and priority order reused across Catalog, Cart, Checkout, Payment, Order snapshots, and Admin Analytics.
- **Safe Concurrency & Redemption Lifecycle**: Pending reservation at payment initiation with atomic `$expr` usage-limit guards, automatic release on failed/cancelled payments & retries, confirmed redemption & immutable snapshots on placed Orders, and coupon validation rate limiting.
- **Admin UI (`/admin/coupons`, `/admin/promotions`, `/admin/promotions/analytics`)**: Structured coupon editor with single/random/bulk code generation, redemption history, automatic/Buy X Get Y campaign manager, banner upload, and real-time analytics.
- See [Promotions & Coupons Documentation](docs/promotions-and-coupons.md) for calculation order, stacking precedence, API specs, and policies.

---

## Customer Support, Returns, Refunds & Cancellations (Module 20)

- **Customer Portal (`/account/support`, `/account/support/new`, `/account/support/:ticketId`, `/account/returns`, `/account/returns/:returnId`, `/account/refunds`, `/account/orders/:orderId/cancel`)**: Full ticket lifecycle with magic-byte validated private attachments, dynamic return eligibility + frozen policy snapshots, partial & full order cancellation requests, and authoritative gateway refund tracking.
- **Admin Operations (`/admin/support`, `/admin/returns`, `/admin/cancellations`, `/admin/refunds`)**: Support queue with agent assignment & private internal notes, configurable return policies, 14-state return workflow with warehouse inspection & idempotent inventory restock, cancellation review, refund calculation capped by refundable balances, Razorpay webhook synchronization (`POST /api/v1/webhooks/refunds/:provider`), and failed refund retry.
- See [Support, Returns, Refunds & Cancellations Documentation](docs/support-returns-refunds-cancellations.md) for workflows, transition graphs, inventory rules, coupon policies, and API documentation.
