# Order Placement, History & Tracking (Module 13)

Module 13 integrates verified Module 12 Razorpay payment captures with authoritative backend order placement, transaction-safe atomic inventory deduction, customer order history, status timeline auditing, eligible cancellation handling, and printable order summaries.

---

## 1. Backend Order Creation Workflow (`POST /api/v1/orders`)

1. **Idempotency First**: Looks up existing owned `OrderModel` records by unique `checkoutSession`, explicit `idempotencyKey`, or `paymentId` (replay returns `200 OK` with `{ order, alreadyCreated: true }`).
2. **Checkout Ownership & State Check**: Confirms `CheckoutSession` belongs to the customer, is non-expired, and has status `'payment_ready'`. Acquires an atomic `orderPlacementLockedAt` placement lock to stop concurrent multi-click races.
3. **Payment Verification**: Confirms the linked `PaymentModel` belongs to the customer and session, and holds `status === 'captured'` AND `verificationStatus === 'verified'` (never trusts frontend-submitted payment flags).
4. **Live Re-Validation & Snapshot Construction**: Recomputes cart item prices, item discounts, GST/taxes, and shipping charges in integer minor units (**paise**), builds immutable **item snapshots** (`selectedVariant`, `selectedSpecifications`, SKU, tax/discount breakdown), and captures **shipping/billing address snapshots**.
5. **Transaction & Atomic Conditional Stock Deduction**:
   - Uses `executeWithOptionalTransaction` (MongoDB ACID multi-document transaction on replica sets / Atlas, with compensating rollback on standalone single-node MongoDB).
   - Decrements `variants.$.stockQuantity` and `stockCount` using `$gte: quantity` filters (`OrderInventoryService`) and appends `InventoryMovementModel` audit rows linked to the order.
   - If stock becomes unavailable after payment capture, prior partial deductions roll back, `PaymentEventModel` records `order_inventory_shortage_after_capture`, and `409 Conflict` is returned without creating a falsely confirmed order.
6. **Status History & Completion**: Appends `OrderStatusHistoryModel` milestones (`pending_confirmation` -> `confirmed`), marks `CheckoutSession.status = 'completed'`, clears customer `Cart.items`, and returns `201 Created`.

---

## 2. Database Collections & Indexes

- **`orders` (`OrderModel`)**: Unique indexes on `orderNumber`, `checkoutSession`, `idempotencyKey`, partial unique `payment`, and compound customer indexes (`{ user: 1, createdAt: -1 }`, `{ user: 1, fulfillmentStatus: 1, createdAt: -1 }`).
- **`order_status_history` (`OrderStatusHistoryModel`)**: Indexed `{ order: 1, occurredAt: 1 }` storing every validated status transition.
- **`inventory_movements` (`InventoryMovementModel`)**: Indexed `{ product: 1, createdAt: -1 }` and `{ order: 1 }` recording `order_deduction` and `cancellation_restoration` deltas.

---

## 3. Customer Order REST APIs

All routes enforce `verifyOriginHeader`, `requireJsonPayload`, `requireAuth`, `orders:read:own`, customer ownership (`OrderPolicy` / `requireOwnership`), and `Cache-Control: no-store, private`.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `POST` | `/api/v1/orders` | Idempotent order confirmation from verified payment (`verifyCsrf`, rate limited) |
| `GET` | `/api/v1/users/me/orders` | Paginated customer orders (`page`, `limit`, `status`, `search`, `dateFrom`, `dateTo`, `sort=newest\|oldest`) |
| `GET` | `/api/v1/users/me/orders/:orderId` | Owned order detail by ID or `orderNumber` (including print summary config) |
| `GET` | `/api/v1/users/me/orders/:orderId/tracking` | Genuine order status history and tracking data |
| `POST` | `/api/v1/users/me/orders/:orderId/cancel` | Eligible cancellation (`pending_confirmation \| confirmed \| processing`), stock restoration, and refund initiation boundary |

---

## 4. Environment Configuration for Order Summaries

Optional variables in `backend/.env` configure printable summary metadata without fabricating tax registration credentials:

```env
BUSINESS_LEGAL_NAME=Aurelia Commerce
BUSINESS_ADDRESS=
BUSINESS_SUPPORT_EMAIL=support@aureliacommerce.local
BUSINESS_TAX_REGISTRATION_ID=
ORDER_INVOICE_PREFIX=ORD-SUM
```

When `BUSINESS_TAX_REGISTRATION_ID` is blank, `businessSummary.isFormalTaxInvoice` remains `false` and the printable sheet explicitly states that it is a customer order summary rather than a statutory GST tax invoice.
