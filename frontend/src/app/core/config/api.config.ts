import { inject, InjectionToken, makeStateKey, PLATFORM_ID, TransferState } from '@angular/core';
import { isPlatformServer } from '@angular/common';
import { environment } from '../../../environments/environment';

const API_BASE_URL_STATE_KEY = makeStateKey<string>('aurelia_public_api_base_url');

function normalizeApiUrl(rawUrl: string): string {
  return rawUrl.trim().replace(/\/+$/, '');
}

function resolveServerRuntimeApiBaseUrl(): {
  readonly ssrApiBaseUrl: string;
  readonly publicApiBaseUrl: string;
} {
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  const env = proc?.env ?? {};

  const ssrOverride = env['SSR_API_BASE_URL']?.trim();
  const originOverride = env['API_ORIGIN']?.trim();
  const publicOverride = env['PUBLIC_API_BASE_URL']?.trim();

  const ssrApiBaseUrl = ssrOverride
    ? normalizeApiUrl(ssrOverride)
    : originOverride
      ? `${normalizeApiUrl(originOverride)}/api/v1`
      : normalizeApiUrl(environment.apiBaseUrl);

  const publicApiBaseUrl = publicOverride
    ? normalizeApiUrl(publicOverride)
    : normalizeApiUrl(environment.apiBaseUrl);

  return { ssrApiBaseUrl, publicApiBaseUrl };
}

export interface ApiConfig {
  readonly baseUrl: string;
  readonly appName: string;
  readonly isProduction: boolean;
}

export const API_CONFIG = new InjectionToken<ApiConfig>('API_CONFIG', {
  providedIn: 'root',
  factory: () => {
    const platformId = inject(PLATFORM_ID);
    const transferState = inject(TransferState);

    if (isPlatformServer(platformId)) {
      const { ssrApiBaseUrl, publicApiBaseUrl } = resolveServerRuntimeApiBaseUrl();
      transferState.set(API_BASE_URL_STATE_KEY, publicApiBaseUrl);
      return {
        baseUrl: ssrApiBaseUrl,
        appName: environment.appName,
        isProduction: environment.production,
      };
    }

    const hydratedBaseUrl = transferState.get(
      API_BASE_URL_STATE_KEY,
      normalizeApiUrl(environment.apiBaseUrl),
    );

    return {
      baseUrl: hydratedBaseUrl,
      appName: environment.appName,
      isProduction: environment.production,
    };
  },
});
