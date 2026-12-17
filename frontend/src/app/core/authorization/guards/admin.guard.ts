import { inject } from '@angular/core';
import { Router, type CanActivateFn } from '@angular/router';
import { map } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { AuthorizationService } from '../services/authorization.service';

export const adminGuard: CanActivateFn = (_route, state) => {
  const authService = inject(AuthService);
  const authorizationService = inject(AuthorizationService);
  const router = inject(Router);

  return authService.initializeSession().pipe(
    map((user) => {
      if (!user) {
        return router.createUrlTree(['/login'], {
          queryParams: { returnUrl: state.url },
        });
      }

      if (!user.emailVerified) {
        return router.createUrlTree(['/verify-email'], {
          queryParams: { reason: 'verification-required', returnUrl: state.url },
        });
      }

      return authorizationService.isAdminStaff() ? true : router.createUrlTree(['/unauthorized']);
    }),
  );
};
