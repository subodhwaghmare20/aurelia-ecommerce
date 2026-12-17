# Wishlist, Recently Viewed Products, and Product Comparison (Module 09)

This document describes the architecture, data models, REST APIs, security controls, SSR behavior, and frontend integration for Module 09 in Aurelia Commerce.

---

## 1. Architecture Overview

Module 09 adds three independent yet tightly integrated discovery capabilities:

1. **Wishlist Management (`wishlist`)**: Authenticated customer persistence backed by MongoDB (`wishlist_items`), with idempotent save/remove, pagination, header counter sync, and unauthenticated login redirect with pending-intent resumption.
2. **Recently Viewed Products (`recently-viewed`)**: Hybrid storage model that persists up to 30 products per authenticated user in MongoDB (`recently_viewed_items`) and stores guest browsing history in browser `localStorage` (`aurelia_guest_recently_viewed_v1`) with automatic merge upon authentication.
3. **Product Comparison (`comparison` / `compare`)**: Side-by-side comparison matrix for up to 4 products from the same category, powered by dynamic MongoDB specification extraction and difference highlighting at `/compare`.

### Backend Modules (`backend/src/features/`)
- `wishlist/`: `models/wishlist-item.model.ts`, `validators/wishlist.validator.ts`, `repositories/wishlist.repository.ts`, `services/wishlist.service.ts`, `controllers/wishlist.controller.ts`, `routes/wishlist.routes.ts`
- `recently-viewed/`: `models/recently-viewed-item.model.ts`, `validators/recently-viewed.validator.ts`, `repositories/recently-viewed.repository.ts`, `services/recently-viewed.service.ts`, `controllers/recently-viewed.controller.ts`, `routes/recently-viewed.routes.ts`
- `comparison/`: `validators/comparison.validator.ts`, `services/comparison.service.ts`, `controllers/comparison.controller.ts`, `routes/comparison.routes.ts`

### Frontend Feature Modules (`frontend/src/app/features/`)
- `wishlist/`: `WishlistService`, `WishlistPage` (`/account/wishlist`), `WishlistProductCard`, `WishlistEmptyState`
- `recently-viewed/`: `RecentlyViewedService`, `RecentlyViewedPage` (`/account/recently-viewed`), `RecentlyViewedSection`
- `compare/`: `ComparisonService`, `ComparisonPage` (`/compare`), `ComparisonTable`, `ComparisonProductCard`, `ComparisonDifferences`

---

## 2. Database Schemas & Indexing

### `wishlist_items` (`WishlistItemModel`)
- `user`: `ObjectId` (ref `User`, required)
- `product`: `ObjectId` (ref `Product`, required)
- `addedAt`: `Date` (default `Date.now`)
- `timestamps`: `true` (`createdAt`, `updatedAt`)
- **Indexes**:
  - Unique compound index `{ user: 1, product: 1 }` prevents duplicate saved items per user.
  - Compound sort index `{ user: 1, addedAt: -1 }` serves newest-first paginated queries efficiently.

### `recently_viewed_items` (`RecentlyViewedItemModel`)
- `user`: `ObjectId` (ref `User`, required)
- `product`: `ObjectId` (ref `Product`, required)
- `viewedAt`: `Date` (default `Date.now`)
- `timestamps`: `true`
- **Indexes**:
  - Unique compound index `{ user: 1, product: 1 }` supports single-row idempotent timestamp updates (`$set` / `$max`).
  - Compound sort index `{ user: 1, viewedAt: -1 }` enables fast ordered reads and eviction beyond the 30-item cap.

---

## 3. REST API Contracts

All customer wishlist and recently-viewed endpoints are mounted under `/api/v1/users/me/...` and enforce `verifyOriginHeader`, `requireJsonPayload`, `requireAuth`, `requireOwnership`, RBAC permissions, and `verifyCsrf` on state-changing requests.

### Wishlist APIs
| Method | Endpoint | Permission | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/users/me/wishlist?page=1&limit=12` | `wishlist:manage:own` | Returns paginated wishlist entries (`items`, `productIds`, `totalCount`, `pagination`) plus availability flags for unavailable/deleted products. |
| `POST` | `/api/v1/users/me/wishlist` | `wishlist:manage:own` | Body `{ productId }`. Idempotently adds a published product to the customer's wishlist; returns `201` (or `200` if already saved). |
| `DELETE` | `/api/v1/users/me/wishlist/:productId` | `wishlist:manage:own` | Removes the matching item owned by the current user (`404` if not present). |
| `DELETE` | `/api/v1/users/me/wishlist` | `wishlist:manage:own` | Clears all wishlist entries owned by the authenticated customer. |

### Recently Viewed APIs
| Method | Endpoint | Permission | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/users/me/recently-viewed?limit=30` | `profile:read:own` | Returns authenticated history sorted descending by `viewedAt`, excluding deleted/unpublished products. |
| `POST` | `/api/v1/users/me/recently-viewed` | `profile:read:own` | Body `{ productId }`. Upserts `viewedAt` timestamp and trims records beyond 30 items. |
| `POST` | `/api/v1/users/me/recently-viewed/merge` | `profile:read:own` | Body `{ items: [{ productId, viewedAt }] }`. Bulk-merges valid published products using `$max(viewedAt)` and trims history to 30 items. |
| `DELETE` | `/api/v1/users/me/recently-viewed/:productId` | `profile:update:own` | Deletes one product entry from user viewing history. |
| `DELETE` | `/api/v1/users/me/recently-viewed` | `profile:update:own` | Clears the customer's entire viewing history. |

### Comparison API
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `POST` | `/api/v1/products/compare` | Public | Body `{ productIds: string[] }` (1–4 unique valid MongoDB ObjectIds). Rejects duplicates, limits > 4, unpublished/missing items (`404`), and cross-category comparisons (`400 INCOMPATIBLE_CATEGORIES`). Returns ordered `products`, `category`, and dynamic `specificationRows` with `hasDifference` flags. |

---

## 4. Security, Ownership, & Account Summary Integration

- Every wishlist and recently-viewed write checks both JWT authentication (`requireAuth`), RBAC permission (`wishlist:manage:own` or `profile:read:own` / `profile:update:own`), ownership resolution (`requireOwnership`), and double-submit CSRF verification (`verifyCsrf`).
- Customers can never read, modify, merge into, or delete another customer's wishlist or browsing history.
- `UserService.computeAccountSummary` populates `accountSummary.wishlistItems` from `WishlistRepository.countByUser(userId)` and sets `modulesEnabled.wishlist = true`.

---

## 5. Guest-to-Authenticated Merge & Pending Intent Flow

- **Wishlist Unauthenticated Redirect**: Clicking any heart toggle while signed out stores `{ productId, productName }` in `sessionStorage` (`aurelia_pending_wishlist_intent_v1`) and redirects to `/login?returnUrl=...`. Once authentication completes and `WishlistService` hydrates the customer's list, `consumePendingIntent()` automatically persists the pending product.
- **Recently Viewed Guest Persistence & Merge**: Guest visits are written browser-side to `localStorage` (`aurelia_guest_recently_viewed_v1`, capped at 30). Upon login, `RecentlyViewedService` automatically posts the guest snapshot array to `/api/v1/users/me/recently-viewed/merge`, clears guest storage, and refreshes the authenticated history from MongoDB.
- **Current Product Exclusion**: `ProductDetailsPage` passes `[excludeProductId]="prod.id"` into `<app-recently-viewed-section>` so the actively viewed item is never duplicated in its own rail.

---

## 6. Comparison Matrix Rules & SSR Compatibility

- Maximum compared items: **4** (`MAX_COMPARE_PRODUCTS = 4`), enforced in both `ComparisonService` (frontend) and `comparison.validator.ts` (backend).
- Duplicate selection is rejected on the backend and toggled cleanly in the UI.
- Only products sharing the same top-level `category.id` may be compared side-by-side.
- Technical specification rows (`specificationRows`) are generated dynamically from the union of all returned products' `specifications` and displayable `attributes`. Missing values render as `"Not specified"`.
- **Highlight Differences** shades any core or specification row whose values differ across the selected products; **Show Differences Only** hides identical rows.
- **SSR Compatibility**: Browser storage (`localStorage` / `sessionStorage`) is accessed exclusively via `PlatformService` browser guards so server-side renders for `/`, `/products/:slug`, `/compare`, `/account/wishlist`, and `/account/recently-viewed` execute safely without DOM/storage errors. Protected customer routes include `Cache-Control: no-store, private` headers.

---

## 7. Verification Commands

- Backend format, lint, build, and integration tests:
  - `npm --prefix backend run lint`
  - `npm --prefix backend run build`
  - `npm --prefix backend run test`
- Frontend lint, browser + SSR build, and unit tests:
  - `npm --prefix frontend run lint`
  - `npm --prefix frontend run build`
  - `npm --prefix frontend run test -- --watch=false`
