export const USER_ROLES = [
  'customer',
  'support',
  'inventory_manager',
  'order_manager',
  'admin',
  'super_admin',
] as const;

export type UserRole = (typeof USER_ROLES)[number];

export const ADMIN_PANEL_ROLES: readonly UserRole[] = [
  'support',
  'inventory_manager',
  'order_manager',
  'admin',
  'super_admin',
] as const;

export const PRIVILEGED_ROLES: readonly UserRole[] = [
  'support',
  'inventory_manager',
  'order_manager',
  'admin',
  'super_admin',
] as const;

export const ROLE_HIERARCHY_RANK: Readonly<Record<UserRole, number>> = {
  customer: 1,
  support: 2,
  inventory_manager: 2,
  order_manager: 2,
  admin: 3,
  super_admin: 4,
};

export interface RoleMetadata {
  readonly role: UserRole;
  readonly label: string;
  readonly description: string;
  readonly isPrivileged: boolean;
}

export const ROLE_METADATA_MAP: Readonly<Record<UserRole, RoleMetadata>> = {
  customer: {
    role: 'customer',
    label: 'Customer',
    description: 'Normal shopping and personal account activities',
    isPrivileged: false,
  },
  support: {
    role: 'support',
    label: 'Support Specialist',
    description: 'Customer support and permitted customer-service operations',
    isPrivileged: true,
  },
  inventory_manager: {
    role: 'inventory_manager',
    label: 'Inventory Manager',
    description: 'Inventory and stock-related operations',
    isPrivileged: true,
  },
  order_manager: {
    role: 'order_manager',
    label: 'Order Manager',
    description: 'Order processing and shipment-related operations',
    isPrivileged: true,
  },
  admin: {
    role: 'admin',
    label: 'Administrator',
    description: 'General store administration across catalog, orders, and reports',
    isPrivileged: true,
  },
  super_admin: {
    role: 'super_admin',
    label: 'Super Administrator',
    description: 'Full system administration including role and permission governance',
    isPrivileged: true,
  },
};

export function isValidUserRole(value: unknown): value is UserRole {
  return typeof value === 'string' && (USER_ROLES as readonly string[]).includes(value);
}
