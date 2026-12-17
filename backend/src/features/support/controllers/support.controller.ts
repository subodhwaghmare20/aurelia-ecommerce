import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { buildAuthorizedSubject } from '../../../authorization/utils/authorization.utils';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import {
  PRIVATE_ATTACHMENT_MAX_BYTES,
  SUPPORT_MAX_ATTACHMENTS,
} from '../../../storage/image-upload.util';
import { ApiError } from '../../../utils/api-error.util';
import { sendSuccessResponse } from '../../../utils/api-response.util';
import { supportService } from '../services/support.service';
import {
  validateAssignTicketPayload,
  validateCreateTicketPayload,
  validateInternalNotePayload,
  validateSupportListQuery,
  validateTicketReplyPayload,
  validateUpdateTicketPriorityPayload,
  validateUpdateTicketStatusPayload,
} from '../validators/support.validator';

function readParam(req: Request, key: string): string {
  const raw = req.params[key];
  return (Array.isArray(raw) ? raw[0] : raw) ?? '';
}

const ticketAttachmentsUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: PRIVATE_ATTACHMENT_MAX_BYTES,
    files: SUPPORT_MAX_ATTACHMENTS,
  },
}).array('attachments', SUPPORT_MAX_ATTACHMENTS);

export function handleSupportAttachmentsUpload(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const contentType = (req.headers['content-type'] ?? '').toLowerCase();
  if (!contentType.includes('multipart/form-data')) {
    next();
    return;
  }
  ticketAttachmentsUpload(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        next(
          new ApiError(
            HTTP_STATUS.BAD_REQUEST,
            `Attachment exceeds the maximum size limit of ${PRIVATE_ATTACHMENT_MAX_BYTES / (1024 * 1024)} MB`,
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

export class SupportController {
  public createMyTicket = async (req: Request, res: Response): Promise<void> => {
    const actor = buildAuthorizedSubject(req);
    if (!actor) throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');

    const payload = validateCreateTicketPayload((req.body ?? {}) as Record<string, unknown>);
    const ticket = await supportService.createCustomerTicket(
      actor,
      { ...payload, files: getUploadedFiles(req) },
      req,
    );
    sendSuccessResponse(
      res,
      { ticket },
      'Support ticket created successfully',
      HTTP_STATUS.CREATED,
    );
  };

  public listMyTickets = async (req: Request, res: Response): Promise<void> => {
    const actor = buildAuthorizedSubject(req);
    if (!actor) throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');

    const query = validateSupportListQuery(req.query);
    const data = await supportService.listCustomerTickets(actor.id, query);
    sendSuccessResponse(res, data, 'Support tickets retrieved successfully');
  };

  public getMyTicket = async (req: Request, res: Response): Promise<void> => {
    const actor = buildAuthorizedSubject(req);
    if (!actor) throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');

    const ticket = await supportService.getCustomerTicketDetail(actor, readParam(req, 'id'));
    sendSuccessResponse(res, { ticket }, 'Support ticket retrieved successfully');
  };

  public replyMyTicket = async (req: Request, res: Response): Promise<void> => {
    const actor = buildAuthorizedSubject(req);
    if (!actor) throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');

    const payload = validateTicketReplyPayload((req.body ?? {}) as Record<string, unknown>);
    const ticket = await supportService.replyAsCustomer(
      actor,
      readParam(req, 'id'),
      { ...payload, files: getUploadedFiles(req) },
      req,
    );
    sendSuccessResponse(res, { ticket }, 'Reply posted successfully');
  };

  public closeMyTicket = async (req: Request, res: Response): Promise<void> => {
    const actor = buildAuthorizedSubject(req);
    if (!actor) throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');

    const ticket = await supportService.closeAsCustomer(actor, readParam(req, 'id'), req);
    sendSuccessResponse(res, { ticket }, 'Support ticket closed successfully');
  };

  public reopenMyTicket = async (req: Request, res: Response): Promise<void> => {
    const actor = buildAuthorizedSubject(req);
    if (!actor) throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');

    const ticket = await supportService.reopenAsCustomer(actor, readParam(req, 'id'), req);
    sendSuccessResponse(res, { ticket }, 'Support ticket reopened successfully');
  };

  public downloadMyAttachment = async (req: Request, res: Response): Promise<void> => {
    const actor = buildAuthorizedSubject(req);
    if (!actor) throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');

    const file = await supportService.getAttachmentDownload({
      ticketIdentifier: readParam(req, 'id'),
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

  public listAdminTickets = async (req: Request, res: Response): Promise<void> => {
    const query = validateSupportListQuery(req.query);
    const data = await supportService.listAdminTickets(query);
    sendSuccessResponse(res, data, 'Support tickets retrieved successfully');
  };

  public listAgents = async (_req: Request, res: Response): Promise<void> => {
    const agents = await supportService.listSupportAgents();
    sendSuccessResponse(res, { agents }, 'Support agents retrieved successfully');
  };

  public getAdminTicket = async (req: Request, res: Response): Promise<void> => {
    const ticket = await supportService.getAdminTicketDetail(readParam(req, 'id'));
    sendSuccessResponse(res, { ticket }, 'Support ticket details retrieved successfully');
  };

  public assignAdminTicket = async (req: Request, res: Response): Promise<void> => {
    const actor = buildAuthorizedSubject(req);
    if (!actor) throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    const { assignedAgentId } = validateAssignTicketPayload(
      (req.body ?? {}) as Record<string, unknown>,
    );
    const ticket = await supportService.assignTicket(
      readParam(req, 'id'),
      assignedAgentId,
      actor,
      req,
    );
    sendSuccessResponse(res, { ticket }, 'Support ticket assignment updated');
  };

  public updateAdminTicketStatus = async (req: Request, res: Response): Promise<void> => {
    const actor = buildAuthorizedSubject(req);
    if (!actor) throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    const payload = validateUpdateTicketStatusPayload((req.body ?? {}) as Record<string, unknown>);
    const ticket = await supportService.updateTicketStatus(
      readParam(req, 'id'),
      payload,
      actor,
      req,
    );
    sendSuccessResponse(res, { ticket }, 'Support ticket status updated');
  };

  public updateAdminTicketPriority = async (req: Request, res: Response): Promise<void> => {
    const actor = buildAuthorizedSubject(req);
    if (!actor) throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    const { priority } = validateUpdateTicketPriorityPayload(
      (req.body ?? {}) as Record<string, unknown>,
    );
    const ticket = await supportService.updateTicketPriority(
      readParam(req, 'id'),
      priority,
      actor,
      req,
    );
    sendSuccessResponse(res, { ticket }, 'Support ticket priority updated');
  };

  public replyAdminTicket = async (req: Request, res: Response): Promise<void> => {
    const actor = buildAuthorizedSubject(req);
    if (!actor) throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    const payload = validateTicketReplyPayload((req.body ?? {}) as Record<string, unknown>);
    const ticket = await supportService.replyAsAgent(
      readParam(req, 'id'),
      { ...payload, files: getUploadedFiles(req) },
      actor,
      req,
    );
    sendSuccessResponse(res, { ticket }, 'Agent reply sent successfully');
  };

  public addAdminInternalNote = async (req: Request, res: Response): Promise<void> => {
    const actor = buildAuthorizedSubject(req);
    if (!actor) throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    const { note } = validateInternalNotePayload((req.body ?? {}) as Record<string, unknown>);
    const ticket = await supportService.addInternalNote(readParam(req, 'id'), note, actor, req);
    sendSuccessResponse(res, { ticket }, 'Internal note added successfully', HTTP_STATUS.CREATED);
  };

  public downloadAdminAttachment = async (req: Request, res: Response): Promise<void> => {
    const actor = buildAuthorizedSubject(req);
    if (!actor) throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');

    const file = await supportService.getAttachmentDownload({
      ticketIdentifier: readParam(req, 'id'),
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

export const supportController = new SupportController();
