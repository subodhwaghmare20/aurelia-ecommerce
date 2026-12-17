import { inject } from '@angular/core';
import { Router, type CanActivateFn } from '@angular/router';
import { map } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import type { Permission } from '../models/authorization.models';
import { AuthorizationService } from '../services/authorization.service';

export const permissionGuard: CanActivateFn = (route, state) => {
  const authService = inject(AuthService);
  const authorizationService = inject(AuthorizationService);
  const router = inject(Router);

  const requiredPermissions = route.data['permissions'] as readonly Permission[] | undefined;
  const mode = (route.data['permissionMode'] as 'all' | 'any' | undefined) ?? 'all';

  return authService.initializeSession().pipe(
    map((user) => {
      if (!user) {
        return router.createUrlTree(['/login'], {
          queryParams: { returnUrl: state.url },
        });
      }

      if (!Array.isArray(requiredPermissions) || requiredPermissions.length === 0) {
        return router.createUrlTree(['/unauthorized']);
      }

      const granted =
        mode === 'any'
          ? authorizationService.hasAnyPermission(requiredPermissions)
          : authorizationService.hasAllPermissions(requiredPermissions);

      return granted ? true : router.createUrlTree(['/unauthorized']);
    }),
  );
};
