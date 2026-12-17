# Product Reviews, Ratings & Questions/Answers System (Module 14)

Module 14 implements verified customer reviews, MongoDB-aggregated star distributions, secure image uploads, helpful voting, abuse reporting, product Q&A, RBAC moderation APIs, and customer review account management.

---

## 1. Review Eligibility & Policy (`backend/src/features/reviews/config/review-rules.config.ts`)

- **Verified Purchase Check (`PurchaseEligibilityService`)**: Queries `OrderModel` to confirm customer ownership, verified payment capture (`captured` / `partially_refunded`), matching product & order item, and completed delivery (`fulfillmentStatus === 'delivered'`). Cancelled/undelivered orders never qualify.
- **No Unreviewed Fabrication**: Frontend `StarRating` renders `No reviews yet` when `reviewCount === 0`, and `ProductModel.rating` (`average`, `count`) is updated via MongoDB `$group` aggregation (`ReviewAggregationService`) whenever approved reviews change.
- **Initial Moderation Policy**: Configurable `initialReviewStatus`, `initialQuestionStatus`, `initialCustomerAnswerStatus` (`'pending'` by default) plus `autoFlagReportThreshold` (`3` unique customer reports auto-flag approved reviews cleanly).

---

## 2. Database Models & Indexes

| Model | Collection | Key Indexes |
| --- | --- | --- |
| `ProductReviewModel` | `product_reviews` | Unique partial `{ customer, product, orderItemId }` (`isDeleted: false`), `{ product, status, isDeleted, createdAt }`, `{ product, status, isDeleted, rating }`, `{ product, status, isDeleted, helpfulVotesCount }`, `{ customer, isDeleted, createdAt }` |
| `ReviewHelpfulVoteModel` | `review_helpful_votes` | Unique `{ review, customer }` |
| `ReviewReportModel` | `review_reports` | Unique `{ review, reporter }` |
| `ProductQuestionModel` | `product_questions` | `{ product, status, isDeleted, createdAt }`, `{ customer, isDeleted, createdAt }` |
| `ProductAnswerModel` | `product_answers` | `{ question, status, isDeleted, createdAt }` |
| `ModerationAuditLogModel` | `moderation_audit_logs` | `{ targetType, targetId, createdAt }`, `{ createdAt }` |

---

## 3. REST APIs Added

- **Product Reviews & Eligibility (`/api/v1/products/:productId/...`)**:
  - `GET /reviews` — Paginated approved reviews with sorting (`recent`, `oldest`, `highest`, `lowest`, `helpful`) & filtering (`rating`, `verifiedOnly`, `withImages`).
  - `GET /reviews/summary` — Live MongoDB aggregation rating summary & 5→1 percentage bars.
  - `GET /reviews/eligibility` — Authenticated purchase eligibility evaluation.
  - `POST /reviews` — Authenticated `multipart/form-data` / JSON review creation (max 5 JPG/PNG/WebP images <= 2 MB each, magic-byte signature validation, sanitized text).
- **Review Operations (`/api/v1/reviews/:reviewId/...`)**:
  - `GET /:reviewId`, `PATCH /:reviewId` (`reviews:update:own`), `DELETE /:reviewId` (`reviews:delete:own`).
  - `POST /:reviewId/helpful`, `DELETE /:reviewId/helpful` (blocks self-voting & duplicate votes).
  - `POST /:reviewId/report` (duplicate-safe reason reporting + auto-flag threshold).
- **Customer Review Account**: `GET /api/v1/users/me/reviews`
- **Product Q&A**: `GET /api/v1/products/:productId/questions`, `POST /api/v1/products/:productId/questions`, `POST /api/v1/questions/:questionId/answers` (backend derives `customer` \| `verified_purchaser` \| `support` \| `admin`), `PATCH /api/v1/questions/:questionId`, `DELETE /api/v1/questions/:questionId`.
- **Admin Moderation Backend (`/api/v1/admin/...`)**:
  - `GET /admin/reviews` (`reviews:read`), `GET /admin/reviews/:reviewId`, `PATCH /admin/reviews/:reviewId/moderate` (`reviews:moderate` / `reviews:hide` / `reviews:restore` / `reviews:delete`).
  - `GET /admin/questions` (`questions:read`), `PATCH /admin/questions/:questionId/moderate` (`questions:moderate`).

---

## 4. Storage & Upload Configuration

Review media uses `StorageProvider.saveReviewMedia()` in `LocalStorageProvider` (saving validated JPG/PNG/WebP assets under `uploads/reviews/` served via `/uploads/reviews/*`). Production multi-node deployments can swap `StorageProvider` for S3/GCS/R2 object storage without modifying controllers or schemas.

