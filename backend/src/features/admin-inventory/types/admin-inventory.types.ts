import type {
  InventoryMovementType,
  InventoryReferenceType,
} from '../../orders/models/inventory-movement.model';
import type { StockTransferStatus } from '../models/stock-transfer.model';
import type { WarehouseStatus } from '../models/warehouse.model';

export interface WarehouseDto {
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

export interface WarehouseWriteInput {
  readonly name?: string;
  readonly code?: string;
  readonly addressLine1?: string;
  readonly addressLine2?: string;
  readonly city?: string;
  readonly state?: string;
  readonly postalCode?: string;
  readonly country?: string;
  readonly contactName?: string;
  readonly contactPhone?: string;
  readonly contactEmail?: string;
  readonly isPrimary?: boolean;
  readonly status?: WarehouseStatus;
  readonly notes?: string;
}

export type StockHealthStatus = 'healthy' | 'low_stock' | 'out_of_stock';

export interface InventoryItemDto {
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

export interface InventorySummaryDto {
  readonly totalSkus: number;
  readonly totalUnitsPhysical: number;
  readonly totalUnitsReserved: number;
  readonly totalUnitsAvailable: number;
  readonly lowStockCount: number;
  readonly outOfStockCount: number;
  readonly activeWarehousesCount: number;
  readonly pendingTransfersCount: number;
}

export interface InventoryListQuery {
  readonly search: string;
  readonly warehouseId: string;
  readonly stockStatus: 'all' | StockHealthStatus;
  readonly page: number;
  readonly limit: number;
}

export interface StockReceiveInput {
  readonly productId: string;
  readonly variantSku: string | null;
  readonly warehouseId: string;
  readonly quantity: number;
  readonly reason: string;
  readonly supplierReference: string;
  readonly purchaseReference: string;
  readonly unitCost: number | null;
  readonly reorderLevel?: number;
  readonly maxStockLevel?: number | null;
  readonly idempotencyKey: string | null;
}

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

export interface StockAdjustmentInput {
  readonly productId: string;
  readonly variantSku: string | null;
  readonly warehouseId: string;
  readonly adjustmentType: StockAdjustmentType;
  readonly quantity: number;
  readonly reason: string;
  readonly referenceType?: InventoryReferenceType;
  readonly referenceId?: string | null;
  readonly idempotencyKey: string | null;
}

export interface ThresholdUpdateInput {
  readonly reorderLevel: number;
  readonly maxStockLevel: number | null;
}

export interface StockTransferLineInput {
  readonly productId: string;
  readonly variantSku: string | null;
  readonly quantity: number;
}

export interface StockTransferCreateInput {
  readonly sourceWarehouseId: string;
  readonly destinationWarehouseId: string;
  readonly items: readonly StockTransferLineInput[];
  readonly notes: string;
  readonly status: 'draft' | 'initiated';
  readonly idempotencyKey: string | null;
}

export interface StockTransferLineDto {
  readonly productId: string;
  readonly variantSku: string | null;
  readonly sku: string;
  readonly productName: string;
  readonly quantity: number;
}

export interface StockTransferDto {
  readonly id: string;
  readonly transferNumber: string;
  readonly sourceWarehouseId: string;
  readonly sourceWarehouseName: string;
  readonly sourceWarehouseCode: string;
  readonly destinationWarehouseId: string;
  readonly destinationWarehouseName: string;
  readonly destinationWarehouseCode: string;
  readonly status: StockTransferStatus;
  readonly items: readonly StockTransferLineDto[];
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

export interface InventoryMovementDto {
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
  readonly referenceType: InventoryReferenceType;
  readonly referenceId: string | null;
  readonly supplierReference: string;
  readonly purchaseReference: string;
  readonly unitCost: number | null;
  readonly createdByName: string | null;
  readonly createdAt: string;
}

export interface MovementListQuery {
  readonly search: string;
  readonly warehouseId: string;
  readonly productId: string;
  readonly movementType: 'all' | InventoryMovementType;
  readonly dateFrom: Date | null;
  readonly dateTo: Date | null;
  readonly page: number;
  readonly limit: number;
}
