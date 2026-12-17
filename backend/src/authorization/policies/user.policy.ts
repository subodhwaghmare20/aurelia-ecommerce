import type { UserRole } from '../constants/roles';
import type { AuthorizedSubject, PolicyDecision } from '../types/authorization.types';

export class UserPolicy {
  public canReadProfile(
    actor: AuthorizedSubject,
    targetUserId: string,
    targetRoles: readonly UserRole[] = ['customer'],
  ): PolicyDecision {
    if (actor.id === targetUserId && actor.permissions.includes('profile:read:own')) {
      return { allowed: true, reason: 'Owner read allowed' };
    }

    if (actor.permissions.includes('customers:read') || actor.permissions.includes('roles:read')) {
      return { allowed: true, reason: 'Administrative customer read permission granted' };
    }

    if (actor.permissions.includes('customers:read:limited')) {
      const targetIsStandardCustomer = targetRoles.length === 1 && targetRoles[0] === 'customer';
      if (targetIsStandardCustomer) {
        return { allowed: true, reason: 'Support limited customer read allowed' };
      }
      return { allowed: false, reason: 'Support cannot inspect privileged accounts' };
    }

    return { allowed: false, reason: 'Access to requested user profile is denied' };
  }

  public canUpdateProfile(actor: AuthorizedSubject, targetUserId: string): PolicyDecision {
    if (actor.id === targetUserId && actor.permissions.includes('profile:update:own')) {
      return { allowed: true, reason: 'Owner profile update allowed' };
    }

    return { allowed: false, reason: 'Only the account owner may update personal profile details' };
  }

  public canAssignRoles(actor: AuthorizedSubject): PolicyDecision {
    if (!actor.roles.includes('super_admin') || !actor.permissions.includes('roles:assign')) {
      return {
        allowed: false,
        reason: 'Role assignment is restricted to authorized super_admin accounts',
      };
    }

    return { allowed: true, reason: 'Super admin role assignment allowed' };
  }
}

export const userPolicy = new UserPolicy();
