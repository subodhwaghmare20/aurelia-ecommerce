import type { Request, Response } from 'express';
import type { AuthorizedSubject } from '../../../authorization/types/authorization.types';
import { buildAuthorizedSubject } from '../../../authorization/utils/authorization.utils';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import { sendSuccessResponse } from '../../../utils/api-response.util';
import { assertValidObjectId } from '../../../utils/object-id.util';
import { adminOrderService } from '../services/admin-order.service';
import {
  parseAdminOrderListQuery,
  parseCancellationDecisionBody,
  parseOrderAssignmentBody,
  parseOrderBulkStatusBody,
  parseOrderNoteBody,
  parseOrderStatusUpdateBody,
} from '../validators/admin-orders.validator';

function resolveActor(req: Request): AuthorizedSubject {
  const actor = buildAuthorizedSubject(req);
  if (!actor) {
    throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required.');
  }
  return actor;
}

export class AdminOrderController {
  public readonly listOrders = async (req: Request, res: Response): Promise<void> => {
    const actor = resolveActor(req);
    const query = parseAdminOrderListQuery(req.query);
    const data = await adminOrderService.listOrders(query, actor);
    sendSuccessResponse(res, data, 'Admin orders fetched successfully', HTTP_STATUS.OK);
  };

  public readonly exportOrdersCsv = async (req: Request, res: Response): Promise<void> => {
    const actor = resolveActor(req);
    const query = parseAdminOrderListQuery(req.query);
    const { csv, filename } = await adminOrderService.exportOrdersCsv(query, actor, req);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.status(HTTP_STATUS.OK).send(csv);
  };

  public readonly listOrderManagers = async (_req: Request, res: Response): Promise<void> => {
    const managers = await adminOrderService.listOrderManagers();
    sendSuccessResponse(res, { managers }, 'Order managers fetched successfully', HTTP_STATUS.OK);
  };

  public readonly getOrderDetail = async (req: Request, res: Response): Promise<void> => {
    const actor = resolveActor(req);
    const orderId = String(req.params['orderId'] ?? '');
    const detail = await adminOrderService.getOrderDetail(orderId, actor);
    sendSuccessResponse(res, detail, 'Admin order details fetched successfully', HTTP_STATUS.OK);
  };

  public readonly updateOrderStatus = async (req: Request, res: Response): Promise<void> => {
    const actor = resolveActor(req);
    const orderId = String(req.params['orderId'] ?? '');
    const payload = parseOrderStatusUpdateBody(req.body);
    const detail = await adminOrderService.updateOrderStatus(orderId, payload, actor, req);
    sendSuccessResponse(res, detail, 'Order fulfillment status updated', HTTP_STATUS.OK);
  };

  public readonly processCancellation = async (req: Request, res: Response): Promise<void> => {
    const actor = resolveActor(req);
    const orderId = String(req.params['orderId'] ?? '');
    const payload = parseCancellationDecisionBody(req.body);
    const detail = await adminOrderService.processCancellationRequest(orderId, payload, actor, req);
    sendSuccessResponse(
      res,
      detail,
      payload.decision === 'approve'
        ? 'Cancellation request approved'
        : 'Cancellation request rejected',
      HTTP_STATUS.OK,
    );
  };

  public readonly bulkUpdateStatus = async (req: Request, res: Response): Promise<void> => {
    const actor = resolveActor(req);
    const payload = parseOrderBulkStatusBody(req.body);
    const result = await adminOrderService.bulkUpdateStatus(payload, actor, req);
    sendSuccessResponse(res, result, 'Bulk order status update completed', HTTP_STATUS.OK);
  };

  public readonly assignOrder = async (req: Request, res: Response): Promise<void> => {
    const actor = resolveActor(req);
    const orderId = String(req.params['orderId'] ?? '');
    const payload = parseOrderAssignmentBody(req.body);
    const detail = await adminOrderService.assignOrder(
      orderId,
      payload.assignedToUserId,
      actor,
      req,
    );
    sendSuccessResponse(res, detail, 'Order assignment updated successfully', HTTP_STATUS.OK);
  };

  public readonly assignWarehouse = async (req: Request, res: Response): Promise<void> => {
    const actor = resolveActor(req);
    const orderId = String(req.params['orderId'] ?? '');
    const rawBody = req.body as Record<string, unknown> | undefined;
    const warehouseId = typeof rawBody?.['warehouseId'] === 'string' ? rawBody['warehouseId'] : '';
    assertValidObjectId(warehouseId, 'warehouseId');
    const detail = await adminOrderService.assignFulfillmentWarehouse(
      orderId,
      warehouseId,
      actor,
      req,
    );
    sendSuccessResponse(res, detail, 'Fulfillment warehouse updated', HTTP_STATUS.OK);
  };

  public readonly listNotes = async (req: Request, res: Response): Promise<void> => {
    const orderId = String(req.params['orderId'] ?? '');
    const pageRaw = typeof req.query['page'] === 'string' ? req.query['page'] : '1';
    const limitRaw = typeof req.query['limit'] === 'string' ? req.query['limit'] : '20';
    const page = Number.parseInt(pageRaw, 10) || 1;
    const limit = Number.parseInt(limitRaw, 10) || 20;
    const data = await adminOrderService.listInternalNotes(orderId, page, limit);
    sendSuccessResponse(res, data, 'Internal order notes fetched successfully', HTTP_STATUS.OK);
  };

  public readonly addNote = async (req: Request, res: Response): Promise<void> => {
    const actor = resolveActor(req);
    const orderId = String(req.params['orderId'] ?? '');
    const payload = parseOrderNoteBody(req.body);
    const note = await adminOrderService.addInternalNote(orderId, payload, actor, req);
    sendSuccessResponse(res, { note }, 'Internal order note recorded', HTTP_STATUS.CREATED);
  };
}

export const adminOrderController = new AdminOrderController();
