import type { Permission } from '../constants/permissions';
import type { UserRole } from '../constants/roles';
import { permissionService } from './permission.service';
import type { AuthorizedSubject, PolicyDecision } from '../types/authorization.types';

export class AuthorizationService {
  public hasRole(subject: AuthorizedSubject, role: UserRole): boolean {
    return subject.roles.includes(role);
  }

  public hasAnyRole(subject: AuthorizedSubject, allowedRoles: readonly UserRole[]): boolean {
    if (allowedRoles.length === 0) {
      return false;
    }
    return subject.roles.some((role) => allowedRoles.includes(role));
  }

  public hasPermission(subject: AuthorizedSubject, permission: Permission): boolean {
    return permissionService.hasPermission(subject.permissions, permission);
  }

  public hasAllPermissions(
    subject: AuthorizedSubject,
    permissions: readonly Permission[],
  ): boolean {
    if (permissions.length === 0) {
      return false;
    }
    return permissionService.hasAllPermissions(subject.permissions, permissions);
  }

  public hasAnyPermission(subject: AuthorizedSubject, permissions: readonly Permission[]): boolean {
    if (permissions.length === 0) {
      return false;
    }
    return permissionService.hasAnyPermission(subject.permissions, permissions);
  }

  public requireOwnership(subject: AuthorizedSubject, ownerUserId: string): PolicyDecision {
    if (!ownerUserId || subject.id !== ownerUserId) {
      return { allowed: false, reason: 'Resource belongs to a different user' };
    }
    return { allowed: true, reason: 'Ownership verified' };
  }
}

export const authorizationService = new AuthorizationService();
