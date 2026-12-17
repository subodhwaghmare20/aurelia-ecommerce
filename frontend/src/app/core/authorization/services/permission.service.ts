import { Injectable } from '@angular/core';
import {
  ROLE_PERMISSION_MAP,
  type Permission,
  type UserRole,
} from '../models/authorization.models';

@Injectable({ providedIn: 'root' })
export class PermissionService {
  public getPermissionsForRoles(roles: readonly UserRole[]): readonly Permission[] {
    const granted = new Set<Permission>();
    for (const role of roles) {
      const perms = ROLE_PERMISSION_MAP[role];
      if (perms) {
        for (const perm of perms) {
          granted.add(perm);
        }
      }
    }
    return Array.from(granted);
  }

  public hasPermission(granted: readonly Permission[], required: Permission): boolean {
    return granted.includes(required);
  }

  public hasAllPermissions(
    granted: readonly Permission[],
    required: readonly Permission[],
  ): boolean {
    if (required.length === 0) {
      return false;
    }
    return required.every((perm) => granted.includes(perm));
  }

  public hasAnyPermission(
    granted: readonly Permission[],
    required: readonly Permission[],
  ): boolean {
    if (required.length === 0) {
      return false;
    }
    return required.some((perm) => granted.includes(perm));
  }
}
