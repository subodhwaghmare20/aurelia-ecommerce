# Address Management and Checkout System (Module 11)

This document describes the architecture, schemas, international validation rules, configurable demo shipping calculations, checkout session lifecycle, security controls, and Module 12 payment handoff boundary in Aurelia Commerce.

---

## 1. Customer Address Management (`addresses`)

### MongoDB Schema (`addresses` / `AddressModel`)
- `user`: `ObjectId` (ref `User`, required)
- `fullName`, `mobile`, `alternateMobile` (nullable), `addressLine1`, `addressLine2`, `landmark` (nullable)
- `city`, `state`, `postalCode` (trimmed uppercase), `country` (2-letter uppercase ISO code, default `'IN'`)
- `addressType`: `'home' | 'work' | 'other'`
- `isDefault`: `Boolean`
- `isArchived`: `Boolean`
- **Indexes**:
  - `{ user: 1, isArchived: 1, createdAt: -1 }`
  - Unique partial index `{ user: 1, isDefault: 1 }` (`partialFilterExpression: { isDefault: true, isArchived: false }`) enforces **at most one default delivery address per customer** at the database level.

### Default Address & Deletion Strategy
- When a customer creates their first address, `isDefault` automatically defaults to `true`.
- Creating, updating, or toggling a new default address clears previous default flags for that customer first so the partial unique index stays consistent.
- Deleting an active default address automatically promotes the customer's next most recently updated address (if one exists) to `isDefault: true`.
- Configurable limit: `MAX_SAVED_ADDRESSES = 15` per customer.

### International & Country-Aware Validation
`backend/src/features/addresses/validators/address.validator.ts` enforces:
- Trimmed strings, bounded field lengths, normalized mobile numbers (`normalizeMobileNumber` / `isValidMobileNumber`).
- `COUNTRY_ADDRESS_RULES` validates postal codes by ISO country code (`IN` 6-digit PIN `^[1-9][0-9]{5}$`, `US` 5-digit/ZIP+4, `GB` UK postcode, `CA`, `AU`, `SG`, `AE`, plus an alphanumeric international fallback).
- Mass-assignment protection explicitly rejects client-supplied `user`, `userId`, `_id`, or unlisted keys.

### Address REST Endpoints (`/api/v1/users/me/addresses`)
| Method | Path | Permission | Purpose |
| --- | --- | --- | --- |
| `GET` | `/` | `profile:read:own` | Lists all active addresses owned by the customer. |
| `POST` | `/` | `profile:update:own` + CSRF | Creates a new validated address. |
| `GET` | `/:addressId` | `profile:read:own` | Retrieves one owned address (`404` otherwise). |
| `PATCH` | `/:addressId` | `profile:update:own` + CSRF | Updates fields with cross-field postal/country revalidation. |
| `PATCH` | `/:addressId/default` | `profile:update:own` + CSRF | Promotes an owned address to default. |
| `DELETE` | `/:addressId` | `profile:update:own` + CSRF | Deletes an owned address and promotes fallback default if needed. |

---

## 2. Checkout Architecture & Session Lifecycle (`checkout_sessions`)

### MongoDB Schema (`CheckoutSessionModel`)
- `user`: `ObjectId` (ref `User`, required)
- `checkoutReference`: unique `CHK-...` reference identifier
- `cartReference`: `ObjectId` (ref `Cart`)
- `selectedAddressReference`: `ObjectId | null` + immutable `addressSnapshot`
- `shippingMethod`: `'standard' | 'express' | null`
- `pricingSnapshot`: full integer-paise summary reusing `CartPricingService` + `totalWeightGrams`
- `integrityDigest`: HMAC-SHA256 digest of session totals, address, and shipping selection
- `reviewConfirmedAt`: `Date | null`
- `status`: `'address_pending' | 'shipping_pending' | 'review_ready' | 'payment_ready' | 'expired'`
- `expiresAt`: 30-minute session TTL (`CHECKOUT_RULES.SESSION_TTL_MS`). Expired sessions return `410 Gone` (`CHECKOUT_SESSION_EXPIRED`).

### Multi-Step Flow (`/checkout`)
1. **Step 1 — Delivery Address**: Auto-selects default address if available; allows choosing, adding, editing, setting default, or deleting saved addresses without leaving checkout.
2. **Step 2 — Shipping Method**: Evaluates backend shipping options and recalculates totals.
3. **Step 3 — Order Review**: Revalidates cart stock, publication status, variant eligibility, live pricing, discounts, taxes, and shipping on the backend; flags price/stock updates; requires explicit customer confirmation checkbox.
4. **Step 4 — Payment Preparation**: Displays confirmed delivery address, shipping estimate, verified product list, final calculated amount in INR, checkout reference, and `"Continue to Payment (Module 12)"` integration boundary.

---

## 3. Configurable Shipping, Tax & Pricing Revalidation

- **Pricing Reuse**: `CheckoutValidationService` delegates subtotal, discount, GST calculation (`taxInclusive` vs exclusive `taxPercentage` / `CATEGORY_TAX_BPS_RULES`), stock clamping, and price-change detection to Module 10's `CartPricingService` (strict integer paise math).
- **Shipping Rules (`ShippingService` & `shipping-rules.config.ts`)**:
  - **Estimated Windows Only**: All shipping options are configurable demo estimates (`isEstimateOnly: true`), not live carrier commitments.
  - **Standard Delivery (`standard`)**: Free above `₹999` (`99900` paise) or when all physical items are `freeShippingEligible` (`₹49` standard domestic otherwise), plus `+₹25/kg` heavy-parcel surcharge above `5 kg`; `₹499` international estimate outside `'IN'`. Digital-only carts fulfill at `₹0`.
  - **Express Delivery (`express`)**: Domestic India (`IN`) estimate (`₹149` base, `₹99` at `>= ₹2,500`, plus heavy-parcel surcharge above `5 kg`), disabled automatically for international addresses, remote postal prefixes (`799...`), digital-only carts, and items tagged `hazmat` / `oversized` / `no_express`.
  - **Serviceability**: Postal codes in `UNSERVICEABLE_POSTAL_CODES` (`000000`, `999999`) mark all physical methods unavailable and block confirmation.

---

## 4. Checkout REST Endpoints (`/api/v1/checkout`)

All endpoints enforce `verifyOriginHeader`, `requireJsonPayload`, `requireAuth`, `requirePermission('cart:manage:own')`, `requireOwnership`, and `verifyCsrf` on mutations, plus `Cache-Control: no-store, private`.

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/sessions` | Initializes a checkout session from non-empty cart (`400 EMPTY_CART` if empty). |
| `GET` | `/sessions/:sessionId` | Retrieves & revalidates an active owned checkout session (`410` if expired). |
| `PATCH` | `/sessions/:sessionId/address` | Sets owned delivery address snapshot and advances/resets shipping if needed. |
| `GET` | `/sessions/:sessionId/shipping-methods` | Calculates available shipping methods and fees for chosen address. |
| `PATCH` | `/sessions/:sessionId/shipping` | Validates shipping option and recalculates backend totals. |
| `POST` | `/sessions/:sessionId/validate` | Runs all 14 live validation checks against MongoDB catalog/address/shipping. |
| `GET` | `/sessions/:sessionId/summary` | Returns recalculated backend summary & warnings. |
| `POST` | `/sessions/:sessionId/confirm-review` | Requires valid live validation and marks session `payment_ready`. |

---

## 5. Module 12 & Module 13 Handoff Boundaries

- **Payment Integration (Module 12)**: Module 12 will accept a verified `CheckoutSessionDto` in status `'payment_ready'` (`paymentPreparationStatus: 'ready_for_module_12'`), verify `integrityDigest` + live validation, and initiate authorized payment intents using backend `summary.totalPayablePaise`. Zero card numbers, CVVs, or banking credentials are stored or collected in Module 11.
- **Order Placement (Module 13)**: After payment authorization in Module 12, Module 13 will freeze `addressSnapshot`, shipping charge snapshot, and `pricingSnapshot` into the finalized Order record and perform atomic/transactional `ProductModel` stock deduction.
