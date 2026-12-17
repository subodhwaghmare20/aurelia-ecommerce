# Module 23: Complete SEO, Angular SSR Optimization & Application Performance

## 1. Centralized SEO Architecture & Metadata Management

- **Service**: `SeoService` ([seo.service.ts](file:///d:/Project/E-Comm/frontend/src/app/core/services/seo.service.ts)) paired with pure Schema.org JSON-LD helpers ([seo-jsonld.util.ts](file:///d:/Project/E-Comm/frontend/src/app/core/services/seo-jsonld.util.ts)).
- **Managed Tags (Server + Browser)**:
  - Deduplicated `<title>` (`Title | Aurelia Commerce`, avoiding repeated suffixes).
  - `<meta name="description">`, `<meta name="robots">`.
  - `<link rel="canonical">` and `<link rel="prev">` / `<link rel="next">` for paginated catalog routes.
  - Open Graph (`og:site_name`, `og:locale`, `og:type`, `og:title`, `og:description`, `og:url`, `og:image`, `og:image:alt`).
  - Twitter/X cards (`twitter:card`, `twitter:title`, `twitter:description`, `twitter:image`).
  - Safe JSON-LD `<script type="application/ld+json">` injection escaping `<` as `\u003c` to prevent script breakout.
- **Route Navigation Reset**: `SeoService.startRouteTracking()` listens to Angular `NavigationEnd`, clears stale per-page JSON-LD and pagination links, and applies default `noindex, nofollow` on private/auth/error routes (`/admin*`, `/account*`, `/cart`, `/checkout*`, `/order-confirmation*`, `/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email`, `/unsubscribe`, `/unauthorized`, `/not-found`) plus `noindex, follow` on `/search` and `/compare`.

## 2. Structured Data (JSON-LD) Coverage

- **Homepage (`/`)**: `Organization` + `WebSite` (including `SearchAction` targeting `/search?q={search_term_string}`).
- **Category & Brand Pages (`/products/category/:slug`, `/products/brand/:slug`)**: `BreadcrumbList` + `CollectionPage`.
- **Product Details (`/products/:slug`)**: `BreadcrumbList` + `Product` with `Brand`, `Offer` (`priceCurrency`, active variant price, SKU, real backend `availability`), and `AggregateRating` **only** when `rating.count > 0` (never fabricated when zero reviews exist).

## 3. Canonical URL, Indexing & Error Status Strategy

- **Homepage, Clean Category, Clean Brand, Clean Catalog Page 1**: `index, follow` with absolute canonical URLs (forced HTTPS in production).
- **Clean Catalog Pagination (`?page=2+` without filters)**: self-canonicalized with `rel="prev"` and `rel="next"`, plus page-numbered `<title>` (`- Page N`).
- **Filtered / Sorted Catalog Permutations (`minPrice`, `maxPrice`, `availability`, `attr_*`, custom `sort`, `search`)**: `noindex, follow` with canonical pointing to the clean base URL (`/products`, `/products/category/:slug`, `/products/brand/:slug`) to prevent faceted crawl traps.
- **Search (`/search`) & Compare (`/compare`)**: `noindex, follow` + `X-Robots-Tag: noindex, follow`.
- **Missing Product / Category / Brand Slugs & Error Routes**: inject Angular `@angular/core` `RESPONSE_INIT` token via `SeoService.setSsrStatus(404)` (or `403` on `/unauthorized`) so SSR returns true HTTP `404`/`403` status codes alongside `noindex, nofollow` and clears stale structured data.

## 4. Dynamic XML Sitemap & `robots.txt`

- **Backend Implementation**: [seo-sitemap.service.ts](file:///d:/Project/E-Comm/backend/src/features/seo/services/seo-sitemap.service.ts), [seo.controller.ts](file:///d:/Project/E-Comm/backend/src/features/seo/controllers/seo.controller.ts), mounted both on Express root (`/robots.txt`, `/sitemap.xml`, `/sitemaps/:segment`) and `/api/v1/seo/*`.
- **SSR Proxy**: [server.ts](file:///d:/Project/E-Comm/frontend/src/server.ts) proxies `/robots.txt`, `/sitemap.xml`, and `/sitemaps/:segment` to the backend origin (`API_ORIGIN` env override or derived from `environment.apiBaseUrl`), with safe `robots.txt` fallback.
- **Chunking & Eligibility**:
  - `GET /sitemap.xml` serves a `<sitemapindex>` referencing `/sitemaps/static.xml`, `/sitemaps/categories.xml`, `/sitemaps/brands.xml`, and paginated `/sitemaps/products-:page.xml` (`SITEMAP_PAGE_SIZE`, default `1000`).
  - Uses MongoDB `.lean().cursor()` streams with `{ status: 1, publicationStatus: 1, _id: 1 }` and `{ status: 1, isArchived: 1, displayOrder: 1 }` indexes so large catalogs never load fully into memory.
  - Excludes drafts, unpublished products, archived/inactive categories or brands, admin, account, checkout, cart, auth, and search pages.

## 5. SSR Hydration, TransferState & Safe Public Caching

- **Angular SSR TransferState Isolation**: [app.config.ts](file:///d:/Project/E-Comm/frontend/src/app/app.config.ts) enables `withHttpTransferCacheOptions({ includeRequestsWithAuthHeaders: false, filter: ... })` strictly whitelisting public catalog endpoints (`/api/v1/products`, `/api/v1/categories`, `/api/v1/brands`, `/api/v1/promotions`, `/api/v1/search`, public product reviews). User/auth/cart/checkout/order/admin endpoints are never stored in SSR TransferState.
- **SSR Response Header Isolation**: [server.ts](file:///d:/Project/E-Comm/frontend/src/server.ts) emits `Vary: Cookie`, sets `Cache-Control: no-store, private` + `X-Robots-Tag: noindex, nofollow` whenever auth/cart cookies are present, on all private/auth routes, and on `>= 400` responses; public anonymous `200` SSR catalog responses emit `Cache-Control: public, max-age=60, stale-while-revalidate=120`.
- **Backend Public Cache (`PublicCatalogCacheService`)**: [public-catalog-cache.service.ts](file:///d:/Project/E-Comm/backend/src/features/seo/services/public-catalog-cache.service.ts) provides a bounded (`500` keys) TTL cache (`PUBLIC_CACHE_TTL_MS=60000`) with in-flight thundering-herd deduplication for `ProductService`, `CategoryService`, `BrandService`, `PromotionEngineService.listPublicActiveCampaigns`, and `SeoSitemapService`.
- **Invalidation Hooks**: Product, Product Image, Category, Brand, Promotion Campaign, Inventory Sync, and Review Rating Aggregation services automatically invalidate affected prefixes on writes, and authorized admins (`products:manage`) can manually flush via `POST /api/v1/admin/performance/cache/invalidate`.

## 6. Performance, Images, Deferred Loading & Telemetry

- **Lazy Routes & Deferred Widgets**: All feature routes use lazy `loadComponent`; `Header` defers `<app-notification-bell>` and `<app-mobile-menu>`; `Home` and `ProductDetailsPage` defer browser-only `<app-recently-viewed-section>` via `@defer (on viewport)`.
- **Media Optimization**: Storefront images use `NgOptimizedImage` (`ngSrc`), explicit dimensions/aspect ratios, `priority` on hero LCP & primary gallery images, `loading="lazy"` below the fold, and safe SVG error fallbacks on `ProductCard` and `ProductGallery`.
- **Lightweight Telemetry**:
  - Backend `requestLogger` records per-route-group request count, errors, averages, `p95DurationMs`, max latency, and slow requests (`SLOW_REQUEST_THRESHOLD_MS=400`) in `PerformanceMonitorService`.
  - Browser `PerformanceMonitorService` observes `LCP`, `CLS`, `FCP`, `INP`, and `TTFB` (respecting `navigator.doNotTrack === '1'`, zero PII/cookies) and beacons anonymous samples to `POST /api/v1/seo/vitals`.
  - Admins with `analytics:read` inspect real telemetry under `/admin/analytics` (`System & Cache` tab).
