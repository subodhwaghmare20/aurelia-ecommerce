import { computed, Injectable, signal } from '@angular/core';
import type { CartResponseData, CartSummaryDto } from '../models/cart.models';

@Injectable({ providedIn: 'root' })
export class CartStateService {
  private readonly cartSignal = signal<CartResponseData | null>(null);
  private readonly loadingSignal = signal<boolean>(false);
  private readonly initializedSignal = signal<boolean>(false);
  private readonly errorSignal = signal<string | null>(null);
  private readonly pendingItemIdsSignal = signal<ReadonlySet<string>>(new Set());
  private readonly pendingAddKeysSignal = signal<ReadonlySet<string>>(new Set());

  public readonly cart = this.cartSignal.asReadonly();
  public readonly items = computed(() => this.cartSignal()?.items ?? []);
  public readonly warnings = computed(() => this.cartSignal()?.warnings ?? []);
  public readonly summary = computed<CartSummaryDto | null>(
    () => this.cartSignal()?.summary ?? null,
  );

  // Global cart count convention: total units across available items in the cart
  public readonly itemCount = computed(() => this.cartSignal()?.summary.itemCount ?? 0);
  public readonly distinctItemCount = computed(
    () => this.cartSignal()?.summary.distinctItemCount ?? 0,
  );
  public readonly isEmpty = computed(() => (this.cartSignal()?.items.length ?? 0) === 0);
  public readonly isLoading = this.loadingSignal.asReadonly();
  public readonly isInitialized = this.initializedSignal.asReadonly();
  public readonly errorMessage = this.errorSignal.asReadonly();
  public readonly pendingItemIds = this.pendingItemIdsSignal.asReadonly();
  public readonly pendingAddKeys = this.pendingAddKeysSignal.asReadonly();

  public setCart(data: CartResponseData): void {
    this.cartSignal.set(data);
    this.initializedSignal.set(true);
    this.errorSignal.set(null);
  }

  public setLoading(loading: boolean): void {
    this.loadingSignal.set(loading);
  }

  public setError(message: string | null): void {
    this.errorSignal.set(message);
  }

  public reset(): void {
    this.cartSignal.set(null);
    this.errorSignal.set(null);
    this.pendingItemIdsSignal.set(new Set());
    this.pendingAddKeysSignal.set(new Set());
  }

  public markItemPending(itemId: string, pending: boolean): void {
    const next = new Set(this.pendingItemIdsSignal());
    if (pending) {
      next.add(itemId);
    } else {
      next.delete(itemId);
    }
    this.pendingItemIdsSignal.set(next);
  }

  public isItemPending(itemId: string): boolean {
    return this.pendingItemIdsSignal().has(itemId);
  }

  public markAddPending(key: string, pending: boolean): void {
    const next = new Set(this.pendingAddKeysSignal());
    if (pending) {
      next.add(key);
    } else {
      next.delete(key);
    }
    this.pendingAddKeysSignal.set(next);
  }

  public isAddPending(key: string): boolean {
    return this.pendingAddKeysSignal().has(key);
  }
}
