import { isPlatformBrowser, isPlatformServer } from '@angular/common';
import { inject, Injectable, PLATFORM_ID } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class PlatformService {
  private readonly platformId = inject(PLATFORM_ID);

  public readonly isBrowser = isPlatformBrowser(this.platformId);
  public readonly isServer = isPlatformServer(this.platformId);

  public getWindow(): Window | null {
    return this.isBrowser ? window : null;
  }

  public prefersReducedMotion(): boolean {
    const win = this.getWindow();
    if (!win || typeof win.matchMedia !== 'function') {
      return false;
    }
    return win.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  public getLocalStorageItem(key: string): string | null {
    if (!this.isBrowser) {
      return null;
    }
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  public setLocalStorageItem(key: string, value: string): void {
    if (!this.isBrowser) {
      return;
    }
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Ignore storage quota or restricted-mode errors
    }
  }

  public removeLocalStorageItem(key: string): void {
    if (!this.isBrowser) {
      return;
    }
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Ignore storage errors
    }
  }

  public getSessionStorageItem(key: string): string | null {
    if (!this.isBrowser) {
      return null;
    }
    try {
      return window.sessionStorage.getItem(key);
    } catch {
      return null;
    }
  }

  public setSessionStorageItem(key: string, value: string): void {
    if (!this.isBrowser) {
      return;
    }
    try {
      window.sessionStorage.setItem(key, value);
    } catch {
      // Ignore storage quota errors
    }
  }

  public removeSessionStorageItem(key: string): void {
    if (!this.isBrowser) {
      return;
    }
    try {
      window.sessionStorage.removeItem(key);
    } catch {
      // Ignore storage errors
    }
  }
}
