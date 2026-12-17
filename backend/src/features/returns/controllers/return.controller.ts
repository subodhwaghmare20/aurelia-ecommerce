import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { buildAuthorizedSubject } from '../../../authorization/utils/authorization.utils';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import {
  PRIVATE_ATTACHMENT_MAX_BYTES,
  RETURN_MAX_EVIDENCE_IMAGES,
} from '../../../storage/image-upload.util';
import { ApiError } from '../../../utils/api-error.util';
import { sendSuccessResponse } from '../../../utils/api-response.util';
import { returnEligibilityService } from '../services/return-eligibility.service';
import { returnPolicyService } from '../services/return-policy.service';
import { returnService } from '../services/return.service';
import {
  validateAdminApproveReturnPayload,
  validateAdminRejectReturnPayload,
  validateAdminUpdateReturnStatusPayload,
  validateCreateReturnPayload,
  validateReturnInspectionPayload,
  validateReturnListQuery,
} from '../validators/return.validator';

function readParam(req: Request, key: string): string {
  const raw = req.params[key];
  return (Array.isArray(raw) ? raw[0] : raw) ?? '';
}

const evidenceUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: PRIVATE_ATTACHMENT_MAX_BYTES,
    files: RETURN_MAX_EVIDENCE_IMAGES,
  },
}).array('evidence', RETURN_MAX_EVIDENCE_IMAGES);

export function handleReturnEvidenceUpload(req: Request, res: Response, next: NextFunction): void {
  const contentType = (req.headers['content-type'] ?? '').toLowerCase();
  if (!contentType.includes('multipart/form-data')) {
    next();
    return;
  }
  evidenceUpload(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        next(
          new ApiError(
            HTTP_STATUS.BAD_REQUEST,
            `Evidence file exceeds the maximum size limit of ${PRIVATE_ATTACHMENT_MAX_BYTES / (1024 * 1024)} MB`,
          ),
        );
        return;
      }
      next(new ApiError(HTTP_STATUS.BAD_REQUEST, `Upload error: ${err.message}`));
      return;
    }
    next(err);
  });
}

function getUploadedFiles(req: Request) {
  const raw = (req as Request & { files?: Express.Multer.File[] }).files;
  return Array.isArray(raw)
    ? raw.map((f) => ({
        originalname: f.originalname,
        mimetype: f.mimetype,
        buffer: f.buffer,
      }))
    : [];
}

export class ReturnController {
  public getOrderEligibility = async (req: Request, res: Response): Promise<void> => {
    const actor = buildAuthorizedSubject(req);
    if (!actor) throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');

    const eligibility = await returnEligibilityService.evaluateOrderEligibility(
      actor.id,
      readParam(req, 'orderId'),
    );
    sendSuccessResponse(res, { eligibility }, 'Return eligibility evaluated successfully');
  };

  public createMyReturn = async (req: Request, res: Response): Promise<void> => {
    const actor = buildAuthorizedSubject(req);
    if (!actor) throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');

    const payload = validateCreateReturnPayload((req.body ?? {}) as Record<string, unknown>);
    const returnRequest = await returnService.createCustomerReturn(
      actor,
      { ...payload, files: getUploadedFiles(req) },
      req,
    );
    sendSuccessResponse(
      res,
      { returnRequest },
      'Return request submitted successfully',
      HTTP_STATUS.CREATED,
    );
  };

  public listMyReturns = async (req: Request, res: Response): Promise<void> => {
    const actor = buildAuthorizedSubject(req);
    if (!actor) throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');

    const query = validateReturnListQuery(req.query);
    const data = await returnService.listCustomerReturns(actor.id, query);
    sendSuccessResponse(res, data, 'Return requests retrieved successfully');
  };

  public getMyReturn = async (req: Request, res: Response): Promise<void> => {
    const actor = buildAuthorizedSubject(req);
    if (!actor) throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');

    const returnRequest = await returnService.getCustomerReturnDetail(actor, readParam(req, 'id'));
    sendSuccessResponse(res, { returnRequest }, 'Return request retrieved successfully');
  };

  public cancelMyReturn = async (req: Request, res: Response): Promise<void> => {
    const actor = buildAuthorizedSubject(req);
    if (!actor) throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');

    const body = (req.body ?? {}) as Record<string, unknown>;
    const reason = typeof body['reason'] === 'string' ? body['reason'] : 'Cancelled by customer';
    const returnRequest = await returnService.cancelCustomerReturn(
      actor,
      readParam(req, 'id'),
      reason,
      req,
    );
    sendSuccessResponse(res, { returnRequest }, 'Return request cancelled successfully');
  };

  public downloadMyAttachment = async (req: Request, res: Response): Promise<void> => {
    const actor = buildAuthorizedSubject(req);
    if (!actor) throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');

    const file = await returnService.getAttachmentDownload({
      returnIdentifier: readParam(req, 'id'),
      attachmentId: readParam(req, 'attachmentId'),
      actor,
      isAdminContext: false,
      exp: typeof req.query['exp'] === 'string' ? req.query['exp'] : undefined,
      sig: typeof req.query['sig'] === 'string' ? req.query['sig'] : undefined,
    });

    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Disposition', `inline; filename="${file.fileName.replace(/"/g, '')}"`);
    res.status(HTTP_STATUS.OK).send(file.buffer);
  };

  public listPolicies = async (_req: Request, res: Response): Promise<void> => {
    const policies = await returnPolicyService.listPolicies();
    sendSuccessResponse(res, { policies }, 'Return policies retrieved successfully');
  };

  public createPolicy = async (req: Request, res: Response): Promise<void> => {
    const actor = buildAuthorizedSubject(req);
    if (!actor) throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    const policy = await returnPolicyService.createPolicy(
      (req.body ?? {}) as Record<string, unknown>,
      actor,
      req,
    );
    sendSuccessResponse(res, { policy }, 'Return policy created successfully', HTTP_STATUS.CREATED);
  };

  public updatePolicy = async (req: Request, res: Response): Promise<void> => {
    const actor = buildAuthorizedSubject(req);
    if (!actor) throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    const policy = await returnPolicyService.updatePolicy(
      readParam(req, 'policyId'),
      (req.body ?? {}) as Record<string, unknown>,
      actor,
      req,
    );
    sendSuccessResponse(res, { policy }, 'Return policy updated successfully');
  };

  public listAdminReturns = async (req: Request, res: Response): Promise<void> => {
    const query = validateReturnListQuery(req.query);
    const data = await returnService.listAdminReturns(query);
    sendSuccessResponse(res, data, 'Return requests retrieved successfully');
  };

  public getAdminReturn = async (req: Request, res: Response): Promise<void> => {
    const returnRequest = await returnService.getAdminReturnDetail(readParam(req, 'id'));
    sendSuccessResponse(res, { returnRequest }, 'Return request retrieved successfully');
  };

  public approveAdminReturn = async (req: Request, res: Response): Promise<void> => {
    const actor = buildAuthorizedSubject(req);
    if (!actor) throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    const { notes } = validateAdminApproveReturnPayload(
      (req.body ?? {}) as Record<string, unknown>,
    );
    const returnRequest = await returnService.approveReturn(
      readParam(req, 'id'),
      notes,
      actor,
      req,
    );
    sendSuccessResponse(res, { returnRequest }, 'Return request approved');
  };

  public rejectAdminReturn = async (req: Request, res: Response): Promise<void> => {
    const actor = buildAuthorizedSubject(req);
    if (!actor) throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    const payload = validateAdminRejectReturnPayload((req.body ?? {}) as Record<string, unknown>);
    const returnRequest = await returnService.rejectReturn(
      readParam(req, 'id'),
      payload,
      actor,
      req,
    );
    sendSuccessResponse(res, { returnRequest }, 'Return request rejected');
  };

  public updateAdminReturnStatus = async (req: Request, res: Response): Promise<void> => {
    const actor = buildAuthorizedSubject(req);
    if (!actor) throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    const payload = validateAdminUpdateReturnStatusPayload(
      (req.body ?? {}) as Record<string, unknown>,
    );
    const returnRequest = await returnService.updateReturnStatus(
      readParam(req, 'id'),
      payload,
      actor,
      req,
    );
    sendSuccessResponse(res, { returnRequest }, 'Return status updated successfully');
  };

  public recordInspection = async (req: Request, res: Response): Promise<void> => {
    const actor = buildAuthorizedSubject(req);
    if (!actor) throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    const payload = validateReturnInspectionPayload((req.body ?? {}) as Record<string, unknown>);
    const returnRequest = await returnService.recordInspection(
      readParam(req, 'id'),
      { ...payload, files: getUploadedFiles(req) },
      actor,
      req,
    );
    sendSuccessResponse(res, { returnRequest }, 'Return inspection recorded successfully');
  };

  public addAdminNote = async (req: Request, res: Response): Promise<void> => {
    const actor = buildAuthorizedSubject(req);
    if (!actor) throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    const body = (req.body ?? {}) as Record<string, unknown>;
    const note = typeof body['note'] === 'string' ? body['note'].trim() : '';
    if (note.length < 2 || note.length > 2000) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        'Internal note must be between 2 and 2000 characters',
      );
    }
    const returnRequest = await returnService.addInternalNote(
      readParam(req, 'id'),
      note,
      actor,
      req,
    );
    sendSuccessResponse(
      res,
      { returnRequest },
      'Internal note added successfully',
      HTTP_STATUS.CREATED,
    );
  };

  public downloadAdminAttachment = async (req: Request, res: Response): Promise<void> => {
    const actor = buildAuthorizedSubject(req);
    if (!actor) throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');

    const file = await returnService.getAttachmentDownload({
      returnIdentifier: readParam(req, 'id'),
      attachmentId: readParam(req, 'attachmentId'),
      actor,
      isAdminContext: true,
      exp: typeof req.query['exp'] === 'string' ? req.query['exp'] : undefined,
      sig: typeof req.query['sig'] === 'string' ? req.query['sig'] : undefined,
    });

    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Disposition', `inline; filename="${file.fileName.replace(/"/g, '')}"`);
    res.status(HTTP_STATUS.OK).send(file.buffer);
  };
}

export const returnController = new ReturnController();
