import { inject, Injectable } from '@angular/core';
import { API_CONFIG } from '../config/api.config';
import { PlatformService } from './platform.service';

export type WebVitalMetricName = 'LCP' | 'INP' | 'CLS' | 'FCP' | 'TTFB';

/**
 * Lightweight privacy-preserving browser Core Web Vitals collector.
 * Observes standard PerformanceObserver entries in browser environments only,
 * respects browser Do-Not-Track signals, and reports aggregate metrics without PII.
 */
@Injectable({ providedIn: 'root' })
export class PerformanceMonitorService {
  private readonly platformService = inject(PlatformService);
  private readonly apiConfig = inject(API_CONFIG);

  private started = false;
  private readonly recorded = new Map<WebVitalMetricName, number>();
  private readonly flushed = new Set<WebVitalMetricName>();

  public start(): void {
    if (this.started || !this.platformService.isBrowser) {
      return;
    }

    const win = this.platformService.getWindow();
    if (!win || typeof PerformanceObserver === 'undefined') {
      return;
    }

    // Respect user Do-Not-Track preference
    if (win.navigator?.doNotTrack === '1') {
      return;
    }

    this.started = true;
    this.observeLcp();
    this.observeCls();
    this.observeFcp();
    this.observeInp();
    this.observeTtfb(win);

    win.document.addEventListener('visibilitychange', () => {
      if (win.document.visibilityState === 'hidden') {
        this.flushAll(win);
      }
    });
  }

  private observeLcp(): void {
    try {
      const observer = new PerformanceObserver((list: PerformanceObserverEntryList) => {
        const entries = list.getEntries();
        const last = entries[entries.length - 1];
        if (last) {
          this.recorded.set('LCP', last.startTime);
        }
      });
      observer.observe({ type: 'largest-contentful-paint', buffered: true });
    } catch {
      // Browser does not support LCP entry type
    }
  }

  private observeCls(): void {
    try {
      let clsTotal = 0;
      const observer = new PerformanceObserver((list: PerformanceObserverEntryList) => {
        for (const entry of list.getEntries()) {
          const shift = entry as PerformanceEntry & {
            hadRecentInput?: boolean;
            value?: number;
          };
          if (!shift.hadRecentInput && typeof shift.value === 'number') {
            clsTotal += shift.value;
          }
        }
        this.recorded.set('CLS', clsTotal);
      });
      observer.observe({ type: 'layout-shift', buffered: true });
    } catch {
      // Browser does not support layout-shift entry type
    }
  }

  private observeFcp(): void {
    try {
      const observer = new PerformanceObserver((list: PerformanceObserverEntryList) => {
        for (const entry of list.getEntries()) {
          if (entry.name === 'first-contentful-paint') {
            this.recorded.set('FCP', entry.startTime);
          }
        }
      });
      observer.observe({ type: 'paint', buffered: true });
    } catch {
      // Browser does not support paint entry type
    }
  }

  private observeInp(): void {
    try {
      let maxDuration = 0;
      const observer = new PerformanceObserver((list: PerformanceObserverEntryList) => {
        for (const entry of list.getEntries()) {
          const evt = entry as PerformanceEntry & { interactionId?: number };
          if (evt.interactionId && entry.duration > maxDuration) {
            maxDuration = entry.duration;
            this.recorded.set('INP', maxDuration);
          }
        }
      });
      observer.observe({ type: 'event', buffered: true });
    } catch {
      // Browser does not support event timing entry type
    }
  }

  private observeTtfb(win: Window): void {
    try {
      const navEntries = win.performance.getEntriesByType(
        'navigation',
      ) as PerformanceNavigationTiming[];
      const nav = navEntries[0];
      if (nav && nav.responseStart > 0) {
        this.recorded.set('TTFB', nav.responseStart);
      }
    } catch {
      // Ignore unsupported navigation timing APIs
    }
  }

  private flushAll(win: Window): void {
    const endpoint = `${this.apiConfig.baseUrl}/seo/vitals`;
    for (const [metric, value] of this.recorded.entries()) {
      if (this.flushed.has(metric) || !Number.isFinite(value) || value < 0) {
        continue;
      }
      this.flushed.add(metric);
      const payload = JSON.stringify({ metric, value });
      try {
        if (typeof win.navigator.sendBeacon === 'function') {
          const blob = new Blob([payload], { type: 'application/json' });
          win.navigator.sendBeacon(endpoint, blob);
        }
      } catch {
        // Ignore telemetry transmission errors
      }
    }
  }
}
