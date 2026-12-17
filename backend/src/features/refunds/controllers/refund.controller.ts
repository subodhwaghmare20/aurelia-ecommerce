import type { Request, Response } from 'express';
import { buildAuthorizedSubject } from '../../../authorization/utils/authorization.utils';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import { sendSuccessResponse } from '../../../utils/api-response.util';
import { refundService } from '../services/refund.service';
import {
  validateInitiateRefundPayload,
  validateRefundListQuery,
} from '../validators/refund.validator';

function readParam(req: Request, key: string): string {
  const raw = req.params[key];
  return (Array.isArray(raw) ? raw[0] : raw) ?? '';
}

export class RefundController {
  public listMyRefunds = async (req: Request, res: Response): Promise<void> => {
    const actor = buildAuthorizedSubject(req);
    if (!actor) throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    const query = validateRefundListQuery(req.query);
    const data = await refundService.listCustomerRefunds(actor.id, query);
    sendSuccessResponse(res, data, 'Refund history retrieved successfully');
  };

  public getMyRefund = async (req: Request, res: Response): Promise<void> => {
    const actor = buildAuthorizedSubject(req);
    if (!actor) throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    const refund = await refundService.getCustomerRefundDetail(actor, readParam(req, 'id'));
    sendSuccessResponse(res, { refund }, 'Refund details retrieved successfully');
  };

  public listAdminRefunds = async (req: Request, res: Response): Promise<void> => {
    const query = validateRefundListQuery(req.query);
    const data = await refundService.listAdminRefunds(query);
    sendSuccessResponse(res, data, 'Admin refunds retrieved successfully');
  };

  public getAdminRefund = async (req: Request, res: Response): Promise<void> => {
    const refund = await refundService.getAdminRefundDetail(readParam(req, 'id'));
    sendSuccessResponse(res, { refund }, 'Admin refund details retrieved successfully');
  };

  public initiateAdminRefund = async (req: Request, res: Response): Promise<void> => {
    const actor = buildAuthorizedSubject(req);
    if (!actor) throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');

    const payload = validateInitiateRefundPayload((req.body ?? {}) as Record<string, unknown>);
    const refund = await refundService.initiateRefund({
      orderId: payload.orderId,
      returnRequestId: payload.returnRequestId,
      cancellationRequestId: payload.cancellationRequestId,
      overrideAmountPaise: payload.amountPaise,
      reason: payload.reason,
      idempotencyKey: payload.idempotencyKey,
      actor,
      req,
    });
    sendSuccessResponse(res, { refund }, 'Refund initiated', HTTP_STATUS.CREATED);
  };

  public retryAdminRefund = async (req: Request, res: Response): Promise<void> => {
    const actor = buildAuthorizedSubject(req);
    if (!actor) throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    const refund = await refundService.retryRefund(readParam(req, 'id'), actor, req);
    sendSuccessResponse(res, { refund }, 'Refund retry dispatched');
  };

  public handleRefundWebhook = async (req: Request, res: Response): Promise<void> => {
    const rawBody = Buffer.isBuffer(req.body)
      ? req.body
      : Buffer.from(JSON.stringify(req.body ?? {}));
    const provider = readParam(req, 'provider');
    const signatureHeader =
      typeof req.headers['x-razorpay-signature'] === 'string'
        ? req.headers['x-razorpay-signature']
        : undefined;
    const eventIdHeader =
      typeof req.headers['x-razorpay-event-id'] === 'string'
        ? req.headers['x-razorpay-event-id']
        : undefined;

    const result = await refundService.processDedicatedRefundWebhook({
      providerName: provider,
      rawBody,
      signatureHeader,
      eventIdHeader,
      req,
    });
    sendSuccessResponse(res, result, 'Refund webhook processed');
  };
}

export const refundController = new RefundController();
