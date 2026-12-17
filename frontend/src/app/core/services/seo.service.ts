import { DOCUMENT } from '@angular/common';
import { DestroyRef, inject, Injectable, REQUEST, RESPONSE_INIT } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Meta, Title } from '@angular/platform-browser';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { API_CONFIG } from '../config/api.config';

export interface SeoMetadata {
  readonly title: string;
  readonly description: string;
  readonly canonicalPath?: string;
  readonly robots?: string;
  readonly ogType?: string;
  readonly ogImage?: string;
  readonly ogImageAlt?: string;
  readonly prevPath?: string | null;
  readonly nextPath?: string | null;
  readonly locale?: string;
}

const KNOWN_LD_IDS = [
  'organization-ld',
  'website-ld',
  'breadcrumb-ld',
  'collection-ld',
  'product-ld',
] as const;

const NOINDEX_NOFOLLOW_PREFIXES = [
  '/admin',
  '/account',
  '/cart',
  '/checkout',
  '/order-confirmation',
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/verify-email',
  '/unsubscribe',
  '/unauthorized',
  '/not-found',
] as const;

export function isPrivateNoIndexRoute(rawUrl: string): boolean {
  const pathOnly = (rawUrl.split('?')[0] ?? '/').split('#')[0] ?? '/';
  return NOINDEX_NOFOLLOW_PREFIXES.some(
    (prefix) => pathOnly === prefix || pathOnly.startsWith(`${prefix}/`),
  );
}

@Injectable({ providedIn: 'root' })
export class SeoService {
  private readonly titleService = inject(Title);
  private readonly metaService = inject(Meta);
  private readonly document = inject(DOCUMENT);
  private readonly apiConfig = inject(API_CONFIG);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly incomingRequest = inject(REQUEST, { optional: true });
  private readonly responseInit = inject(RESPONSE_INIT, { optional: true });

  private routeListenerStarted = false;

  public startRouteTracking(): void {
    if (this.routeListenerStarted) {
      return;
    }
    this.routeListenerStarted = true;

    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((event) => {
        const cleanPath = (event.urlAfterRedirects.split('?')[0] ?? '/').split('#')[0] ?? '/';
        this.clearStructuredData();
        this.setRelationLink('prev', null);
        this.setRelationLink('next', null);

        if (isPrivateNoIndexRoute(cleanPath)) {
          this.metaService.updateTag({ name: 'robots', content: 'noindex, nofollow' });
          this.setCanonicalLink(cleanPath);
        } else if (cleanPath === '/search' || cleanPath === '/compare') {
          this.metaService.updateTag({ name: 'robots', content: 'noindex, follow' });
          this.setCanonicalLink(cleanPath);
        }
      });
  }

  public getSiteOrigin(): string {
    if (this.incomingRequest) {
      const fwdHost = this.incomingRequest.headers.get('x-forwarded-host');
      const host = fwdHost || this.incomingRequest.headers.get('host');
      if (host) {
        const fwdProto = this.incomingRequest.headers.get('x-forwarded-proto');
        const proto = (fwdProto?.split(',')[0]?.trim() || 'http').toLowerCase();
        const isLocal = host.startsWith('localhost') || host.startsWith('127.0.0.1');
        const scheme =
          this.apiConfig.isProduction && !isLocal ? 'https' : proto === 'https' ? 'https' : 'http';
        return `${scheme}://${host}`.replace(/\/+$/, '');
      }
      try {
        return new URL(this.incomingRequest.url).origin.replace(/\/+$/, '');
      } catch {
        // Fallback below
      }
    }

    const docOrigin = this.document.location?.origin;
    if (docOrigin && docOrigin !== 'null') {
      return docOrigin.replace(/\/+$/, '');
    }

    return 'http://localhost:4000';
  }

  public resolveAbsoluteUrl(pathOrUrl: string): string {
    const trimmed = pathOrUrl.trim();
    if (!trimmed) {
      return `${this.getSiteOrigin()}/`;
    }
    if (/^https?:\/\//i.test(trimmed)) {
      return trimmed;
    }

    const [pathAndSearch] = trimmed.split('#');
    const [rawPath, search] = (pathAndSearch ?? '/').split('?');
    let normalizedPath = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
    if (normalizedPath.length > 1) {
      normalizedPath = normalizedPath.replace(/\/+$/, '');
    }
    const querySuffix = search ? `?${search}` : '';
    return `${this.getSiteOrigin()}${normalizedPath}${querySuffix}`;
  }

  public updateMetadata(metadata: SeoMetadata): void {
    const appSuffix = ` | ${this.apiConfig.appName}`;
    const trimmedTitle = metadata.title.trim();
    const fullTitle =
      trimmedTitle === this.apiConfig.appName || trimmedTitle.endsWith(appSuffix)
        ? trimmedTitle
        : `${trimmedTitle}${appSuffix}`;

    this.titleService.setTitle(fullTitle);

    const robots = metadata.robots ?? 'index, follow';
    const canonicalUrl =
      metadata.canonicalPath !== undefined
        ? this.resolveAbsoluteUrl(metadata.canonicalPath)
        : undefined;
    const ogImageUrl = metadata.ogImage ? this.resolveAbsoluteUrl(metadata.ogImage) : undefined;

    this.metaService.updateTag({ name: 'description', content: metadata.description });
    this.metaService.updateTag({ name: 'robots', content: robots });

    this.metaService.updateTag({ property: 'og:site_name', content: this.apiConfig.appName });
    this.metaService.updateTag({ property: 'og:locale', content: metadata.locale ?? 'en_IN' });
    this.metaService.updateTag({ property: 'og:title', content: fullTitle });
    this.metaService.updateTag({ property: 'og:description', content: metadata.description });
    this.metaService.updateTag({ property: 'og:type', content: metadata.ogType ?? 'website' });

    if (canonicalUrl) {
      this.metaService.updateTag({ property: 'og:url', content: canonicalUrl });
      this.setCanonicalLink(canonicalUrl);
    } else {
      this.metaService.removeTag('property="og:url"');
    }

    if (ogImageUrl) {
      this.metaService.updateTag({ property: 'og:image', content: ogImageUrl });
      this.metaService.updateTag({
        name: 'twitter:card',
        content: 'summary_large_image',
      });
      this.metaService.updateTag({ name: 'twitter:image', content: ogImageUrl });
      if (metadata.ogImageAlt) {
        this.metaService.updateTag({ property: 'og:image:alt', content: metadata.ogImageAlt });
      } else {
        this.metaService.removeTag('property="og:image:alt"');
      }
    } else {
      this.metaService.removeTag('property="og:image"');
      this.metaService.removeTag('property="og:image:alt"');
      this.metaService.removeTag('name="twitter:image"');
      this.metaService.updateTag({ name: 'twitter:card', content: 'summary' });
    }

    this.metaService.updateTag({ name: 'twitter:title', content: fullTitle });
    this.metaService.updateTag({ name: 'twitter:description', content: metadata.description });

    this.setRelationLink(
      'prev',
      metadata.prevPath ? this.resolveAbsoluteUrl(metadata.prevPath) : null,
    );
    this.setRelationLink(
      'next',
      metadata.nextPath ? this.resolveAbsoluteUrl(metadata.nextPath) : null,
    );
  }

  public setStructuredData(id: string, payload: Record<string, unknown> | null): void {
    const head = this.document.head;
    if (!head) {
      return;
    }

    const existing = head.querySelector(`script[data-ld-id="${id}"]`);
    if (!payload) {
      existing?.remove();
      return;
    }

    const script = existing ?? this.document.createElement('script');
    script.setAttribute('type', 'application/ld+json');
    script.setAttribute('data-ld-id', id);
    // Neutralize </script> sequences inside serialized JSON-LD text nodes
    script.textContent = JSON.stringify(payload).replace(/</g, '\\u003c');

    if (!existing) {
      head.appendChild(script);
    }
  }

  public clearStructuredData(ids: readonly string[] = KNOWN_LD_IDS): void {
    const head = this.document.head;
    if (!head) {
      return;
    }
    for (const id of ids) {
      head.querySelector(`script[data-ld-id="${id}"]`)?.remove();
    }
  }

  public setSsrStatus(statusCode: number): void {
    if (this.responseInit) {
      this.responseInit.status = statusCode;
    }
  }

  private setCanonicalLink(pathOrUrl: string): void {
    this.setRelationLink('canonical', this.resolveAbsoluteUrl(pathOrUrl));
  }

  private setRelationLink(rel: 'canonical' | 'prev' | 'next', href: string | null): void {
    const head = this.document.head;
    if (!head) {
      return;
    }

    const existing = head.querySelector(`link[rel="${rel}"]`);
    if (!href) {
      existing?.remove();
      return;
    }

    const link = existing ?? this.document.createElement('link');
    link.setAttribute('rel', rel);
    link.setAttribute('href', href);
    if (!existing) {
      head.appendChild(link);
    }
  }
}
