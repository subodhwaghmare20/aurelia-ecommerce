# Module 20: Customer Support, Returns, Refunds & Cancellations System

## 1. Architecture Overview

Module 20 adds customer support ticketing, configurable return policies, partial/full order returns with warehouse inspection, full/partial order cancellation requests, idempotent inventory restoration, and gateway-backed refund orchestration with asynchronous webhook reconciliation.

All eligibility rules, refund balances, inventory restocks, state transitions, and coupon disposition policies execute authoritatively on the backend.

---

## 2. Customer Support Ticket Workflow

- **Model**: `SupportTicketModel` (`support_tickets`) with unique `ticketNumber` (`TKT-YYYYMMDD-XXXXXX`), `customer`, optional `relatedOrder`, `category`, `priority` (`low | normal | high | urgent`), `status` (`open | in_progress | waiting_for_customer | waiting_for_admin | resolved | closed`), `assignedAgent`, `messages`, `attachments`, `resolution`, and private `internalNotes`.
- **Internal Note Privacy**: `internalNotes` are stripped from every customer-facing DTO and endpoint (`/api/v1/support/tickets*`) and are only accessible via authorized staff endpoints (`/api/v1/admin/support/tickets*`).
- **Private Attachments**: Uploaded under `private-uploads/support/` (outside static `/uploads`), validated by file size (<= 5 MB), extension, MIME type, and actual binary magic bytes (JPG/PNG/WebP/PDF, max 5 files), and served exclusively through authenticated ownership/RBAC + HMAC-signed URLs with `X-Content-Type-Options: nosniff` and `Cache-Control: private, no-store`.

---

## 3. Return Policy Configuration

- **Model**: `ReturnPolicyModel` (`return_policies`) managed via `/api/v1/admin/returns/policies`.
- **Configurable Fields**: `returnWindowDays`, `eligibleCategories`, `eligibleProducts`, `nonReturnableProducts`, `allowedReasons`, `conditionRequirements`, `allowOpenedProducts`, `allowPartialReturns`, `returnShippingPayer` (`customer_paid | seller_paid | conditional_seller_on_defect`), `refundMethodRules`, and `restoreCouponOnFullPreShipCancel`.
- **Policy Snapshots**: Evaluating eligibility displays the active policy to the customer prior to submission (`GET /api/v1/users/me/return-eligibility/:orderId`), and `ReturnRequestModel.policySnapshot` freezes the policy at submission time so future admin edits do not affect historical returns.

---

## 4. Return Request Lifecycle & Inspection

14-state controlled transition graph (`canTransitionReturnStatus`):
- `requested` -> `under_review` / `approved` / `rejected` / `cancelled`
- `under_review` -> `approved` / `rejected` / `cancelled`
- `approved` -> `pickup_scheduled` / `in_transit` / `received` / `refund_processing` / `cancelled`
- `pickup_scheduled` -> `in_transit` / `received` / `cancelled`
- `in_transit` -> `received`
- `received` -> `inspection_pending` / `inspection_passed` / `inspection_failed`
- `inspection_pending` -> `inspection_passed` / `inspection_failed`
- `inspection_passed` -> `refund_processing` / `completed`
- `inspection_failed` -> `completed`
- `refund_processing` -> `refunded` / `completed`
- `refunded` -> `completed`

**Concurrency & Quantity Protection**: Sum of requested/active quantities across non-rejected/non-cancelled return requests on an order is checked post-insert with rollback so concurrent return requests cannot exceed `orderedQuantity`.

**Warehouse Inspection & Inventory Integration**:
- `POST /api/v1/admin/returns/:id/inspection` records per-item `quantityReceived`, `condition`, `passed`, `restockable`, and `restockQuantity` with inspection image evidence (`private-uploads/inspections/`).
- Restockable units call `OrderInventoryService.restoreReturnStock` with unique idempotency keys (`return-restock:<returnId>:<sku>:<warehouse>`) writing `InventoryMovementModel` (`stock_returned`), while non-restockable units log zero-delta `stock_damaged` audit movements without inflating sellable stock.

---

## 5. Order Cancellations & Inventory Integration

- **Customer Flow**: `POST /api/v1/orders/:orderId/cancellation-requests` validates order ownership, order fulfillment state, and `ShipmentModel` packing/shipping state, supporting full cancellations and partial item cancellations on unshipped/unpacked quantities.
- **Admin Review & Idempotent Stock Restoration**: `PATCH /api/v1/admin/cancellations/:id/approve` uses `OrderInventoryService.restorePartialCancellationStock` with per-request idempotency keys (`partial-cancel-restore:<cancellationId>:<sku>:<warehouse>`) so stock is restored once and never double-added on retries.

---

## 6. Refund Lifecycle, Balance Rules & Coupon Policy

- **Model**: `RefundModel` (`refunds`) with unique `refundReference` (`RFD-YYYYMMDD-XXXXXX`), `idempotencyKey`, `providerRefundId` (partial unique), `status` (`requested | pending | processing | succeeded | failed | cancelled`), and integer-paise `breakdown`.
- **Balance & Calculation Rules**: Calculated from frozen order snapshots (`items`, `itemDiscountAllocations`, `pricing`), deducting proportional catalog/campaign/coupon discounts and previous active/succeeded refunds so cumulative refunds can never exceed captured payment amounts (`remainingRefundableBalancePaise`). Shipping is refunded only on full pre-shipment cancellation or eligible seller-fault full returns under policy.
- **Gateway & Webhooks**: Uses `RazorpayPaymentProvider` (test mode in development). Synchronous `'pending'` responses keep the refund in `'processing'` until verified webhooks (`POST /api/v1/webhooks/refunds/:provider` or `POST /api/v1/webhooks/razorpay`) deliver `refund.processed` (verified via HMAC signature and deduplicated via `PaymentEventModel.providerEventId`). Failed refunds move to `'failed'` and support admin retry (`POST /api/v1/admin/refunds/:id/retry`). Out-of-order late `refund.created` events never downgrade `'succeeded'` refunds.
- **Coupon & Promotion Policy (`CouponRedemptionService.applyPostOrderDisposition`)**:
  - Partial cancellations, partial returns, post-delivery full returns, and failed refunds retain `confirmed` coupon redemptions so single-use/promotional quotas cannot be re-farmed.
  - Full pre-shipment cancellations restore confirmed coupon usage idempotently ONLY when `restoreCouponOnFullPreShipCancel` is enabled on the store policy.

---

## 7. API Endpoints Summary

- **Customer Support**: `POST/GET /api/v1/support/tickets`, `GET /api/v1/support/tickets/:id`, `POST .../messages`, `PATCH .../close`, `PATCH .../reopen`, `GET .../attachments/:attachmentId`
- **Admin Support**: `GET /api/v1/admin/support/tickets`, `GET .../agents`, `GET .../tickets/:id`, `PATCH .../assign|status|priority`, `POST .../messages|internal-notes`, `GET .../attachments/:attachmentId`
- **Customer Returns & Cancellations & Refunds**: `GET /api/v1/users/me/return-eligibility/:orderId`, `POST/GET /api/v1/returns`, `GET /api/v1/returns/:id`, `POST /api/v1/returns/:id/cancel`, `GET .../attachments/:attachmentId`, `POST/GET /api/v1/orders/:orderId/cancellation-requests`, `GET /api/v1/users/me/refunds`, `GET /api/v1/refunds/:id`, `GET /api/v1/users/me/notifications`
- **Admin Returns, Cancellations & Refunds**: `GET/POST/PATCH /api/v1/admin/returns/policies*`, `GET /api/v1/admin/returns`, `GET /api/v1/admin/returns/:id`, `PATCH .../approve|reject|status`, `POST .../inspection|notes`, `GET /api/v1/admin/cancellations`, `PATCH .../approve|reject`, `GET/POST /api/v1/admin/refunds`, `POST /api/v1/admin/refunds/:id/retry`
- **Webhooks**: `POST /api/v1/webhooks/refunds/:provider` (and unified sync in `POST /api/v1/webhooks/razorpay`)

---

## 8. Configuration & Testing

No extra secrets are required beyond existing MongoDB, JWT, CSRF, and Razorpay test/webhook secrets. Note: In-app notifications are persisted in `InAppNotificationModel`; email/SMS delivery belongs to Module 21.

Run automated tests:
```bash
npm --prefix backend run test
npm --prefix frontend run test -- --watch=false
```
