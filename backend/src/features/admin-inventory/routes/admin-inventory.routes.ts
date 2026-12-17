import { Router } from 'express';
import { requireAnyPermission } from '../../../authorization/middlewares/authorize-permission.middleware';
import { verifyCsrf } from '../../../middlewares/security.middleware';
import { asyncHandler } from '../../../utils/async-handler.util';
import { adminInventoryController } from '../controllers/admin-inventory.controller';
import { adminWarehouseController } from '../controllers/admin-warehouse.controller';

export function createAdminInventoryRouter(): Router {
  const router = Router();

  // Warehouses
  router.get(
    '/warehouses',
    requireAnyPermission(['warehouses:read', 'inventory:read', 'inventory:manage']),
    asyncHandler(adminWarehouseController.listWarehouses),
  );
  router.get(
    '/warehouses/:warehouseId',
    requireAnyPermission(['warehouses:read', 'inventory:read', 'inventory:manage']),
    asyncHandler(adminWarehouseController.getWarehouseById),
  );
  router.post(
    '/warehouses',
    verifyCsrf,
    requireAnyPermission(['warehouses:create', 'inventory:manage']),
    asyncHandler(adminWarehouseController.createWarehouse),
  );
  router.patch(
    '/warehouses/:warehouseId',
    verifyCsrf,
    requireAnyPermission(['warehouses:update', 'warehouses:deactivate', 'inventory:manage']),
    asyncHandler(adminWarehouseController.updateWarehouse),
  );
  router.delete(
    '/warehouses/:warehouseId',
    verifyCsrf,
    requireAnyPermission(['warehouses:deactivate', 'inventory:manage']),
    asyncHandler(adminWarehouseController.deactivateOrDeleteWarehouse),
  );

  // Inventory Summary, Stock Levels & Low Stock Alerts
  router.get(
    '/inventory/summary',
    requireAnyPermission(['inventory:read', 'inventory:manage']),
    asyncHandler(adminInventoryController.getSummary),
  );
  router.get(
    '/inventory',
    requireAnyPermission(['inventory:read', 'inventory:manage']),
    asyncHandler(adminInventoryController.listInventory),
  );
  router.get(
    '/inventory/low-stock',
    requireAnyPermission(['inventory:read', 'inventory:manage']),
    asyncHandler(adminInventoryController.listLowStock),
  );

  // Stock Receiving, Adjustments & Thresholds
  router.post(
    '/inventory/receive',
    verifyCsrf,
    requireAnyPermission(['inventory:receive', 'inventory:update', 'inventory:manage']),
    asyncHandler(adminInventoryController.receiveStock),
  );
  router.post(
    '/inventory/adjust',
    verifyCsrf,
    requireAnyPermission([
      'inventory:adjust',
      'stock:adjust',
      'inventory:update',
      'inventory:manage',
    ]),
    asyncHandler(adminInventoryController.adjustStock),
  );
  router.patch(
    '/inventory/:itemId/thresholds',
    verifyCsrf,
    requireAnyPermission(['inventory:manage_thresholds', 'inventory:update', 'inventory:manage']),
    asyncHandler(adminInventoryController.updateThresholds),
  );

  // Immutable Movement History & CSV Export
  router.get(
    '/inventory/movements',
    requireAnyPermission(['inventory_movements:read', 'inventory:read', 'inventory:manage']),
    asyncHandler(adminInventoryController.listMovements),
  );
  router.get(
    '/inventory/movements/export',
    requireAnyPermission(['inventory_movements:read', 'reports:export', 'inventory:manage']),
    asyncHandler(adminInventoryController.exportMovementsCsv),
  );

  // Inter-Warehouse Stock Transfers
  router.get(
    '/inventory/transfers',
    requireAnyPermission(['inventory:transfer', 'inventory:read', 'inventory:manage']),
    asyncHandler(adminInventoryController.listTransfers),
  );
  router.get(
    '/inventory/transfers/:transferId',
    requireAnyPermission(['inventory:transfer', 'inventory:read', 'inventory:manage']),
    asyncHandler(adminInventoryController.getTransferById),
  );
  router.post(
    '/inventory/transfers',
    verifyCsrf,
    requireAnyPermission(['inventory:transfer', 'inventory:manage']),
    asyncHandler(adminInventoryController.createTransfer),
  );
  router.post(
    '/inventory/transfers/:transferId/initiate',
    verifyCsrf,
    requireAnyPermission(['inventory:transfer', 'inventory:manage']),
    asyncHandler(adminInventoryController.initiateTransfer),
  );
  router.post(
    '/inventory/transfers/:transferId/dispatch',
    verifyCsrf,
    requireAnyPermission(['inventory:transfer', 'inventory:manage']),
    asyncHandler(adminInventoryController.dispatchTransfer),
  );
  router.post(
    '/inventory/transfers/:transferId/complete',
    verifyCsrf,
    requireAnyPermission(['inventory:transfer', 'inventory:manage']),
    asyncHandler(adminInventoryController.completeTransfer),
  );
  router.post(
    '/inventory/transfers/:transferId/cancel',
    verifyCsrf,
    requireAnyPermission(['inventory:transfer', 'inventory:manage']),
    asyncHandler(adminInventoryController.cancelTransfer),
  );

  return router;
}
