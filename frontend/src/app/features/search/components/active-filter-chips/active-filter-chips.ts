import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { SearchFilterState } from '../../models/search.model';

export interface ActiveFilterChip {
  readonly key: string;
  readonly label: string;
  readonly kind:
    'q' | 'category' | 'brand' | 'price' | 'rating' | 'discount' | 'availability' | 'attr';
  readonly value?: string;
}

@Component({
  selector: 'app-active-filter-chips',
  standalone: true,
  templateUrl: './active-filter-chips.html',
  styleUrl: './active-filter-chips.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActiveFilterChips {
  public readonly state = input.required<SearchFilterState>();

  public readonly chipRemoved = output<ActiveFilterChip>();
  public readonly clearAll = output<void>();

  protected readonly chips = computed<readonly ActiveFilterChip[]>(() => {
    const s = this.state();
    const list: ActiveFilterChip[] = [];

    if (s.q) {
      list.push({ key: 'q', label: `Search: "${s.q}"`, kind: 'q' });
    }
    for (const cat of s.categories) {
      list.push({ key: `cat-${cat}`, label: `Category: ${cat}`, kind: 'category', value: cat });
    }
    for (const brand of s.brands) {
      list.push({ key: `brand-${brand}`, label: `Brand: ${brand}`, kind: 'brand', value: brand });
    }
    if (s.minPrice !== undefined || s.maxPrice !== undefined) {
      const minText = s.minPrice !== undefined ? `₹${s.minPrice}` : '₹0';
      const maxText = s.maxPrice !== undefined ? `₹${s.maxPrice}` : 'Any';
      list.push({ key: 'price', label: `Price: ${minText} – ${maxText}`, kind: 'price' });
    }
    if (s.minRating !== undefined) {
      list.push({ key: 'rating', label: `Rating: ${s.minRating}★ & above`, kind: 'rating' });
    }
    if (s.minDiscount !== undefined) {
      list.push({
        key: 'discount',
        label: s.minDiscount > 1 ? `Discount: ${s.minDiscount}%+` : 'Any Discount',
        kind: 'discount',
      });
    }
    if (s.availability || s.includeOutOfStock) {
      const label = s.availability
        ? `Stock: ${s.availability.replace('_', ' ')}`
        : 'Include Out of Stock';
      list.push({ key: 'availability', label, kind: 'availability' });
    }
    for (const [attrKey, attrVal] of Object.entries(s.attributes)) {
      list.push({
        key: `attr-${attrKey}`,
        label: `${attrKey}: ${attrVal}`,
        kind: 'attr',
        value: attrKey,
      });
    }

    return list;
  });
}
