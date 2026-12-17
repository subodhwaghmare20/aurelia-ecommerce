import { inject } from '@angular/core';
import { Router, type CanActivateFn } from '@angular/router';
import { map } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import type { UserRole } from '../models/authorization.models';
import { AuthorizationService } from '../services/authorization.service';

export const roleGuard: CanActivateFn = (route, state) => {
  const authService = inject(AuthService);
  const authorizationService = inject(AuthorizationService);
  const router = inject(Router);

  const allowedRoles = route.data['roles'] as readonly UserRole[] | undefined;

  return authService.initializeSession().pipe(
    map((user) => {
      if (!user) {
        return router.createUrlTree(['/login'], {
          queryParams: { returnUrl: state.url },
        });
      }

      // Deny by default when no allowed roles are defined on protected route
      if (!Array.isArray(allowedRoles) || allowedRoles.length === 0) {
        return router.createUrlTree(['/unauthorized']);
      }

      if (authorizationService.hasAnyRole(allowedRoles)) {
        return true;
      }

      return router.createUrlTree(['/unauthorized']);
    }),
  );
};
