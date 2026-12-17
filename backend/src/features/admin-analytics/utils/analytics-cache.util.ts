import { ANALYTICS_CACHE_TTL_MS } from '../config/analytics-rules.config';

interface CacheEntry<T> {
  readonly value: T;
  readonly expiresAt: number;
}

class AnalyticsTtlCache {
  private readonly store = new Map<string, CacheEntry<unknown>>();
  private readonly maxEntries = 200;

  get<T>(key: string): T | null {
    if (ANALYTICS_CACHE_TTL_MS <= 0) {
      return null;
    }

    const entry = this.store.get(key);
    if (!entry) {
      return null;
    }

    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return null;
    }

    return entry.value as T;
  }

  set<T>(key: string, value: T, ttlMs = ANALYTICS_CACHE_TTL_MS): void {
    if (ttlMs <= 0) {
      return;
    }

    if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey) {
        this.store.delete(oldestKey);
      }
    }

    this.store.set(key, {
      value,
      expiresAt: Date.now() + ttlMs,
    });
  }

  invalidatePrefix(prefix: string): void {
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) {
        this.store.delete(key);
      }
    }
  }

  clear(): void {
    this.store.clear();
  }

  getSize(): number {
    return this.store.size;
  }
}

export const analyticsCache = new AnalyticsTtlCache();

export function buildAnalyticsCacheKey(
  namespace: string,
  params: Readonly<Record<string, string | number | boolean | undefined | null>>,
): string {
  const sorted = Object.keys(params)
    .sort()
    .map((key) => `${key}=${String(params[key] ?? '')}`)
    .join('&');
  return `${namespace}?${sorted}`;
}
