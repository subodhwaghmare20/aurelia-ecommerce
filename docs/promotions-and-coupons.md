# Module 19: Coupons, Discounts, Offers & Promotional Campaign Management

## 1. Architecture Overview

Module 19 provides a centralized, backend-authoritative promotion and pricing engine reused across product listings, product details, shopping cart, checkout sessions, payment initiation/redemption, order snapshots, and admin analytics.

- **Centralized Calculation Engine**: `PromotionEngineService` computes all automatic offers, Buy X Get Y benefits, shipping waivers, coupon discounts, item-level allocations, and tax adjustments exclusively on integer currency minor units (paise).
- **Zero Client Trust**: Discount values, coupon stacking decisions, tax adjustments, and shipping waivers submitted by the browser are never trusted; totals are recalculated on the backend at every cart, checkout, payment, and order transition.

---

## 2. Database Models & Indexes

1. **`CouponModel`** (`coupons`):
   - Unique normalized uppercase `code` (`{ code: 1 }`, unique index), `name`, `description`.
   - `discountType` (`percentage | fixed_amount | free_shipping`), `discountValue`, `maxDiscountPaise`.
   - `minCartAmountPaise`, `minItemCount`, product/category/brand inclusions and exclusions.
   - `startsAt`, `expiresAt`, `totalUsageLimit`, `perCustomerUsageLimit`, atomic `currentUsageCount`.
   - Customer targeting (`firstOrderOnly`, `newCustomerOnly`, `allowedCustomerIds`, `allowedCustomerRoles`).
   - `isStackable`, `stackWithAutoCampaigns`, `priority`, `isPubliclyListed`, `status` (`active | paused | expired | archived`), audit refs (`createdBy`, `updatedBy`).
2. **`PromotionCampaignModel`** (`promotioncampaigns`):
   - Automatic campaigns supporting `product_discount`, `category_discount`, `brand_discount`, `cart_discount`, `free_shipping`, and `buy_x_get_y`.
   - Configurable `buyQuantity`, `getQuantity`, `getDiscountPercent`, `maxFreeQuantity`, `priority`, `stackable`, schedule windows, usage limits, `bannerImage` (`/uploads/promotions/`), and `displayConfig`.
   - Unique `{ slug: 1 }`, `{ status: 1, startsAt: 1, expiresAt: 1, priority: -1 }`.
3. **`CouponRedemptionModel`** (`couponredemptions`):
   - Tracks `pending`, `confirmed`, and `released` redemptions linked to `coupon`, `customer`, `checkoutSession`, `payment`, `order`, `idempotencyKey` (unique), and discount snapshots.
   - Unique partial indexes on `{ order: 1, coupon: 1 }` and `{ payment: 1, coupon: 1 }` for active/confirmed states prevent duplicate redemptions.

---

## 3. Discount Calculation Order & Stacking Rules

1. **Catalogue Item Pricing**: Selling price minus catalog MRP (`catalogProductDiscountPaise`).
2. **Automatic Promotional Campaigns** (sorted by `priority DESC, createdAt ASC`):
   - Product / Category / Brand / Cart percentage or fixed discounts (clamped to remaining eligible line subtotal).
   - **Buy X Get Y**: Groups eligible units and applies `getDiscountPercent` onto the **cheapest** eligible unit(s) up to `maxFreeQuantity` / `maxDiscountPaise`.
   - Lower-priority non-shipping automatic campaigns stop if an applied campaign sets `stackable: false`.
   - Automatic `free_shipping` campaigns waive remaining shipping when minimum purchase & eligibility rules pass.
3. **Coupon Codes**:
   - Multiple coupons combine ONLY if every applied coupon has `isStackable: true`.
   - Coupons with `stackWithAutoCampaigns: false` cannot combine with active merchandise automatic campaigns.
   - Percentage caps (`maxDiscountPaise`) and fixed caps prevent discounts from exceeding remaining eligible totals.
4. **Proportional Allocation & Tax Recalculation**:
   - Merchandise promotion discounts distribute proportionally in integer paise across eligible lines (with deterministic remainder allocation) so GST inclusive/exclusive tax reflects net payable merchandise.
5. **Final Payable Total**:
   `max(0, netMerchandiseAfterPromotionsPaise + exclusiveTaxPaise + effectiveShippingChargePaise)`.

---

## 4. Safe Redemption Lifecycle & Cancellation Policy

1. **Cart & Checkout Preview**: Validates capacity without permanently consuming quota.
2. **Payment Initiation (`PaymentService.initiatePayment`)**: Atomically increments `CouponModel.currentUsageCount` (`$expr: { $lt: ['$currentUsageCount', '$totalUsageLimit'] }`) and creates a `pending` `CouponRedemptionModel` inside a MongoDB transaction/compensating block.
3. **Payment Failure / Cancel / Retry**: Releases `pending` redemptions (`status: 'released'`) and atomically decrements `currentUsageCount` (`> 0`) so failed attempts never lock out quota.
4. **Order Placement (`OrderPlacementService.placeOrder`)**: Transitions `pending` redemptions to `confirmed` with `order` linkage, atomically increments automatic campaign counters, and freezes `appliedCouponSnapshots`, `appliedCampaignSnapshots`, and `itemDiscountAllocations` on the Order document. Future admin edits to coupons/campaigns never affect historical orders.
5. **Post-Order Cancellation Policy**: Confirmed redemptions from completed orders remain `confirmed` when an order is cancelled after placement; usage restoration and coupon adjustment during full return/refund settlement belong to Module 20.

---

## 5. API Endpoints

### Customer & Public APIs
- `GET /api/v1/promotions/active` (`?highlight=true` supported)
- `GET /api/v1/promotions/:id`
- `POST /api/v1/coupons/validate` (rate-limited, backend cart evaluation)
- `POST /api/v1/cart/apply-coupon`
- `DELETE /api/v1/cart/remove-coupon`
- `POST /api/v1/checkout/validate-coupon`
- `POST /api/v1/checkout/sessions/:sessionId/apply-coupon`
- `DELETE /api/v1/checkout/sessions/:sessionId/remove-coupon`
- `GET /api/v1/users/me/coupons` (authenticated customer's eligible coupons with sensitive eligibility IDs redacted)

### Admin APIs (`/api/v1/admin/*`, RBAC + CSRF protected)
- `GET /api/v1/admin/coupons`, `POST /api/v1/admin/coupons` (supports single, `autoGenerateCode`, and `bulkCount` up to 100)
- `GET | PATCH | DELETE /api/v1/admin/coupons/:id`, `PATCH /api/v1/admin/coupons/:id/status`
- `GET /api/v1/admin/coupons/:id/redemptions`
- `GET | POST /api/v1/admin/promotions`
- `GET | PATCH | DELETE /api/v1/admin/promotions/:id`, `PATCH /api/v1/admin/promotions/:id/status`
- `POST /api/v1/admin/promotions/:id/banner` (multipart JPG/PNG/WebP magic-byte validated)
- `GET /api/v1/admin/promotions/analytics`

---

## 6. Environment Variables & Testing

No new mandatory secrets are required; existing MongoDB, JWT, and CSRF settings apply.

Run tests:
```bash
npm --prefix backend run test
npm --prefix frontend run test -- --watch=false
```
