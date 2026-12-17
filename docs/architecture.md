# System Architecture — Aurelia Commerce (MEAN Stack)

This document describes the foundational architecture established in **Module 01** and how each layer is designed to scale across upcoming e-commerce modules.

---

## 1. Monorepo Architecture

The repository separates the **Frontend** (`frontend/`) and **Backend** (`backend/`) into isolated Node workspaces orchestrated by root-level npm scripts (`package.json`). Each application maintains its own dependencies, TypeScript configuration, build pipeline, and linting rules while sharing consistent formatting standards (`.prettierrc`).

---

## 2. Frontend Architecture (Angular 22 SSR)

The Angular frontend uses a **standalone-component, signal-first, zoneless-ready** architecture organized into four primary boundaries inside `frontend/src/app/`:

- **`core/`**: Application-wide singletons provided at root (`API_CONFIG` injection token, `PlatformService`, `SeoService`, `HealthService`, and API contract interfaces). Future authentication interceptors and route guards will reside here.
- **`shared/`**: Domain-agnostic UI primitives (`StatusBadge`) and shared presentation models (`NavItem`, `FooterColumn`).
- **`layout/`**: Storefront shell components (`AnnouncementBar`, `Header`, `Footer`, `MainLayout`) composing the responsive navigation chrome and `<main>` router outlet.
- **`features/`**: Lazy-loaded route boundaries (`Home`, `NotFound`). Future modules (Catalog, Product Detail, Cart, Checkout, Account, Admin) will be added as isolated feature directories with lazy child routes.

### Global Design System (`frontend/src/styles/`)
- `_variables.scss`: Centralizes palette tokens, surface hierarchy, WCAG-compliant text colors, spacing scale (`4px` base), typography scale, border radii, shadows, and breakpoints (`640px`, `768px`, `1024px`, `1280px`).
- `_mixins.scss`: Responsive media-query mixins, container layout, focus rings, and card elevation mixins.
- `_reset.scss` & `_utilities.scss`: Consistent cross-browser baseline and accessibility helpers (`.sr-only`).

---

## 3. Angular SSR & Hydration Architecture

```text
Browser Request ─▶ Angular SSR Express Server (src/server.ts)
                        │
                        ├─▶ AngularNodeAppEngine renders App + Route (RenderMode.Server)
                        │       ├─▶ SeoService updates <title> and <meta> tags
                        │       ├─▶ PlatformService skips browser-only globals on server
                        │       └─▶ HttpClient (withFetch) caches GET responses in TransferState
                        │
                        ▼
                 Full HTML + TransferState JSON ─▶ Browser
                        │
                        └─▶ provideClientHydration(withEventReplay())
                            attaches event listeners without duplicate HTTP calls or DOM re-render
```

Key SSR safeguards:
1. **No direct DOM/Web Storage access**: Components and services use `PlatformService` (`isPlatformBrowser` / `isPlatformServer`) rather than reading `window`, `document`, `localStorage`, or `sessionStorage` directly.
2. **TransferState deduplication**: `provideHttpClient(withFetch())` transfers server-side `GET` responses (such as `/api/v1/health`) to the browser bundle, preventing duplicate API calls on hydration.
3. **Server-side route rendering**: `app.routes.server.ts` configures `RenderMode.Server` for `/` and `/not-found` (with HTTP `404` status on `/not-found`) so public pages render dynamically with live server data.

---

## 4. Backend Architecture (Express 5 + TypeScript)

The backend enforces strict separation of concerns across horizontal layers:

1. **Configuration (`src/config/`)**: Environment loading & validation (`env.config.ts`), CORS policy (`cors.config.ts`), and Mongoose connection options (`database.config.ts`).
2. **Routes (`src/routes/`)**: Versioned API router mounted at `/api/${API_VERSION}` (default `/api/v1`), delegating cleanly to controllers.
3. **Controllers (`src/controllers/`)**: Extract request parameters, invoke services, and format responses via `sendSuccessResponse`. No business logic or database queries live here.
4. **Services (`src/services/`)**: Business logic and infrastructure services (`HealthService`, `DatabaseService`).
5. **Repositories (`src/repositories/`)**: Encapsulate Mongoose operations (`HealthRepository`) so services remain decoupled from persistence internals.
6. **Middlewares (`src/middlewares/`)**:
   - `requestLogger`: Structured HTTP request timing logs.
   - `notFoundMiddleware`: Converts unmatched API routes into `404 ApiError`.
   - `errorMiddleware`: Centralized error serialization ensuring production responses never leak stack traces or internal errors.

### Standardized API Contract

- **Success**:
  ```json
  {
    "success": true,
    "message": "Request completed successfully",
    "data": {}
  }
  ```
- **Error**:
  ```json
  {
    "success": false,
    "message": "Something went wrong",
    "errors": []
  }
  ```

---

## 5. API Communication

- In **development**, Angular dev server (`http://localhost:4200`) and Angular SSR (`http://localhost:4000`) communicate with the Express API (`http://localhost:5000/api/v1`) via environment-configured URLs (`environment.development.ts`) and CORS allow-listing (`FRONTEND_URL`), with `proxy.conf.json` available for same-origin `/api` proxying.
- In **production**, `environment.ts` points to the production API gateway and Express enforces strict CORS origins.

---

## 6. Database Architecture (MongoDB 9 & Mongoose)

- `DatabaseService` manages connection lifecycle events (`connected`, `reconnected`, `disconnected`, `error`) and exposes `connect()` and `disconnect()`.
- `server.ts` establishes the database connection before binding the HTTP listener and registers `SIGINT`, `SIGTERM`, `unhandledRejection`, and `uncaughtException` handlers to close HTTP sockets and MongoDB connections gracefully.
- Supports both local `mongodb://` URIs and `mongodb+srv://` MongoDB Atlas URIs via `MONGODB_URI`.

---

## 7. Future Scalability Considerations

- **Feature Isolation**: Upcoming domain modules (Auth, Catalog, Inventory, Cart, Checkout, Orders, Admin) map 1:1 across backend (`routes/`, `controllers/`, `services/`, `repositories/`, `models/`, `validators/`) and frontend (`features/<domain>/`).
- **Stateless API**: Express remains stateless for horizontal scaling behind a load balancer, with JWT/session strategies added in the authentication module.
- **Caching & Indexing**: Mongoose `autoIndex` is automatically disabled in production (`!envConfig.isProduction`), and TransferState + HTTP caching headers prepare the storefront for CDN edge caching.


## 6. Module 05 — Search, Faceted Filtering & Atlas Search Migration Path

- **Current Local / Community MongoDB Strategy**:
  - Uses escaped, tokenized case-insensitive regex matching across indexed product fields (`name`, `sku`, `shortDescription`, `tags`, `searchKeywords`, brand/category names, and attributes) combined with compound B-tree indexes on `status`, `publicationStatus`, `availability`, `pricing.sellingPrice`, `rating.average`, `pricing.discountPercentage`, `isBestSeller`, and `popularityScore`.
  - Executes a single `$facet` aggregation pipeline in `SearchRepository` (`backend/src/modules/search/repositories/search.repository.ts`) to compute paginated results, total count, category facets, brand facets, dynamic price range (`min`/`max`), and attribute facets in one round-trip.
  - Emits privacy-conscious search & click events into `SearchAnalytics` (`search_analytics`) without storing user PII.
- **Future MongoDB Atlas Search (`$search`) Migration Strategy**:
  - **Zero paid dependencies in local dev**: We intentionally avoid requiring MongoDB Atlas M10+ or external SaaS search engines during local development.
  - **Repository seam**: `SearchRepository` encapsulates all query construction behind `searchProducts`, `getSuggestions`, and `getFilterOptions`.
  - **Atlas Upgrade Path**: When deploying on MongoDB Atlas, create an Atlas Search index covering `name`, `brand.name`, `category.name`, `tags`, `searchKeywords`, `attributes`, and numeric/facet fields, then swap the `$match`/`$addFields`/`$facet` front stages in `SearchRepository` for `$search` (`compound.must` + `autocomplete` + `fuzzy: { maxEdits: 1 }`) + `$searchMeta` facet collectors while keeping the HTTP contract (`SearchResponseData`, `SearchSuggestionsData`, `SearchFacetsData`) unchanged.


## 7. Module 06 — Customer Authentication & Environment Setup

- **Authentication Architecture**:
  - Passwords hashed using **Argon2id** (`64 MiB` memory, `t=3`, `p=1`); plaintext passwords and raw tokens are never logged or returned.
  - Short-lived HS256 **JWT Access Tokens** stored in `HttpOnly` cookies (`aurelia_access_token`) with explicit `iss`, `aud`, `sub`, `jti`, and session-backed revocation checks (`requireAuth`).
  - **Opaque Refresh Token Rotation**: 256-bit cryptographically random tokens stored as HMAC-SHA256 digests inside `refresh_sessions` (`tokenFamilyId`), bound to `aurelia_refresh_token` (`HttpOnly`, `Path=/api/v1/auth`). Replay of a rotated token revokes the entire token family immediately.
  - **CSRF Protection**: Signed Double-Submit Cookie (`aurelia_csrf` + `X-CSRF-Token`), `Origin` validation, `application/json` content-type enforcement, `helmet` security headers, `express-rate-limit`, and NoSQL operator rejection.
- **Development vs. Production Configuration**:
  - **Development**: `NODE_ENV=development`, `COOKIE_SECURE=false`, `COOKIE_SAME_SITE=lax`, `EMAIL_PROVIDER=dev` (uses Nodemailer JSON transport + in-memory test outbox without exposing tokens in logs or emailing real customers).
  - **Production**: Set `NODE_ENV=production`, generate distinct 48+ byte hex values for `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`, enforce `COOKIE_SECURE=true` over HTTPS (`SameSite=lax` or `none` for cross-site subdomains), configure `EMAIL_PROVIDER=smtp` with `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USER`, `EMAIL_API_KEY`, and `EMAIL_FROM`, and restrict `FRONTEND_URL` to exact production HTTPS origin(s).
