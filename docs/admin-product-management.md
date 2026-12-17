# Module 16 — Complete Admin Product Management System

## 1. Architecture Overview

Module 16 adds end-to-end backend and Angular Admin product management on top of the existing `ProductModel`, `CategoryModel`, `BrandModel`, `OrderModel`, and `StorageProvider` abstractions without duplicating schemas or modifying unrelated customer modules.

- **Backend Feature (`backend/src/features/admin-products/`)**:
  - `config/product-admin-rules.config.ts` — configurable return/replacement max windows, allowed product types/statuses/conditions/shipping classes, and bulk/variant/spec limits.
  - `types/admin-product.types.ts` — allowlisted input & response DTO contracts (excluding `costPrice` and `minimumSellingPrice` unless caller holds cost-price authorization).
  - `validators/admin-product.validator.ts` — strict payload & query parser preventing mass assignment, computing authoritative integer-paise discounts/selling prices, validating variant SKU/attribute uniqueness, shipping dimensions, and return windows.
  - `services/admin-product.service.ts` — paginated/filtered catalog search, product create/edit/publish/unpublish/archive, idempotent product duplication (`stockCount = 0`, reset rating/popularity, saved as draft), bulk actions, and order-integrity-preserving delete (`archived_for_order_integrity` when historical orders reference the product).
  - `services/admin-product-image.service.ts` — multi-file magic-byte validated image uploads (`JPG`, `PNG`, `WebP`, up to 5 MB each / 10 max per product), rollback on batch failure, deterministic reordering, primary image promotion, metadata/replacement updates, last-image protection for published items, and reference-checked storage cleanup.
  - `controllers/admin-product.controller.ts` & `routes/admin-product.routes.ts` — mounted in `backend/src/modules/admin/routes/admin.routes.ts`.

- **Frontend Feature (`frontend/src/app/features/admin/products/`)**:
  - Pages: `AdminProductListPage` (`/admin/products`), `AdminProductCreatePage` (`/admin/products/create`), `AdminProductEditPage` (`/admin/products/edit/:productId`), and `AdminProductDetailsPage` (`/admin/products/:productId`).
  - Reusable components: `ProductTableComponent`, `ProductFormComponent`, `ProductBasicInfoComponent`, `ProductPricingComponent`, `ProductImageManagerComponent`, `ProductSpecificationsComponent`, `ProductVariantsComponent`, `ProductShippingComponent`, `ProductSeoComponent`, and `ProductStatusComponent`.
  - Unsaved changes guard (`unsavedProductChangesGuard`) and upload progress tracking (`ProductImageService`).

---

## 2. Permissions & Security Controls

Permissions in `backend/src/authorization/constants/permissions.ts` & frontend `authorization.models.ts`:
- `products:read` — list/view admin product details (without `costPrice` unless paired with update/cost permission).
- `products:create` — create draft products and duplicate existing products.
- `products:update` — edit allowlisted product fields and pricing.
- `products:publish` — publish/unpublish storefront visibility.
- `products:archive` — archive/soft-hide products.
- `products:delete` — delete unreferenced products or archive order-referenced products.
- `products:manage_images` — upload, reorder, set primary, edit metadata, replace, and delete product images.
- `products:cost_price:read` — authorize viewing/editing `costPrice` and `minimumSellingPrice` (never exposed on public `/api/v1/products*` endpoints).

Every mutating endpoint enforces `verifyOriginHeader`, `requireJsonPayload` (with explicit multipart exemption on `/admin/products/:productId/images*`), `verifyCsrf`, per-route rate limiters, audit logging (`product_*` events in `auth_audit_logs`), and strict backend permission checks.

---

## 3. Image Storage Configuration

| Variable | Default | Description |
| :--- | :--- | :--- |
| `MEDIA_STORAGE_PROVIDER` | `local-dev` | Active storage adapter (`local-dev` or `s3`) |
| `MEDIA_S3_BUCKET` | _(blank)_ | Target S3/object storage bucket when external provider is enabled |
| `MEDIA_S3_REGION` | _(blank)_ | Region for external bucket |
| `MEDIA_CLOUD_CDN_BASE_URL` | _(blank)_ | Public CDN URL prefix when using external object storage |
| `MEDIA_MAX_PRODUCT_IMAGES` | `10` | Maximum gallery + primary images per product |
| `MEDIA_PRODUCT_IMAGE_MAX_BYTES` | `5242880` | Max upload size per image in bytes (default 5 MB) |
