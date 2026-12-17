# Module 17: Category, Brand, Inventory, Stock Management & Warehouse Operations

## Architecture Overview

Module 17 extends the existing MEAN e-commerce platform (`Categories`, `Brands`, `Products`, `Orders`, `RBAC`, and `Admin`) with production-grade taxonomy control, multi-warehouse stock ledgering, stock transfers, immutable movement auditing, and atomic storefront stock synchronization.

### Core Invariants

1. **Formula & Balance Rules**:
   - `availableToSell = Math.max(0, physicalStock - reservedStock)`
   - Negative physical stock and `reservedStock > physicalStock` are rejected at the backend via conditional MongoDB updates (`$expr: { $gte: [...] }`).
2. **Storefront Stock Synchronization**:
   - Storefront sellable quantity (`Product.stockCount`, `Product.variants[].stockQuantity`, `Product.availability`) is computed server-side by `InventorySyncService.syncProductStockFromWarehouses()` across active (`status: 'active'`) warehouses only.
   - Inactive warehouse inventory never counts toward storefront sellability.
3. **Order Integration & Race Protection**:
   - `OrderInventoryService` coordinates atomically with `InventorySyncService.tryAllocateAndDeductWarehouseStock()` using conditional `$expr` updates with compensating rollback on standalone MongoDB or ACID transactions on replica sets.
   - Legacy products without multi-warehouse allocations preserve backward-compatible atomic `ProductModel` `$gte` deductions.
   - Cancellations restore stock atomically to originating warehouses and enforce idempotency keys (`order-restore:...`) to prevent double-restoration.
4. **Stock Transfers**:
   - Lifecycle: `draft` → `initiated` (reserves stock on source warehouse) → `in_transit` → `completed` (debits source `physicalStock` + `reservedStock`, credits destination `physicalStock`, logs paired `stock_transferred_out` and `stock_transferred_in` ledger entries) or `cancelled` (releases source `reservedStock` cleanly).
   - Duplicate completion/cancellation requests are rejected deterministically.
5. **Immutable Movement Ledger**:
   - `InventoryMovementModel` enforces Mongoose pre-hooks blocking `updateOne`, `updateMany`, `findOneAndUpdate`, `deleteOne`, `deleteMany`, and `findOneAndDelete`.
   - Formula-injection-safe CSV export (`GET /api/v1/admin/inventory/movements/export`) prefixes dangerous leading spreadsheet characters with `'`.
6. **RBAC & Sensitive Cost Gating**:
   - Cost pricing (`lastCostPrice`, `unitCost`) is strictly gated behind `inventory:view_cost` (`admin` / `super_admin`) and redacted (`null`) for roles such as `inventory_manager`.

## Key API Endpoints

### Category & Brand Management
- Public: `GET /api/v1/categories`, `GET /api/v1/categories/tree`, `GET /api/v1/categories/:id` (ID or slug), `GET /api/v1/brands`, `GET /api/v1/brands/:id` (ID or slug)
- Admin Categories:
  - `GET /api/v1/admin/categories`
  - `POST /api/v1/admin/categories`
  - `GET /api/v1/admin/categories/:categoryId`
  - `PATCH /api/v1/admin/categories/:categoryId`
  - `PATCH /api/v1/admin/categories/reorder`
  - `POST /api/v1/admin/categories/:categoryId/media?target=image|banner`
  - `DELETE /api/v1/admin/categories/:categoryId?mode=archive|delete&reassignToCategoryId=...`
- Admin Brands:
  - `GET /api/v1/admin/brands`
  - `POST /api/v1/admin/brands`
  - `GET /api/v1/admin/brands/:brandId`
  - `PATCH /api/v1/admin/brands/:brandId`
  - `POST /api/v1/admin/brands/:brandId/media?target=logo|banner`
  - `DELETE /api/v1/admin/brands/:brandId?mode=archive|delete`

### Warehouse & Inventory Operations
- Warehouses: `GET|POST /api/v1/admin/warehouses`, `GET|PATCH|DELETE /api/v1/admin/warehouses/:warehouseId`
- Inventory: `GET /api/v1/admin/inventory/summary`, `GET /api/v1/admin/inventory`, `GET /api/v1/admin/inventory/low-stock`
- Operations: `POST /api/v1/admin/inventory/receive`, `POST /api/v1/admin/inventory/adjust`, `PATCH /api/v1/admin/inventory/:itemId/thresholds`
- Transfers: `GET|POST /api/v1/admin/inventory/transfers`, `POST /api/v1/admin/inventory/transfers/:transferId/(initiate|dispatch|complete|cancel)`
- Audit Ledger: `GET /api/v1/admin/inventory/movements`, `GET /api/v1/admin/inventory/movements/export`
