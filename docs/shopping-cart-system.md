# Production-Ready Shopping Cart System (Module 10)

This document defines the architecture, MongoDB schema, pricing & tax engine, stock validation, guest cart security, authentication merge algorithm, REST API contracts, and Angular frontend integration for Module 10 in Aurelia Commerce.

---

## 1. System Architecture

All pricing, discount, tax, shipping, and inventory validation calculations run exclusively on the backend in integer minor currency units (**paise**, `1 INR = 100 paise`). The Angular frontend strictly consumes trusted backend DTOs and maintains reactive state via `CartStateService` and `CartService`.

### Backend Modules (`backend/src/features/cart/`)
- **Config (`config/cart-rules.config.ts`)**: `CART_RULES` (`CURRENCY: 'INR'`, `MAX_QUANTITY_PER_ITEM: 10`, `MAX_DISTINCT_ITEMS: 50`, `GUEST_CART_TTL_MS: 30 days`), `CATEGORY_TAX_BPS_RULES`, `SHIPPING_RULES`, and `rupeesToPaise` / `paiseToRupees` helpers.
- **Model (`models/cart.model.ts`)**: Dedicated `carts` Mongoose collection (`CartModel`) with per-customer unique partial index, per-guest-token-hash unique partial index, and MongoDB TTL expiration on `expiresAt`.
- **Middleware (`middlewares/cart-actor.middleware.ts`)**: `resolveOptionalCartActor`, `ensureCartCsrfCookie`, `verifyCartMutationCsrf`.
- **Services**:
  - `CartValidationService` (`cart-validation.service.ts`): Product publication checks, active variant validation, stock bounds checks, and variant attribute/price resolution.
  - `CartPricingService` (`cart-pricing.service.ts`): Integer paise calculation for subtotals, product discounts, GST extraction/addition, shipping charges, price-change detection, and stock auto-clamping on read.
  - `CartMergeService` (`cart-merge.service.ts`): Idempotent guest-to-customer merge engine.
  - `CartService` (`cart.service.ts`): Orchestration for cart CRUD, summary retrieval, validation, and synchronization.

### Frontend Modules (`frontend/src/app/features/cart/`)
- `models/cart.models.ts`
- `services/cart-state.service.ts` & `services/cart.service.ts`
- `pages/cart-page/` (`/cart`)
- `components/cart-item/`, `cart-summary/`, `quantity-selector/`, `cart-empty-state/`, `cart-stock-warning/`

---

## 2. Database Schema & Indexing (`carts`)

Each document in `carts` stores only lightweight structural references:
- `user`: `ObjectId` (ref `User`, optional for guest carts). Indexed with unique partial index `{ user: 1 }` (`user: { $type: 'objectId' }`).
- `guestCartTokenHash`: `String` (optional for customer carts). Stores HMAC-SHA256 hex digest of verified guest cookie tokens. Indexed with unique partial index `{ guestCartTokenHash: 1 }`.
- `items[]`: Array of embedded subdocuments (`_id`, `product` ref `Product`, `variantId` normalized uppercase `variantSku | null`, `quantity` `1..10`, `priceSnapshotPaise` stored strictly for change detection, `addedAt`, `updatedAt`).
- `currency`: `'INR'`.
- `expiresAt`: `Date | null` (`null` for authenticated carts; `now + 30 days` for guest carts). Indexed with `{ expiresAt: 1 }` (`expireAfterSeconds: 0`) for automatic MongoDB TTL expiration.

---

## 3. Guest Cart Security & SSR Isolation

- Guest carts use an `httpOnly`, `SameSite`, HMAC-SHA256 signed cookie (`aurelia_guest_cart`).
- Neither JWT auth tokens nor raw guest cart IDs are stored in `localStorage`.
- Forged cookies fail `crypto.timingSafeEqual` verification in `verifySignedGuestCartToken()`. MongoDB stores only the hashed token digest (`hashGuestCartToken`).
- Client-supplied financial fields (`price`, `sellingPrice`, `discount`, `tax`, `shipping`, `total`, `subtotal`) or ownership fields (`user`, `userId`, `guestCartToken`) are explicitly rejected with `400 Bad Request`.
- `/api/v1/cart` responses set `Cache-Control: no-store, no-cache, must-revalidate, private`, and SSR (`frontend/src/server.ts`) enforces `no-store, private` and `Vary: Cookie` on `/cart` and whenever `aurelia_guest_cart` cookies are present. Cart hydration runs browser-side after `AuthService.initializeSession()` so SSR requests never share state across visitors.

---

## 4. Authenticated Persistence & Merge Strategy

1. Authenticated customers resolve their cart strictly from verified JWT identity (`req.auth.user.id`) with RBAC permission `cart:manage:own`.
2. On login transition in the browser, `CartService` invokes `POST /api/v1/cart/merge`.
3. `CartMergeService.mergeGuestCartIntoUser`:
   - Reads the guest cart via HMAC-verified `aurelia_guest_cart` cookie hash.
   - Deduplicates matching `(product, variantId)` items by adding quantities and clamping to `min(availableStock, MAX_QUANTITY_PER_ITEM)`.
   - Keeps distinct variants as separate line items.
   - Re-prices every item using current MongoDB prices and excludes unavailable/unpublished guest items with explicit `merge_note` warnings.
   - Saves the customer cart, deletes the old guest cart document, and clears the `aurelia_guest_cart` cookie so repeated merge requests are idempotent no-ops.

---

## 5. Pricing, Tax & Shipping Rules (Integer Paise)

All financial arithmetic executes exclusively in integer paise:
- **Item Original Gross**: `unitOriginalPricePaise * quantity`
- **Item Net Selling Subtotal**: `unitSellingPricePaise * quantity`
- **Product Discount**: `lineOriginalSubtotalPaise - lineSubtotalPaise`
- **Tax Calculation**:
  - Rate in basis points resolved from `product.pricing.taxPercentage` or `CATEGORY_TAX_BPS_RULES` (e.g., `1800` bps for Electronics/Mobiles/Home & Kitchen, `1200` bps for Fashion/Sports, `0` bps for Books).
  - `taxInclusive: true`: Reverse GST extraction: `taxableBase = Math.round((lineSubtotal * 10000) / (10000 + taxRateBps))`, `lineTax = lineSubtotal - taxableBase`.
  - `taxInclusive: false`: Exclusive GST addition: `lineTax = Math.round((lineSubtotal * taxRateBps) / 10000)`.
- **Coupon Placeholder**: `couponDiscountPaise: 0` (`couponPlaceholderNote: 'Coupon discounts activate in Module 19.'`).
- **Shipping Rules**:
  - `₹0` for empty carts, all-digital carts, carts where all physical items carry `freeShippingEligible: true`, or carts with `netMerchandisePaise >= 99900` (`₹999`).
  - `₹49` (`4900` paise) standard shipping otherwise.
- **Total Payable**: `netMerchandisePaise - couponDiscountPaise + exclusiveTaxPaise + shippingChargePaise + additionalChargesPaise`.

---

## 6. Stock Validation & Non-Reservation Guarantee

- Adding or updating items validates `publicationStatus === 'published'`, `status !== 'draft' | 'archived'`, active variant match, and `quantity <= min(availableStock, 10)`.
- Products with active variants require a valid active `variantId` (`VARIANT_REQUIRED` `400` otherwise).
- Loading or validating an existing cart revalidates live stock, clamps stale quantities downward if inventory dropped, flags out-of-stock/discontinued items, and reports price changes.
- **Inventory is never deducted when adding or updating cart items.** Final reservation and atomic stock deduction remain the responsibility of Module 11 checkout/order placement.

---

## 7. Backend REST API Reference (`/api/v1/cart`)

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/v1/cart` | Optional Auth / Signed Guest Cookie | Retrieves & revalidates cart, warnings, and summary. |
| `GET` | `/api/v1/cart/summary` | Optional Auth / Signed Guest Cookie | Returns calculated summary, `itemCount`, `distinctItemCount`. |
| `POST` | `/api/v1/cart/items` | Optional Auth / Signed Guest Cookie | Body `{ productId, variantId?, quantity }`. Adds or increments line item. |
| `PATCH` | `/api/v1/cart/items/:itemId` | Owner Verified + CSRF | Body `{ quantity }`. Updates line quantity within stock/purchase caps. |
| `DELETE` | `/api/v1/cart/items/:itemId` | Owner Verified + CSRF | Removes specific owned line item. |
| `DELETE` | `/api/v1/cart` | Owner Verified + CSRF | Clears all items from active cart. |
| `POST` | `/api/v1/cart/merge` | Customer Auth + `cart:manage:own` + CSRF | Idempotently merges guest cart into customer cart and clears guest cookie. |
| `POST` | `/api/v1/cart/validate` | Optional Auth / Signed Guest Cookie | Revalidates stock/pricing and returns `{ valid, blockingIssues, warnings, cart }`. |

---

## 8. Header Count Convention & Checkout Handoff (Module 11)

- **Cart Count Convention**: The global header badge renders `summary.itemCount`, equal to the **total quantity of valid available units** across all active line items in the cart.
- **Module 11 Checkout Handoff**: Checkout (Module 11) will call `CartService.validateCart()` (`POST /api/v1/cart/validate`) prior to payment/order creation, consume `blockingIssues` to halt invalid checkouts, read authoritative `*Paise` totals from `CartPricingService`, and execute transactional inventory deduction only upon confirmed order creation.
