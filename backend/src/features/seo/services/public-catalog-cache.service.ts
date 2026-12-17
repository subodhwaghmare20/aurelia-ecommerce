import { envConfig } from '../../../config/env.config';

interface CacheEntry<T> {
  readonly value: T;
  readonly expiresAt: number;
}

export interface PublicCacheStatsDto {
  readonly enabled: boolean;
  readonly ttlMs: number;
  readonly maxEntries: number;
  readonly entryCount: number;
  readonly hits: number;
  readonly misses: number;
  readonly invalidations: number;
  readonly evictions: number;
  readonly hitRatePercent: number;
}

export function buildPublicCacheKey(
  namespace: string,
  params: Readonly<Record<string, unknown>> = {},
): string {
  const formatScalar = (val: unknown): string => {
    if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
      return String(val);
    }
    return JSON.stringify(val);
  };

  const parts = Object.keys(params)
    .sort()
    .map((key) => {
      const value = params[key];
      if (value === undefined || value === null || value === '') {
        return null;
      }
      if (typeof value === 'object') {
        const nested = Object.keys(value as Record<string, unknown>)
          .sort()
          .map((nk) => `${nk}:${formatScalar((value as Record<string, unknown>)[nk] ?? '')}`)
          .join(',');
        return `${key}={${nested}}`;
      }
      return `${key}=${formatScalar(value)}`;
    })
    .filter((item): item is string => item !== null);

  return parts.length > 0 ? `${namespace}:${parts.join('&')}` : namespace;
}

/**
 * Process-local bounded TTL cache exclusively for unauthenticated, non-PII public catalog and SEO data.
 * Never store user, session, cart, checkout, order, payment, or admin payloads here.
 */
export class PublicCatalogCacheService {
  private readonly store = new Map<string, CacheEntry<unknown>>();
  private readonly inFlight = new Map<string, Promise<unknown>>();
  private readonly maxEntries = 500;

  private hits = 0;
  private misses = 0;
  private invalidations = 0;
  private evictions = 0;

  public async getOrCompute<T>(
    key: string,
    loader: () => Promise<T>,
    ttlMs: number = envConfig.publicCacheTtlMs,
  ): Promise<T> {
    if (ttlMs <= 0) {
      return loader();
    }

    const now = Date.now();
    const cached = this.store.get(key);
    if (cached && cached.expiresAt > now) {
      this.hits += 1;
      // Refresh insertion order for lightweight LRU eviction behavior
      this.store.delete(key);
      this.store.set(key, cached);
      return cached.value as T;
    }

    if (cached) {
      this.store.delete(key);
    }

    this.misses += 1;

    const pending = this.inFlight.get(key);
    if (pending) {
      return pending as Promise<T>;
    }

    const loadPromise = loader()
      .then((value) => {
        this.set(key, value, ttlMs);
        return value;
      })
      .finally(() => {
        this.inFlight.delete(key);
      });

    this.inFlight.set(key, loadPromise);
    return loadPromise;
  }

  public set<T>(key: string, value: T, ttlMs: number = envConfig.publicCacheTtlMs): void {
    if (ttlMs <= 0) {
      return;
    }

    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey) {
        this.store.delete(oldestKey);
        this.evictions += 1;
      }
    }

    this.store.set(key, {
      value,
      expiresAt: Date.now() + ttlMs,
    });
  }

  public invalidatePrefix(prefix: string): number {
    let removed = 0;
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) {
        this.store.delete(key);
        removed += 1;
      }
    }
    for (const key of this.inFlight.keys()) {
      if (key.startsWith(prefix)) {
        this.inFlight.delete(key);
      }
    }
    this.invalidations += removed;
    return removed;
  }

  public invalidateProducts(): void {
    this.invalidatePrefix('products:');
    this.invalidatePrefix('sitemap:products');
    this.invalidatePrefix('sitemap:index');
  }

  public invalidateCategories(): void {
    this.invalidatePrefix('categories:');
    this.invalidatePrefix('products:');
    this.invalidatePrefix('sitemap:categories');
    this.invalidatePrefix('sitemap:index');
  }

  public invalidateBrands(): void {
    this.invalidatePrefix('brands:');
    this.invalidatePrefix('products:');
    this.invalidatePrefix('sitemap:brands');
    this.invalidatePrefix('sitemap:index');
  }

  public invalidatePromotions(): void {
    this.invalidatePrefix('promotions:');
    this.invalidatePrefix('products:');
  }

  public invalidateAll(): number {
    const count = this.store.size;
    this.store.clear();
    this.inFlight.clear();
    this.invalidations += count;
    return count;
  }

  public resetMetrics(): void {
    this.hits = 0;
    this.misses = 0;
    this.invalidations = 0;
    this.evictions = 0;
  }

  public getStats(): PublicCacheStatsDto {
    const total = this.hits + this.misses;
    return {
      enabled: envConfig.publicCacheTtlMs > 0,
      ttlMs: envConfig.publicCacheTtlMs,
      maxEntries: this.maxEntries,
      entryCount: this.store.size,
      hits: this.hits,
      misses: this.misses,
      invalidations: this.invalidations,
      evictions: this.evictions,
      hitRatePercent: total > 0 ? Math.round((this.hits / total) * 1000) / 10 : 0,
    };
  }
}

export const publicCatalogCache = new PublicCatalogCacheService();
