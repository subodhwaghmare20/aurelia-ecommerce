import { computed, inject, Injectable } from '@angular/core';
import { AuthService } from '../../services/auth.service';
import { ADMIN_PANEL_ROLES, type Permission, type UserRole } from '../models/authorization.models';
import { PermissionService } from './permission.service';

@Injectable({ providedIn: 'root' })
export class AuthorizationService {
  private readonly authService = inject(AuthService);
  private readonly permissionService = inject(PermissionService);

  public readonly roles = computed<readonly UserRole[]>(() => {
    const current = this.authService.user();
    if (!current) {
      return [];
    }
    if (current.roles && current.roles.length > 0) {
      return current.roles;
    }
    return current.role ? [current.role] : ['customer'];
  });

  public readonly permissions = computed<readonly Permission[]>(() => {
    const current = this.authService.user();
    if (!current) {
      return [];
    }
    if (current.permissions && current.permissions.length > 0) {
      return current.permissions;
    }
    return this.permissionService.getPermissionsForRoles(this.roles());
  });

  public readonly isAdminStaff = computed<boolean>(() =>
    this.roles().some((role) => ADMIN_PANEL_ROLES.includes(role)),
  );

  public hasRole(role: UserRole): boolean {
    return this.roles().includes(role);
  }

  public hasAnyRole(allowedRoles: readonly UserRole[]): boolean {
    if (allowedRoles.length === 0) {
      return false;
    }
    const currentRoles = this.roles();
    return allowedRoles.some((role) => currentRoles.includes(role));
  }

  public hasPermission(permission: Permission): boolean {
    return this.permissionService.hasPermission(this.permissions(), permission);
  }

  public hasAllPermissions(required: readonly Permission[]): boolean {
    return this.permissionService.hasAllPermissions(this.permissions(), required);
  }

  public hasAnyPermission(required: readonly Permission[]): boolean {
    return this.permissionService.hasAnyPermission(this.permissions(), required);
  }
}
