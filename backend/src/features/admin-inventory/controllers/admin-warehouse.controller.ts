import type { Request, Response } from 'express';
import type { AuthorizedSubject } from '../../../authorization/types/authorization.types';
import { buildAuthorizedSubject } from '../../../authorization/utils/authorization.utils';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import { sendSuccessResponse } from '../../../utils/api-response.util';
import { adminWarehouseService } from '../services/admin-warehouse.service';
import { parseWarehouseWritePayload } from '../validators/admin-inventory.validator';

function resolveActor(req: Request): AuthorizedSubject {
  const actor = buildAuthorizedSubject(req);
  if (!actor) {
    throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required.');
  }
  return actor;
}

export class AdminWarehouseController {
  public readonly listWarehouses = async (req: Request, res: Response): Promise<void> => {
    const rawStatus = req.query['status'];
    const status = rawStatus === 'active' || rawStatus === 'inactive' ? rawStatus : 'all';
    const warehouses = await adminWarehouseService.listWarehouses(status);
    sendSuccessResponse(res, { warehouses }, 'Warehouses fetched successfully', HTTP_STATUS.OK);
  };

  public readonly getWarehouseById = async (req: Request, res: Response): Promise<void> => {
    const warehouseId = String(req.params['warehouseId'] ?? '');
    const warehouse = await adminWarehouseService.getWarehouseById(warehouseId);
    sendSuccessResponse(res, { warehouse }, 'Warehouse fetched successfully', HTTP_STATUS.OK);
  };

  public readonly createWarehouse = async (req: Request, res: Response): Promise<void> => {
    const actor = resolveActor(req);
    const payload = parseWarehouseWritePayload(req.body, true);
    const warehouse = await adminWarehouseService.createWarehouse(payload, actor, req);
    sendSuccessResponse(res, { warehouse }, 'Warehouse created successfully', HTTP_STATUS.CREATED);
  };

  public readonly updateWarehouse = async (req: Request, res: Response): Promise<void> => {
    const actor = resolveActor(req);
    const warehouseId = String(req.params['warehouseId'] ?? '');
    const payload = parseWarehouseWritePayload(req.body, false);
    const warehouse = await adminWarehouseService.updateWarehouse(warehouseId, payload, actor, req);
    sendSuccessResponse(res, { warehouse }, 'Warehouse updated successfully', HTTP_STATUS.OK);
  };

  public readonly deactivateOrDeleteWarehouse = async (
    req: Request,
    res: Response,
  ): Promise<void> => {
    const actor = resolveActor(req);
    const warehouseId = String(req.params['warehouseId'] ?? '');
    const mode = req.query['mode'] === 'delete' ? 'delete' : 'deactivate';
    const result = await adminWarehouseService.deactivateOrDeleteWarehouse(
      warehouseId,
      mode,
      actor,
      req,
    );
    sendSuccessResponse(
      res,
      result,
      result.mode === 'delete'
        ? 'Warehouse deleted successfully'
        : 'Warehouse deactivated successfully',
      HTTP_STATUS.OK,
    );
  };
}

export const adminWarehouseController = new AdminWarehouseController();
