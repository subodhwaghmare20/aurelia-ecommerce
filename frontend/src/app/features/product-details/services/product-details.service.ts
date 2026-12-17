import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';
import {
  mapApiProductToCardItem,
  type ApiProduct,
  type ProductVariant,
} from '../../../core/models/catalog.model';
import { PlatformService } from '../../../core/services/platform.service';
import { ProductService } from '../../../core/services/product.service';
import type { RecentlyViewedItem, VariantAttributeGroup } from '../models/product-details.model';

const RECENTLY_VIEWED_KEY = 'aurelia_recently_viewed_v1';
const MAX_RECENTLY_VIEWED_STORED = 6;

function formatAttributeLabel(key: string): string {
  return key.replace(/[_-]+/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}

@Injectable({ providedIn: 'root' })
export class ProductDetailsService {
  private readonly productService = inject(ProductService);
  private readonly platformService = inject(PlatformService);

  public getProductBySlug(slug: string): Observable<ApiProduct> {
    return this.productService.getProductBySlug(slug);
  }

  public getRelatedProducts(productId: string, limit = 4): Observable<readonly ApiProduct[]> {
    return this.productService.getRelatedProducts(productId, limit);
  }

  public getInitialSelectedVariant(variants: readonly ProductVariant[]): ProductVariant | null {
    if (variants.length === 0) {
      return null;
    }
    return (
      variants.find((variant) => variant.isActive && variant.stockQuantity > 0) ??
      variants[0] ??
      null
    );
  }

  public buildVariantGroups(
    variants: readonly ProductVariant[],
    selectedAttributes: Readonly<Record<string, string>>,
  ): readonly VariantAttributeGroup[] {
    if (variants.length === 0) {
      return [];
    }

    const keysOrder: string[] = [];
    const valuesByKey = new Map<string, Set<string>>();

    for (const variant of variants) {
      for (const [key, value] of Object.entries(variant.attributes)) {
        if (!valuesByKey.has(key)) {
          keysOrder.push(key);
          valuesByKey.set(key, new Set<string>());
        }
        valuesByKey.get(key)?.add(value);
      }
    }

    return keysOrder.map((key) => {
      const values = Array.from(valuesByKey.get(key) ?? []);
      return {
        key,
        label: formatAttributeLabel(key),
        options: values.map((value) => {
          const candidateAttributes = { ...selectedAttributes, [key]: value };
          const hasMatchingStock = variants.some(
            (variant) =>
              variant.isActive &&
              variant.stockQuantity > 0 &&
              Object.entries(candidateAttributes).every(
                ([attrKey, attrVal]) =>
                  variant.attributes[attrKey] === undefined ||
                  variant.attributes[attrKey] === attrVal,
              ),
          );

          const hasAnySingleMatch = variants.some(
            (variant) =>
              variant.isActive && variant.stockQuantity > 0 && variant.attributes[key] === value,
          );

          return {
            value,
            available: hasMatchingStock || hasAnySingleMatch,
            selected: selectedAttributes[key] === value,
          };
        }),
      };
    });
  }

  public resolveVariantForSelection(
    variants: readonly ProductVariant[],
    currentSelection: Readonly<Record<string, string>>,
    changedKey: string,
    changedValue: string,
  ): ProductVariant | null {
    const desired = { ...currentSelection, [changedKey]: changedValue };

    // 1. Exact active & in-stock match
    const exactInStock = variants.find(
      (variant) =>
        variant.isActive &&
        variant.stockQuantity > 0 &&
        Object.entries(desired).every(([k, v]) => variant.attributes[k] === v),
    );
    if (exactInStock) {
      return exactInStock;
    }

    // 2. Fallback to first active & in-stock variant matching the clicked attribute
    const fallbackInStock = variants.find(
      (variant) =>
        variant.isActive &&
        variant.stockQuantity > 0 &&
        variant.attributes[changedKey] === changedValue,
    );
    if (fallbackInStock) {
      return fallbackInStock;
    }

    // 3. Exact match even if out-of-stock/inactive (never silently fail)
    return (
      variants.find((variant) => variant.attributes[changedKey] === changedValue) ??
      variants[0] ??
      null
    );
  }

  public recordRecentlyViewed(product: ApiProduct): void {
    if (!this.platformService.isBrowser) {
      return;
    }

    const card = mapApiProductToCardItem(product);
    const existing = this.readRecentlyViewedStorage().filter((item) => item.id !== card.id);
    const next = [card, ...existing].slice(0, MAX_RECENTLY_VIEWED_STORED);

    try {
      this.platformService.setLocalStorageItem(RECENTLY_VIEWED_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  }

  public getRecentlyViewed(excludeProductId: string, limit = 4): readonly RecentlyViewedItem[] {
    if (!this.platformService.isBrowser) {
      return [];
    }
    return this.readRecentlyViewedStorage()
      .filter((item) => item.id !== excludeProductId)
      .slice(0, limit);
  }

  private readRecentlyViewedStorage(): RecentlyViewedItem[] {
    const raw = this.platformService.getLocalStorageItem(RECENTLY_VIEWED_KEY);
    if (!raw) {
      return [];
    }
    try {
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as RecentlyViewedItem[]) : [];
    } catch {
      return [];
    }
  }
}
