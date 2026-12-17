import type { Request, Response } from 'express';
import { buildAuthorizedSubject } from '../../../authorization/utils/authorization.utils';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import { sendSuccessResponse } from '../../../utils/api-response.util';
import { cancellationService } from '../services/cancellation.service';
import {
  validateCancellationDecisionPayload,
  validateCancellationListQuery,
  validateCreateCancellationRequestPayload,
} from '../validators/cancellation.validator';

function readParam(req: Request, key: string): string {
  const raw = req.params[key];
  return (Array.isArray(raw) ? raw[0] : raw) ?? '';
}

export class CancellationController {
  public createRequest = async (req: Request, res: Response): Promise<void> => {
    const actor = buildAuthorizedSubject(req);
    if (!actor) throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');

    const payload = validateCreateCancellationRequestPayload(
      (req.body ?? {}) as Record<string, unknown>,
    );
    const cancellationRequest = await cancellationService.requestCustomerCancellation(
      actor,
      readParam(req, 'orderId'),
      payload,
      req,
    );
    sendSuccessResponse(
      res,
      { cancellationRequest },
      'Cancellation request submitted successfully',
      HTTP_STATUS.CREATED,
    );
  };

  public listOrderRequests = async (req: Request, res: Response): Promise<void> => {
    const actor = buildAuthorizedSubject(req);
    if (!actor) throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');

    const requests = await cancellationService.listOrderCancellationRequests(
      actor,
      readParam(req, 'orderId'),
    );
    sendSuccessResponse(
      res,
      { cancellationRequests: requests },
      'Order cancellation requests retrieved successfully',
    );
  };

  public listAdminCancellations = async (req: Request, res: Response): Promise<void> => {
    const query = validateCancellationListQuery(req.query);
    const data = await cancellationService.listAdminCancellations(query);
    sendSuccessResponse(res, data, 'Cancellation requests retrieved successfully');
  };

  public approveAdminCancellation = async (req: Request, res: Response): Promise<void> => {
    const actor = buildAuthorizedSubject(req);
    if (!actor) throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    const { reason } = validateCancellationDecisionPayload(
      (req.body ?? {}) as Record<string, unknown>,
      false,
    );
    const cancellationRequest = await cancellationService.approveCancellation(
      readParam(req, 'id'),
      reason,
      actor,
      req,
    );
    sendSuccessResponse(res, { cancellationRequest }, 'Cancellation request approved');
  };

  public rejectAdminCancellation = async (req: Request, res: Response): Promise<void> => {
    const actor = buildAuthorizedSubject(req);
    if (!actor) throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    const { reason } = validateCancellationDecisionPayload(
      (req.body ?? {}) as Record<string, unknown>,
      true,
    );
    const cancellationRequest = await cancellationService.rejectCancellation(
      readParam(req, 'id'),
      reason,
      actor,
      req,
    );
    sendSuccessResponse(res, { cancellationRequest }, 'Cancellation request rejected');
  };
}

export const cancellationController = new CancellationController();
