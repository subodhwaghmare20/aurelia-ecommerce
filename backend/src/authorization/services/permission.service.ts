import { PERMISSIONS, ROLE_PERMISSION_MAP, type Permission } from '../constants/permissions';
import {
  PRIVILEGED_ROLES,
  ROLE_HIERARCHY_RANK,
  ROLE_METADATA_MAP,
  type RoleMetadata,
  type UserRole,
} from '../constants/roles';

export class PermissionService {
  public getAllPermissions(): readonly Permission[] {
    return PERMISSIONS;
  }

  public getAllRolesWithPermissions(): ReadonlyArray<
    RoleMetadata & { readonly permissions: readonly Permission[] }
  > {
    return Object.values(ROLE_METADATA_MAP).map((meta) => ({
      ...meta,
      permissions: this.getPermissionsForRoles([meta.role]),
    }));
  }

  public getPermissionsForRoles(roles: readonly UserRole[]): readonly Permission[] {
    const granted = new Set<Permission>();
    for (const role of roles) {
      const rolePerms = ROLE_PERMISSION_MAP[role];
      if (rolePerms) {
        for (const perm of rolePerms) {
          granted.add(perm);
        }
      }
    }
    return Array.from(granted);
  }

  public resolvePrimaryRole(roles: readonly UserRole[]): UserRole {
    if (roles.length === 0) {
      return 'customer';
    }
    let highest: UserRole = roles[0] ?? 'customer';
    for (const role of roles) {
      if (ROLE_HIERARCHY_RANK[role] > ROLE_HIERARCHY_RANK[highest]) {
        highest = role;
      }
    }
    return highest;
  }

  public hasPermission(userPermissions: readonly Permission[], required: Permission): boolean {
    return userPermissions.includes(required);
  }

  public hasAllPermissions(
    userPermissions: readonly Permission[],
    required: readonly Permission[],
  ): boolean {
    return required.every((perm) => userPermissions.includes(perm));
  }

  public hasAnyPermission(
    userPermissions: readonly Permission[],
    required: readonly Permission[],
  ): boolean {
    return required.some((perm) => userPermissions.includes(perm));
  }

  public canActorAssignRoles(
    actorRoles: readonly UserRole[],
    actorPermissions: readonly Permission[],
    targetRoles: readonly UserRole[],
  ): { readonly allowed: boolean; readonly reason: string } {
    if (!actorPermissions.includes('roles:assign')) {
      return { allowed: false, reason: 'Missing roles:assign permission' };
    }

    // Privileged administrative roles can only be assigned/revoked by super_admin
    const touchesPrivileged = targetRoles.some((r) => PRIVILEGED_ROLES.includes(r));
    if (touchesPrivileged && !actorRoles.includes('super_admin')) {
      return {
        allowed: false,
        reason: 'Only super_admin can assign or manage privileged roles',
      };
    }

    // Prevent granting any permission beyond actor's own authority
    const requestedPermissions = this.getPermissionsForRoles(targetRoles);
    const exceedsAuthority = requestedPermissions.some((perm) => !actorPermissions.includes(perm));
    if (exceedsAuthority) {
      return {
        allowed: false,
        reason: 'Cannot grant roles holding permissions beyond actor authority',
      };
    }

    return { allowed: true, reason: 'Authorized' };
  }
}

export const permissionService = new PermissionService();
