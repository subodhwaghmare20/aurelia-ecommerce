import { Router } from 'express';
import { requireAnyPermission } from '../../../authorization/middlewares/authorize-permission.middleware';
import { verifyCsrf } from '../../../middlewares/security.middleware';
import { asyncHandler } from '../../../utils/async-handler.util';
import { adminOrderController } from '../controllers/admin-order.controller';
import { adminShipmentController } from '../controllers/admin-shipment.controller';

export function createAdminOrderShipmentRouter(): Router {
  const router = Router();

  // Admin Orders Management
  router.get(
    '/orders',
    requireAnyPermission(['orders.admin.read', 'orders:read', 'orders:manage']),
    asyncHandler(adminOrderController.listOrders),
  );
  router.get(
    '/orders/export',
    requireAnyPermission(['orders.admin.read', 'reports:export', 'orders:manage']),
    asyncHandler(adminOrderController.exportOrdersCsv),
  );
  router.get(
    '/orders/managers',
    requireAnyPermission(['orders.admin.assign', 'orders.admin.read', 'orders:manage']),
    asyncHandler(adminOrderController.listOrderManagers),
  );
  router.patch(
    '/orders/bulk/status',
    verifyCsrf,
    requireAnyPermission(['orders.admin.update', 'orders:update', 'orders:manage']),
    asyncHandler(adminOrderController.bulkUpdateStatus),
  );
  router.get(
    '/orders/:orderId',
    requireAnyPermission(['orders.admin.read', 'orders:read', 'orders:manage']),
    asyncHandler(adminOrderController.getOrderDetail),
  );
  router.patch(
    '/orders/:orderId/status',
    verifyCsrf,
    requireAnyPermission(['orders.admin.update', 'orders:update', 'orders:manage']),
    asyncHandler(adminOrderController.updateOrderStatus),
  );
  router.post(
    '/orders/:orderId/cancellation-decision',
    verifyCsrf,
    requireAnyPermission(['orders.admin.update', 'orders:update', 'orders:manage']),
    asyncHandler(adminOrderController.processCancellation),
  );
  router.patch(
    '/orders/:orderId/assignment',
    verifyCsrf,
    requireAnyPermission(['orders.admin.assign', 'orders:manage']),
    asyncHandler(adminOrderController.assignOrder),
  );
  router.patch(
    '/orders/:orderId/warehouse',
    verifyCsrf,
    requireAnyPermission(['orders.admin.update', 'orders:update', 'orders:manage']),
    asyncHandler(adminOrderController.assignWarehouse),
  );
  router.get(
    '/orders/:orderId/notes',
    requireAnyPermission(['orders.admin.notes', 'orders.admin.read', 'orders:manage']),
    asyncHandler(adminOrderController.listNotes),
  );
  router.post(
    '/orders/:orderId/notes',
    verifyCsrf,
    requireAnyPermission(['orders.admin.notes', 'orders.admin.update', 'orders:manage']),
    asyncHandler(adminOrderController.addNote),
  );

  // Carrier & Shipment Management
  router.get(
    '/shipments/carriers',
    requireAnyPermission(['shipments.read', 'shipments.create', 'shipments:manage']),
    adminShipmentController.listCarriers,
  );
  router.get(
    '/shipments/export',
    requireAnyPermission(['shipments.read', 'reports:export', 'shipments:manage']),
    asyncHandler(adminShipmentController.exportShipmentsCsv),
  );
  router.get(
    '/shipments',
    requireAnyPermission(['shipments.read', 'shipments:manage']),
    asyncHandler(adminShipmentController.listShipments),
  );
  router.post(
    '/shipments',
    verifyCsrf,
    requireAnyPermission(['shipments.create', 'shipments:manage']),
    asyncHandler(adminShipmentController.createShipment),
  );
  router.get(
    '/shipments/:shipmentId',
    requireAnyPermission(['shipments.read', 'shipments:manage']),
    asyncHandler(adminShipmentController.getShipmentById),
  );
  router.patch(
    '/shipments/:shipmentId',
    verifyCsrf,
    requireAnyPermission(['shipments.update', 'shipments:manage']),
    asyncHandler(adminShipmentController.updateShipment),
  );
  router.patch(
    '/shipments/:shipmentId/status',
    verifyCsrf,
    requireAnyPermission(['shipments.update', 'shipments.cancel', 'shipments:manage']),
    asyncHandler(adminShipmentController.updateShipmentStatus),
  );
  router.post(
    '/shipments/:shipmentId/tracking-events',
    verifyCsrf,
    requireAnyPermission(['shipments.tracking.update', 'shipments:manage']),
    asyncHandler(adminShipmentController.addTrackingEvent),
  );
  router.get(
    '/shipments/:shipmentId/tracking',
    requireAnyPermission(['shipments.tracking.read', 'shipments.read', 'shipments:manage']),
    asyncHandler(adminShipmentController.getTrackingHistory),
  );
  router.get(
    '/shipments/:shipmentId/label',
    requireAnyPermission([
      'shipments.labels.read',
      'shipments.labels.download',
      'shipments:manage',
    ]),
    asyncHandler(adminShipmentController.getShipmentLabel),
  );

  return router;
}
