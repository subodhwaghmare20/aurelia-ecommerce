import type { Request } from 'express';
import mongoose from 'mongoose';
import type { Permission } from '../../../authorization/constants/permissions';
import type { RoleMetadata, UserRole } from '../../../authorization/constants/roles';
import { userPolicy } from '../../../authorization/policies/user.policy';
import { permissionService } from '../../../authorization/services/permission.service';
import type { AuthorizedSubject } from '../../../authorization/types/authorization.types';
import { recordSecurityAuditEvent } from '../../../authorization/utils/authorization.utils';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { securityDetectionService } from '../../../features/security/services/security-detection.service';
import { ApiError } from '../../../utils/api-error.util';
import { sessionRepository } from '../../auth/repositories/session.repository';
import { AuthAuditLogModel } from '../../users/models/auth-audit-log.model';
import { extractUserRoles, mapUserToPublicDto } from '../../users/models/user.model';
import { UserRepository } from '../../users/repositories/user.repository';
import type { PublicUserDto } from '../../users/types/user.types';

export class AdminService {
  constructor(private readonly userRepository: UserRepository = new UserRepository()) {}

  public listRoles(): ReadonlyArray<
    RoleMetadata & { readonly permissions: readonly Permission[] }
  > {
    return permissionService.getAllRolesWithPermissions();
  }

  public listPermissions(): readonly Permission[] {
    return permissionService.getAllPermissions();
  }

  public async getUserRoles(targetUserId: string): Promise<{
    readonly userId: string;
    readonly roles: readonly UserRole[];
    readonly accountStatus: string;
  }> {
    if (!mongoose.isValidObjectId(targetUserId)) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid user ID format');
    }

    const user = await this.userRepository.findById(targetUserId);
    if (!user) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Target user not found');
    }

    return {
      userId: user._id.toString(),
      roles: extractUserRoles(user),
      accountStatus: user.accountStatus,
    };
  }

  public async getUserPermissions(targetUserId: string): Promise<{
    readonly userId: string;
    readonly roles: readonly UserRole[];
    readonly permissions: readonly Permission[];
  }> {
    const info = await this.getUserRoles(targetUserId);
    return {
      userId: info.userId,
      roles: info.roles,
      permissions: permissionService.getPermissionsForRoles(info.roles),
    };
  }

  public async assignUserRoles(
    req: Request,
    actor: AuthorizedSubject,
    targetUserId: string,
    targetRoles: readonly UserRole[],
  ): Promise<{ readonly user: PublicUserDto }> {
    if (!mongoose.isValidObjectId(targetUserId)) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid user ID format');
    }

    const policyDecision = userPolicy.canAssignRoles(actor);
    if (!policyDecision.allowed) {
      await recordSecurityAuditEvent(req, {
        eventType: 'permission_denied',
        actorUserId: actor.id,
        action: 'assignUserRoles',
        targetResource: `user:${targetUserId}`,
        outcome: 'blocked',
        reason: policyDecision.reason,
      });
      throw new ApiError(HTTP_STATUS.FORBIDDEN, policyDecision.reason);
    }

    const authorityCheck = permissionService.canActorAssignRoles(
      actor.roles,
      actor.permissions,
      targetRoles,
    );
    if (!authorityCheck.allowed) {
      await recordSecurityAuditEvent(req, {
        eventType: 'permission_denied',
        actorUserId: actor.id,
        action: 'assignUserRoles',
        targetResource: `user:${targetUserId}`,
        outcome: 'blocked',
        reason: authorityCheck.reason,
      });
      throw new ApiError(HTTP_STATUS.FORBIDDEN, authorityCheck.reason);
    }

    const existingUser = await this.userRepository.findById(targetUserId);
    if (!existingUser) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Target user not found');
    }

    const previousRoles = extractUserRoles(existingUser);
    const removingSuperAdmin =
      previousRoles.includes('super_admin') && !targetRoles.includes('super_admin');

    if (removingSuperAdmin) {
      const remainingSuperAdmins =
        await this.userRepository.countActiveSuperAdminsExcluding(targetUserId);
      if (remainingSuperAdmins === 0) {
        await recordSecurityAuditEvent(req, {
          eventType: 'permission_denied',
          actorUserId: actor.id,
          action: 'assignUserRoles:demote_last_super_admin',
          targetResource: `user:${targetUserId}`,
          outcome: 'blocked',
          reason: 'Attempted to remove final active super_admin',
        });
        throw new ApiError(
          HTTP_STATUS.BAD_REQUEST,
          'Cannot remove or demote the final active super_admin account',
        );
      }
    }

    const updated = await this.userRepository.updateRolesAndBumpVersion(targetUserId, targetRoles);
    if (!updated) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Target user not found');
    }

    // Invalidate all active refresh sessions so stale authorization cannot persist
    await sessionRepository.revokeAllCustomerSessions(targetUserId, 'role_changed');

    await recordSecurityAuditEvent(req, {
      eventType: 'role_assigned',
      actorUserId: actor.id,
      action: `roles:[${previousRoles.join(',')}]->[${targetRoles.join(',')}]`,
      targetResource: `user:${targetUserId}`,
      outcome: 'success',
      reason: 'Role assignment updated and sessions invalidated',
    });
    void securityDetectionService.recordPrivilegeChangeSignal({
      actorUserId: actor.id,
      targetUserId,
      previousRoles,
      newRoles: targetRoles,
      ipAddress: req.ip ?? 'Unknown',
    });

    return { user: mapUserToPublicDto(updated) };
  }

  public async getCustomerSummary(
    req: Request,
    actor: AuthorizedSubject,
    targetUserId: string,
  ): Promise<{ readonly user: PublicUserDto }> {
    if (!mongoose.isValidObjectId(targetUserId)) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid user ID format');
    }

    const user = await this.userRepository.findById(targetUserId);
    if (!user) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'User not found');
    }

    const targetRoles = extractUserRoles(user);
    const decision = userPolicy.canReadProfile(actor, targetUserId, targetRoles);
    if (!decision.allowed) {
      await recordSecurityAuditEvent(req, {
        eventType: 'permission_denied',
        actorUserId: actor.id,
        action: 'getCustomerSummary',
        targetResource: `user:${targetUserId}`,
        outcome: 'blocked',
        reason: decision.reason,
      });
      throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Access denied for requested user profile');
    }

    return { user: mapUserToPublicDto(user) };
  }

  public async listUsers(actor: AuthorizedSubject, page = 1, limit = 20) {
    const customerOnly =
      !actor.permissions.includes('customers:read') && !actor.permissions.includes('roles:read');
    const result = await this.userRepository.listUsersSafe({
      customerOnly,
      page: Math.max(1, page),
      limit: Math.min(50, Math.max(1, limit)),
    });
    return {
      users: result.users.map((u) => mapUserToPublicDto(u)),
      total: result.total,
    };
  }

  public async listAuditLogs(limit = 50) {
    const logs = await AuthAuditLogModel.find({})
      .sort({ createdAt: -1 })
      .limit(Math.min(100, Math.max(1, limit)))
      .lean()
      .exec();
    return logs.map((entry) => ({
      id: entry._id.toString(),
      eventType: entry.eventType,
      actorUserId: entry.actorUserId ? entry.actorUserId.toString() : null,
      action: entry.action,
      targetResource: entry.targetResource,
      correlationId: entry.correlationId,
      outcome: entry.outcome,
      reason: entry.reason,
      createdAt: entry.createdAt.toISOString(),
    }));
  }
}

export const adminService = new AdminService();
