import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import type { ApiProduct } from '../../../../core/models/catalog.model';
import { ProductDescription } from '../product-description/product-description';
import { ProductSpecifications } from '../product-specifications/product-specifications';

export type ProductTabId =
  'description' | 'specifications' | 'additional' | 'shipping' | 'warranty';

interface TabDescriptor {
  readonly id: ProductTabId;
  readonly label: string;
}

@Component({
  selector: 'app-product-tabs',
  standalone: true,
  imports: [ProductDescription, ProductSpecifications],
  templateUrl: './product-tabs.html',
  styleUrl: './product-tabs.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductTabs {
  public readonly product = input.required<ApiProduct>();
  protected readonly activeTab = signal<ProductTabId>('description');

  protected readonly tabs: readonly TabDescriptor[] = [
    { id: 'description', label: 'Description' },
    { id: 'specifications', label: 'Specifications' },
    { id: 'additional', label: 'Additional Information' },
    { id: 'shipping', label: 'Shipping & Returns' },
    { id: 'warranty', label: 'Warranty' },
  ];

  protected readonly dimensionsSummary = computed(() => {
    const d = this.product().dimensions;
    if (!d) {
      return null;
    }
    const parts: string[] = [];
    if (d.lengthCm && d.widthCm && d.heightCm) {
      parts.push(`${d.lengthCm} × ${d.widthCm} × ${d.heightCm} cm`);
    }
    if (d.weightGrams) {
      parts.push(`${d.weightGrams} g`);
    }
    return parts.length > 0 ? parts.join(' · ') : null;
  });

  protected selectTab(tabId: ProductTabId): void {
    this.activeTab.set(tabId);
  }

  protected toggleMobileAccordion(tabId: ProductTabId): void {
    this.activeTab.set(tabId);
  }

  protected onTabKeyDown(event: KeyboardEvent, currentIndex: number): void {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
      return;
    }
    event.preventDefault();
    const delta = event.key === 'ArrowRight' ? 1 : -1;
    const nextIndex = (currentIndex + delta + this.tabs.length) % this.tabs.length;
    const nextTab = this.tabs[nextIndex];
    if (nextTab) {
      this.activeTab.set(nextTab.id);
    }
  }
}
