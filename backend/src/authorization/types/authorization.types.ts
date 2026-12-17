import type { Permission } from '../constants/permissions';
import type { UserRole } from '../constants/roles';

export interface AuthorizedSubject {
  readonly id: string;
  readonly roles: readonly UserRole[];
  readonly permissions: readonly Permission[];
  readonly emailVerified: boolean;
  readonly accountStatus: 'active' | 'suspended' | 'disabled';
}

export interface PolicyDecision {
  readonly allowed: boolean;
  readonly reason: string;
}
