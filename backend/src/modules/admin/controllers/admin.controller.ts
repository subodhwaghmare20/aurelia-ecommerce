import type { Request, Response } from 'express';
import {
  buildAuthorizedSubject,
  recordSecurityAuditEvent,
} from '../../../authorization/utils/authorization.utils';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import { sendSuccessResponse } from '../../../utils/api-response.util';
import { AdminService } from '../services/admin.service';
import { parseAssignRolesBody } from '../validators/admin-role.validator';

export class AdminController {
  constructor(private readonly adminService: AdminService = new AdminService()) {}

  public getDashboardSummary = async (req: Request, res: Response): Promise<void> => {
    const subject = buildAuthorizedSubject(req);
    if (!subject) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    }

    await recordSecurityAuditEvent(req, {
      eventType: 'admin_access_granted',
      actorUserId: subject.id,
      action: 'GET /admin/summary',
      targetResource: 'admin:dashboard',
      outcome: 'success',
    });

    sendSuccessResponse(
      res,
      {
        authorizedRoles: subject.roles,
        permissionsCount: subject.permissions.length,
      },
      'Administrative dashboard authorization verified',
    );
  };

  public listRoles = (_req: Request, res: Response): void => {
    const roles = this.adminService.listRoles();
    sendSuccessResponse(res, { roles }, 'Roles fetched successfully');
  };

  public listPermissions = (_req: Request, res: Response): void => {
    const permissions = this.adminService.listPermissions();
    sendSuccessResponse(res, { permissions }, 'Permissions fetched successfully');
  };

  public getUserRoles = async (req: Request, res: Response): Promise<void> => {
    const rawUserId = req.params['userId'];
    const userId = typeof rawUserId === 'string' ? rawUserId : '';
    const data = await this.adminService.getUserRoles(userId);
    sendSuccessResponse(res, data, 'User roles fetched successfully');
  };

  public getUserPermissions = async (req: Request, res: Response): Promise<void> => {
    const rawUserId = req.params['userId'];
    const userId = typeof rawUserId === 'string' ? rawUserId : '';
    const data = await this.adminService.getUserPermissions(userId);
    sendSuccessResponse(res, data, 'User permissions fetched successfully');
  };

  public assignUserRoles = async (req: Request, res: Response): Promise<void> => {
    const actor = buildAuthorizedSubject(req);
    if (!actor) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    }

    const rawUserId = req.params['userId'];
    const targetUserId = typeof rawUserId === 'string' ? rawUserId : '';
    const { roles } = parseAssignRolesBody(req.body);
    const result = await this.adminService.assignUserRoles(req, actor, targetUserId, roles);
    sendSuccessResponse(res, result, 'User roles updated successfully');
  };

  public listUsers = async (req: Request, res: Response): Promise<void> => {
    const actor = buildAuthorizedSubject(req);
    if (!actor) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    }
    const rawPage = req.query['page'];
    const rawLimit = req.query['limit'];
    const page = typeof rawPage === 'string' ? Number.parseInt(rawPage, 10) || 1 : 1;
    const limit = typeof rawLimit === 'string' ? Number.parseInt(rawLimit, 10) || 20 : 20;
    const result = await this.adminService.listUsers(actor, page, limit);
    sendSuccessResponse(res, result, 'Users fetched successfully');
  };

  public getCustomerById = async (req: Request, res: Response): Promise<void> => {
    const actor = buildAuthorizedSubject(req);
    if (!actor) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    }
    const rawUserId = req.params['userId'];
    const userId = typeof rawUserId === 'string' ? rawUserId : '';
    const result = await this.adminService.getCustomerSummary(req, actor, userId);
    sendSuccessResponse(res, result, 'Customer summary fetched successfully');
  };

  public listAuditLogs = async (req: Request, res: Response): Promise<void> => {
    const rawLimit = req.query['limit'];
    const limit = typeof rawLimit === 'string' ? Number.parseInt(rawLimit, 10) || 50 : 50;
    const logs = await this.adminService.listAuditLogs(limit);
    sendSuccessResponse(res, { logs }, 'Security audit logs fetched successfully');
  };
}
