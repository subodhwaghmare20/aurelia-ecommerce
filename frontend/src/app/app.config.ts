import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import {
  provideClientHydration,
  withEventReplay,
  withHttpTransferCacheOptions,
} from '@angular/platform-browser';
import { provideRouter, withInMemoryScrolling } from '@angular/router';
import { catchError, firstValueFrom, of } from 'rxjs';
import { routes } from './app.routes';
import { authInterceptor } from './core/interceptors/auth.interceptor';
import { AuthService } from './core/services/auth.service';
import { PlatformService } from './core/services/platform.service';
import { CartService } from './features/cart/services/cart.service';

const PUBLIC_TRANSFER_CACHE_PATHS = [
  '/api/v1/products',
  '/api/v1/categories',
  '/api/v1/brands',
  '/api/v1/promotions',
  '/api/v1/search',
];

function isPublicCatalogTransferRequest(url: string): boolean {
  if (PUBLIC_TRANSFER_CACHE_PATHS.some((prefix) => url.includes(prefix))) {
    return true;
  }
  return url.includes('/api/v1/products/') && url.includes('/reviews');
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      routes,
      withInMemoryScrolling({
        scrollPositionRestoration: 'enabled',
        anchorScrolling: 'enabled',
      }),
    ),
    provideClientHydration(
      withEventReplay(),
      withHttpTransferCacheOptions({
        includeRequestsWithAuthHeaders: false,
        filter: (req) => isPublicCatalogTransferRequest(req.url),
      }),
    ),
    provideHttpClient(withFetch(), withInterceptors([authInterceptor])),
    provideAppInitializer(() => {
      const authService = inject(AuthService);
      const platformService = inject(PlatformService);
      const cartService = inject(CartService);

      return firstValueFrom(authService.initializeSession()).then(() => {
        if (platformService.isBrowser) {
          return firstValueFrom(cartService.loadCart().pipe(catchError(() => of(null))));
        }
        return null;
      });
    }),
  ],
};
