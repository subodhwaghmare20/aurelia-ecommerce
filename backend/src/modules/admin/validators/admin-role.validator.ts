import { isValidUserRole, type UserRole } from '../../../authorization/constants/roles';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import type { ApiErrorDetail } from '../../../types/api-response.types';
import { ApiError } from '../../../utils/api-error.util';

export interface AssignRolesInput {
  readonly roles: readonly UserRole[];
}

export function parseAssignRolesBody(body: unknown): AssignRolesInput {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Request body must be a JSON object');
  }

  const obj = body as Record<string, unknown>;
  const rawRoles = obj['roles'];
  if (!Array.isArray(rawRoles) || rawRoles.length === 0) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'A non-empty roles array is required', [
      { field: 'roles', message: 'Provide at least one valid user role' },
    ]);
  }

  const errors: ApiErrorDetail[] = [];
  const validRoles: UserRole[] = [];

  for (const item of rawRoles) {
    if (!isValidUserRole(item)) {
      errors.push({ field: 'roles', message: `Unsupported role value: ${String(item)}` });
    } else if (!validRoles.includes(item)) {
      validRoles.push(item);
    }
  }

  if (errors.length > 0 || validRoles.length === 0) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid role assignment payload', errors);
  }

  return { roles: validRoles };
}
