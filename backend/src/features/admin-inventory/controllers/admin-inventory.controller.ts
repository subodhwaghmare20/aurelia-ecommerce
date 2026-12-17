import type { Request, Response } from 'express';
import type { AuthorizedSubject } from '../../../authorization/types/authorization.types';
import { buildAuthorizedSubject } from '../../../authorization/utils/authorization.utils';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import { sendSuccessResponse } from '../../../utils/api-response.util';
import { adminInventoryService } from '../services/admin-inventory.service';
import { stockTransferService } from '../services/stock-transfer.service';
import {
  parseAdjustStockPayload,
  parseInventoryListQuery,
  parseMovementListQuery,
  parseReceiveStockPayload,
  parseStockTransferCreatePayload,
  parseThresholdUpdatePayload,
  parseTransferListQuery,
} from '../validators/admin-inventory.validator';

function resolveActor(req: Request): {
  readonly actor: AuthorizedSubject;
  readonly canViewCost: boolean;
} {
  const actor = buildAuthorizedSubject(req);
  if (!actor) {
    throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required.');
  }
  const canViewCost = actor.permissions.includes('inventory:view_cost');
  return { actor, canViewCost };
}

export class AdminInventoryController {
  public readonly getSummary = async (_req: Request, res: Response): Promise<void> => {
    const summary = await adminInventoryService.getSummary();
    sendSuccessResponse(res, { summary }, 'Inventory summary fetched successfully', HTTP_STATUS.OK);
  };

  public readonly listInventory = async (req: Request, res: Response): Promise<void> => {
    const { canViewCost } = resolveActor(req);
    const query = parseInventoryListQuery(req.query);
    const data = await adminInventoryService.listInventory(query, canViewCost);
    sendSuccessResponse(res, data, 'Inventory items fetched successfully', HTTP_STATUS.OK);
  };

  public readonly listLowStock = async (req: Request, res: Response): Promise<void> => {
    const { canViewCost } = resolveActor(req);
    const query = parseInventoryListQuery(req.query);
    const data = await adminInventoryService.listLowStock(query, canViewCost);
    sendSuccessResponse(res, data, 'Low stock items fetched successfully', HTTP_STATUS.OK);
  };

  public readonly receiveStock = async (req: Request, res: Response): Promise<void> => {
    const { actor, canViewCost } = resolveActor(req);
    const payload = parseReceiveStockPayload(req.body, req.headers['x-idempotency-key']);
    const result = await adminInventoryService.receiveStock(payload, actor, canViewCost, req);
    sendSuccessResponse(
      res,
      result,
      result.idempotentReplay
        ? 'Duplicate stock receipt replayed safely'
        : 'Stock received successfully',
      result.idempotentReplay ? HTTP_STATUS.OK : HTTP_STATUS.CREATED,
    );
  };

  public readonly adjustStock = async (req: Request, res: Response): Promise<void> => {
    const { actor, canViewCost } = resolveActor(req);
    const payload = parseAdjustStockPayload(req.body, req.headers['x-idempotency-key']);
    const result = await adminInventoryService.adjustStock(payload, actor, canViewCost, req);
    sendSuccessResponse(
      res,
      result,
      result.idempotentReplay
        ? 'Duplicate stock adjustment replayed safely'
        : 'Stock adjusted successfully',
      HTTP_STATUS.OK,
    );
  };

  public readonly updateThresholds = async (req: Request, res: Response): Promise<void> => {
    const { actor, canViewCost } = resolveActor(req);
    const itemId = String(req.params['itemId'] ?? '');
    const payload = parseThresholdUpdatePayload(req.body);
    const item = await adminInventoryService.updateThresholds(
      itemId,
      payload,
      actor,
      canViewCost,
      req,
    );
    sendSuccessResponse(res, { item }, 'Stock thresholds updated successfully', HTTP_STATUS.OK);
  };

  public readonly listMovements = async (req: Request, res: Response): Promise<void> => {
    const { canViewCost } = resolveActor(req);
    const query = parseMovementListQuery(req.query);
    const data = await adminInventoryService.listMovements(query, canViewCost);
    sendSuccessResponse(res, data, 'Inventory movements fetched successfully', HTTP_STATUS.OK);
  };

  public readonly exportMovementsCsv = async (req: Request, res: Response): Promise<void> => {
    const { actor, canViewCost } = resolveActor(req);
    const query = parseMovementListQuery(req.query);
    const { csv, filename } = await adminInventoryService.exportMovementsCsv(
      query,
      canViewCost,
      actor,
      req,
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.status(HTTP_STATUS.OK).send(csv);
  };

  public readonly listTransfers = async (req: Request, res: Response): Promise<void> => {
    const query = parseTransferListQuery(req.query);
    const data = await stockTransferService.listTransfers(query);
    sendSuccessResponse(res, data, 'Stock transfers fetched successfully', HTTP_STATUS.OK);
  };

  public readonly getTransferById = async (req: Request, res: Response): Promise<void> => {
    const transferId = String(req.params['transferId'] ?? '');
    const transfer = await stockTransferService.getTransferById(transferId);
    sendSuccessResponse(res, { transfer }, 'Stock transfer fetched successfully', HTTP_STATUS.OK);
  };

  public readonly createTransfer = async (req: Request, res: Response): Promise<void> => {
    const { actor } = resolveActor(req);
    const payload = parseStockTransferCreatePayload(req.body, req.headers['x-idempotency-key']);
    const transfer = await stockTransferService.createTransfer(payload, actor, req);
    sendSuccessResponse(
      res,
      { transfer },
      'Stock transfer created successfully',
      HTTP_STATUS.CREATED,
    );
  };

  public readonly initiateTransfer = async (req: Request, res: Response): Promise<void> => {
    const { actor } = resolveActor(req);
    const transferId = String(req.params['transferId'] ?? '');
    const transfer = await stockTransferService.transitionTransfer(
      transferId,
      'initiate',
      '',
      actor,
      req,
    );
    sendSuccessResponse(res, { transfer }, 'Stock transfer initiated', HTTP_STATUS.OK);
  };

  public readonly dispatchTransfer = async (req: Request, res: Response): Promise<void> => {
    const { actor } = resolveActor(req);
    const transferId = String(req.params['transferId'] ?? '');
    const transfer = await stockTransferService.transitionTransfer(
      transferId,
      'dispatch',
      '',
      actor,
      req,
    );
    sendSuccessResponse(res, { transfer }, 'Stock transfer marked in transit', HTTP_STATUS.OK);
  };

  public readonly completeTransfer = async (req: Request, res: Response): Promise<void> => {
    const { actor } = resolveActor(req);
    const transferId = String(req.params['transferId'] ?? '');
    const transfer = await stockTransferService.transitionTransfer(
      transferId,
      'complete',
      '',
      actor,
      req,
    );
    sendSuccessResponse(res, { transfer }, 'Stock transfer completed successfully', HTTP_STATUS.OK);
  };

  public readonly cancelTransfer = async (req: Request, res: Response): Promise<void> => {
    const { actor } = resolveActor(req);
    const transferId = String(req.params['transferId'] ?? '');
    const reason =
      req.body &&
      typeof req.body === 'object' &&
      typeof (req.body as Record<string, unknown>)['reason'] === 'string'
        ? String((req.body as Record<string, unknown>)['reason'])
        : '';
    const transfer = await stockTransferService.transitionTransfer(
      transferId,
      'cancel',
      reason,
      actor,
      req,
    );
    sendSuccessResponse(res, { transfer }, 'Stock transfer cancelled successfully', HTTP_STATUS.OK);
  };
}

export const adminInventoryController = new AdminInventoryController();
