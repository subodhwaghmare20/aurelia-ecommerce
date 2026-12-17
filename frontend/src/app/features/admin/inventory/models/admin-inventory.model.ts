export type WarehouseStatus = 'active' | 'inactive';
export type StockHealthStatus = 'healthy' | 'low_stock' | 'out_of_stock';
export type StockTransferStatus = 'draft' | 'initiated' | 'in_transit' | 'completed' | 'cancelled';

export type InventoryMovementType =
  | 'order_deduction'
  | 'cancellation_restoration'
  | 'opening_stock'
  | 'stock_received'
  | 'stock_adjustment'
  | 'stock_reserved'
  | 'stock_released'
  | 'stock_deducted'
  | 'stock_returned'
  | 'stock_damaged'
  | 'stock_transferred_in'
  | 'stock_transferred_out';

export type StockAdjustmentType =
  | 'increase'
  | 'decrease'
  | 'set_count'
  | 'damaged'
  | 'expired'
  | 'returned'
  | 'lost'
  | 'found'
  | 'opening_stock';

export interface AdminWarehouse {
  readonly id: string;
  readonly name: string;
  readonly code: string;
  readonly addressLine1: string;
  readonly addressLine2: string;
  readonly city: string;
  readonly state: string;
  readonly postalCode: string;
  readonly country: string;
  readonly contactName: string;
  readonly contactPhone: string;
  readonly contactEmail: string;
  readonly isPrimary: boolean;
  readonly status: WarehouseStatus;
  readonly notes: string;
  readonly skuCount: number;
  readonly totalPhysicalStock: number;
  readonly totalReservedStock: number;
  readonly totalAvailableStock: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface WarehouseWritePayload {
  readonly name: string;
  readonly code: string;
  readonly addressLine1: string;
  readonly addressLine2?: string;
  readonly city: string;
  readonly state: string;
  readonly postalCode: string;
  readonly country?: string;
  readonly contactName?: string;
  readonly contactPhone?: string;
  readonly contactEmail?: string;
  readonly isPrimary?: boolean;
  readonly status?: WarehouseStatus;
  readonly notes?: string;
}

export interface InventorySummary {
  readonly totalSkus: number;
  readonly totalUnitsPhysical: number;
  readonly totalUnitsReserved: number;
  readonly totalUnitsAvailable: number;
  readonly lowStockCount: number;
  readonly outOfStockCount: number;
  readonly activeWarehousesCount: number;
  readonly pendingTransfersCount: number;
}

export interface InventoryItemRecord {
  readonly id: string;
  readonly productId: string;
  readonly productName: string;
  readonly productSlug: string;
  readonly productStatus: string;
  readonly variantSku: string | null;
  readonly sku: string;
  readonly warehouseId: string;
  readonly warehouseName: string;
  readonly warehouseCode: string;
  readonly warehouseStatus: WarehouseStatus;
  readonly physicalStock: number;
  readonly reservedStock: number;
  readonly availableToSell: number;
  readonly reorderLevel: number;
  readonly maxStockLevel: number | null;
  readonly lowStockStatus: StockHealthStatus;
  readonly lastCostPrice: number | null;
  readonly lastReceivedAt: string | null;
  readonly lastAdjustedAt: string | null;
  readonly updatedAt: string;
}

export interface PaginationMeta {
  readonly page: number;
  readonly limit: number;
  readonly totalItems: number;
  readonly totalPages: number;
}

export interface StockTransferLine {
  readonly productId: string;
  readonly variantSku: string | null;
  readonly sku: string;
  readonly productName: string;
  readonly quantity: number;
}

export interface StockTransferRecord {
  readonly id: string;
  readonly transferNumber: string;
  readonly sourceWarehouseId: string;
  readonly sourceWarehouseName: string;
  readonly sourceWarehouseCode: string;
  readonly destinationWarehouseId: string;
  readonly destinationWarehouseName: string;
  readonly destinationWarehouseCode: string;
  readonly status: StockTransferStatus;
  readonly items: readonly StockTransferLine[];
  readonly totalQuantity: number;
  readonly notes: string;
  readonly cancellationReason: string;
  readonly initiatedAt: string | null;
  readonly inTransitAt: string | null;
  readonly completedAt: string | null;
  readonly cancelledAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface InventoryMovementRecord {
  readonly id: string;
  readonly productId: string;
  readonly productName: string;
  readonly variantId: string | null;
  readonly sku: string;
  readonly warehouseId: string | null;
  readonly warehouseName: string | null;
  readonly warehouseCode: string | null;
  readonly orderId: string | null;
  readonly orderNumber: string | null;
  readonly movementType: InventoryMovementType;
  readonly quantityDelta: number;
  readonly previousStock: number;
  readonly newStock: number;
  readonly reason: string;
  readonly referenceType: string;
  readonly referenceId: string | null;
  readonly supplierReference: string;
  readonly purchaseReference: string;
  readonly unitCost: number | null;
  readonly createdByName: string | null;
  readonly createdAt: string;
}
