# Payment Gateway Integration & Secure Payment Processing (Module 12)

This document details the provider-independent payment architecture, Razorpay SDK v2.9.8 integration, test-mode setup, cryptographic signature & webhook verification, state machine, idempotency & retry controls, MongoDB schemas, refund integration boundary, and production checklist.

---

## 1. Architecture Overview

Module 12 enforces a strict **backend-authoritative trust model**:
- Frontend Angular never calculates payment totals, trusts callback responses as final, or collects sensitive credentials (card numbers, CVV, UPI PINs, or bank passwords).
- Provider interactions are abstracted behind `PaymentGatewayProvider` (`backend/src/features/payments/providers/payment-provider.interface.ts`), enabling additional gateways without altering checkout or order orchestration.
- Razorpay Standard Checkout (`razorpay@2.9.8`) is implemented in `RazorpayPaymentProvider`.

---

## 2. Razorpay Test Credentials Setup & Environment Variables

### Dashboard Steps (Test Mode)
1. Sign in to the Razorpay Dashboard and switch the top toggle to **Test Mode**.
2. Navigate to **Account & Settings -> API Keys** and generate a Test Key Pair (`rzp_test_...` Key ID and Key Secret).
3. Navigate to **Account & Settings -> Webhooks**, add webhook URL `https://<your-domain>/api/v1/webhooks/razorpay` (use a secure tunnel such as ngrok only when testing live webhooks locally), select events (`payment.authorized`, `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`), and copy your **Webhook Secret**.

### Backend Environment Variables (`backend/.env`)
```env
PAYMENT_PROVIDER=razorpay
PAYMENT_ENVIRONMENT=test
RAZORPAY_KEY_ID=rzp_test_yourKeyIdHere
RAZORPAY_KEY_SECRET=your_test_key_secret_here
RAZORPAY_WEBHOOK_SECRET=your_test_webhook_secret_here
```

- **Environment Isolation**: `env.config.ts` rejects `rzp_live_*` keys when `PAYMENT_ENVIRONMENT=test` and rejects `rzp_test_*` keys when `PAYMENT_ENVIRONMENT=live`. In `NODE_ENV=production` + `PAYMENT_ENVIRONMENT=live`, missing Razorpay credentials halt startup safely.
- **Zero Secret Leakage**: `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` stay strictly server-side; only the public `keyId` is sent to Angular inside `PaymentInitiationResponseDto.checkoutOptions`. Never commit `.env` credentials or place secrets in `frontend/src/environments/`.

---

## 3. Database Schemas

### `payments` Collection (`PaymentModel`)
- `user`: `ObjectId` (ref `User`, indexed)
- `checkoutSession`: `ObjectId` (ref `CheckoutSession`, indexed)
- `checkoutReference` & unique `paymentReference` (`PAY-...`)
- `provider`: `'razorpay'`, `environment`: `'test' | 'live'`
- `providerOrderId`: unique `String`
- `providerPaymentId`: partial unique `String | null` (`{ providerPaymentId: { $type: 'string' } }`) preventing double-capture across payment attempts
- `providerMethod`: non-sensitive method label (`upi`, `card`, etc.)
- `amountMinor`: integer minor units (**paise**), `refundedAmountMinor`: integer paise, `currency`: `'INR'`
- `status`: `'created' | 'pending' | 'authorized' | 'captured' | 'failed' | 'cancelled' | 'expired' | 'refunded' | 'partially_refunded'`
- `verificationStatus`: `'unverified' | 'verified' | 'failed'`
- `idempotencyKey`: unique SHA-256 hex digest preventing duplicate gateway order creation
- `failureCode`, `failureReason`, `refunds[]`, and transition timestamps (`paidAt`, `authorizedAt`, `failedAt`, `cancelledAt`, `refundedAt`).

### `payment_events` Collection (`PaymentEventModel`)
- Immutable audit trail linking `payment`, `provider`, partial unique `providerEventId` (preventing duplicate webhook processing), `eventType`, `receivedAt`, `processedAt`, `processingStatus` (`'received' | 'processed' | 'failed' | 'ignored_duplicate'`), `errorMessage`, and sanitized `safePayloadMetadata`.

---

## 4. State Transitions & Idempotency

Controlled transitions in `PAYMENT_STATUS_TRANSITIONS`:
- `created -> pending | failed | cancelled | expired`
- `pending -> authorized | captured | failed | cancelled | expired`
- `authorized -> captured | failed | cancelled | expired`
- `captured -> partially_refunded | refunded` (**never downgrades to pending/failed/cancelled**)
- Terminal states (`failed`, `cancelled`, `expired`, `refunded`) allow no backward transitions; customer retries spawn a fresh `Payment` record after live checkout revalidation (`POST /api/v1/payments/:paymentId/retry`).

---

## 5. Payment Initiation & Server Verification Flows

1. **Initiation (`POST /api/v1/payments/initiate`)**:
   - Re-validates owned `CheckoutSession` (`status === 'payment_ready'`) via `CheckoutService.validateSession`.
   - Rejects sessions that already have a `'captured'` payment (`409 PAYMENT_ALREADY_CAPTURED`).
   - Reuses active `'pending'` orders idempotently for identical `(user, checkoutSessionId, amountMinor, currency)`.
   - Calls server-side `Razorpay.orders.create` in integer paise and returns safe Checkout modal configuration.
2. **Checkout Modal (`/checkout/payment`)**:
   - Loads `https://checkout.razorpay.com/v1/checkout.js` dynamically browser-side via `PlatformService`.
   - Forwards `razorpay_order_id`, `razorpay_payment_id`, and `razorpay_signature` to `POST /api/v1/payments/verify`.
3. **Server Verification (`POST /api/v1/payments/verify`)**:
   - Verifies Razorpay HMAC-SHA256 payment signature via official `validatePaymentVerification`.
   - Calls `razorpay.payments.fetch(paymentId)` server-side to confirm `order_id`, exact `amountMinor`, `currency`, and status (`authorized` vs `captured`) before transitioning the local transaction atomically.

---

## 6. Raw-Body Webhook Verification (`POST /api/v1/webhooks/razorpay`)

- Mounted in `backend/src/app.ts` **before global `express.json()`** using `express.raw({ type: 'application/json', limit: '256kb' })` so `req.body` holds exact raw bytes.
- Validates `X-Razorpay-Signature` via `validateWebhookSignature(rawText, signature, RAZORPAY_WEBHOOK_SECRET)`.
- Deduplicates events using `PaymentEvent.providerEventId` unique index (`200 OK` duplicate acknowledgment without double state changes, while failed event records permit idempotent recovery).
- Out-of-order events (`payment.authorized` or `payment.failed` arriving after `payment.captured`) cannot overwrite settled status.

---

## 7. Refund Preparation & Module 13 Order Boundary

- `PaymentReconciliationService.processAuthorizedRefund` validates captured state, refundable remaining balance (`amountMinor - refundedAmountMinor`), invokes `provider.createRefund`, and records audit events. Customer routes do **not** expose direct refund execution (reserved for Module 20 / Admin workflows).
- No finalized Order record is created and zero `Product` inventory is deducted in Module 12. Module 13 will consume verified `'captured'` / `'authorized'` `PublicPaymentDto` records together with `CheckoutSessionDto` inside transactional order placement.

---

## 8. Production Activation Checklist

- [ ] Switch `PAYMENT_ENVIRONMENT=live` and configure `rzp_live_*` credentials + separate Live Webhook Secret in production secret store.
- [ ] Enforce `NODE_ENV=production`, `COOKIE_SECURE=true`, HTTPS termination, and strict CORS origins.
- [ ] Configure Razorpay Dashboard live webhooks pointing to `https://<api-domain>/api/v1/webhooks/razorpay` with `order.paid`, `payment.captured`, `payment.failed`, and `refund.processed`.
- [ ] Verify rate limits and alert monitoring on `payment_events` with `processingStatus: 'failed'`.
