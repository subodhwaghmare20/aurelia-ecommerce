# Module 18: Admin Order Management, Shipment Management & Delivery Tracking

## Architecture Overview

Module 18 delivers full-stack operational fulfillment, partial/multi-shipment parcel creation, signed carrier webhook ingestion, immutable shipment tracking timelines, staff-only internal order notes, and customer shipment tracking visibility across Angular SSR and Express/MongoDB.

### Core Invariants & Security Controls

1. **Fulfillment vs Payment Isolation**:
   - Admin order status transitions (`pending_confirmation → confirmed → processing → packed → shipped → out_for_delivery → delivered`, plus controlled cancellation & return paths) are validated server-side against `ORDER_FULFILLMENT_TRANSITIONS`.
   - Administrators cannot mark unpaid online orders or COD orders as `captured` via fulfillment endpoints; payment verification remains isolated to Module 12 payment reconciliation.
2. **Phone Number & Staff Note Privacy**:
   - Customer phone numbers on admin order listings and detail endpoints are redacted (`null` / `[Restricted]`) unless the authenticated staff member holds `customers:read`.
   - `OrderInternalNoteModel` records (`general`, `processing`, `packing`, `customer_communication`, `exception`) are append-only and never returned in customer-facing endpoints (`/api/v1/users/me/orders*` or `/api/v1/users/me/shipments*`).
3. **Partial Shipment & Quantity Reconciliation**:
   - Before creating a shipment (`POST /api/v1/admin/shipments`), the backend aggregates all active (non-cancelled) shipments for the order and rejects requests exceeding `orderedQuantity - shippedQuantity`.
   - Warehouse selection checks active `WarehouseModel` state and verifies multi-warehouse SKU allocations without bypassing Module 17 inventory controls.
   - Shipping charges use the order's verified `shippingOptionSnapshot.chargePaise` (`configured_rate`) on the initial shipment or authorized `manual_entry`; fake carrier rates and fake carrier labels are never fabricated.
4. **Carrier Integration Abstraction & Webhook Security**:
   - `CarrierProvider` defines `checkServiceability`, `getRates`, `createShipment`, `getLabel`, `getTracking`, `cancelShipment`, `verifyWebhookSignature`, and `parseWebhookPayload`.
   - Active providers:
     - `ManualCarrierProvider` (`manual`): honest manual dispatch with `isCarrierConfirmed: false` tracking events and optional external labels.
     - `WebhookHmacCarrierProvider` (`delhivery`, `shiprocket`, `bluedart`, `custom_carrier`): HMAC-SHA256 verification against the raw request buffer (`POST /api/v1/webhooks/shipping/:provider`) using `SHIPPING_WEBHOOK_SECRET` with `crypto.timingSafeEqual`.
   - Duplicate webhook deliveries are deduplicated via `(shipment, externalEventId)` and `(shipment, rawEventHash)` unique partial indexes.
   - Out-of-order tracking events preserve immutable history (`ShipmentTrackingEventModel`) without allowing stale events to regress `Shipment.status` backwards.
5. **Cancellation & Inventory Safety**:
   - Post-dispatch cancellation is blocked (`409 IRREVERSIBLE_SHIPMENT_EXISTS`) once parcels enter `shipped`, `in_transit`, `out_for_delivery`, or `delivered`.
   - Approved cancellations restore warehouse inventory once via `OrderInventoryService` (`idempotencyKey`) and coordinate payment refunds via `PaymentReconciliationService` without fabricated refund confirmation.

## API Endpoints Summary

### Admin Orders
- `GET /api/v1/admin/orders` (paginated filters: `search`, `queue`, `status`, `paymentStatus`, `paymentMethod`, `shippingMethod`, `warehouseId`, `minTotal`, `maxTotal`, `dateFrom`, `dateTo`, `sort`)
- `GET /api/v1/admin/orders/export` (formula-injection-safe CSV)
- `GET /api/v1/admin/orders/managers`
- `PATCH /api/v1/admin/orders/bulk/status`
- `GET /api/v1/admin/orders/:orderId`
- `PATCH /api/v1/admin/orders/:orderId/status`
- `POST /api/v1/admin/orders/:orderId/cancellation-decision`
- `PATCH /api/v1/admin/orders/:orderId/assignment`
- `PATCH /api/v1/admin/orders/:orderId/warehouse`
- `GET|POST /api/v1/admin/orders/:orderId/notes`

### Admin Shipments & Carrier Webhooks
- `GET /api/v1/admin/shipments/carriers`
- `GET /api/v1/admin/shipments/export`
- `GET|POST /api/v1/admin/shipments`
- `GET|PATCH /api/v1/admin/shipments/:shipmentId`
- `PATCH /api/v1/admin/shipments/:shipmentId/status`
- `GET /api/v1/admin/shipments/:shipmentId/tracking`
- `POST /api/v1/admin/shipments/:shipmentId/tracking-events`
- `GET /api/v1/admin/shipments/:shipmentId/label`
- `POST /api/v1/webhooks/shipping/:provider` (raw JSON body + `X-Shipping-Signature` HMAC-SHA256)

### Customer Order & Shipment Tracking
- `GET /api/v1/users/me/orders/:orderId/tracking` (returns order timeline + customer-safe `shipments[]` + `fulfillmentProgress`)
- `GET /api/v1/users/me/shipments/:shipmentId` (owner-protected single shipment details & tracking events)

