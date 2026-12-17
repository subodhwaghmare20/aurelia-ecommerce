import { ChangeDetectionStrategy, Component, input, output, signal, effect } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import type {
  ApiBrand,
  ApiCategory,
  AttributeFacet,
  ProductAvailabilityFilter,
  ProductFilterParams,
} from '../../../../core/models/catalog.model';

interface PricePreset {
  readonly label: string;
  readonly minPrice?: number;
  readonly maxPrice?: number;
}

@Component({
  selector: 'app-product-filter-sidebar',
  standalone: true,
  imports: [RouterLink, FormsModule],
  templateUrl: './product-filter-sidebar.html',
  styleUrl: './product-filter-sidebar.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductFilterSidebar {
  public readonly categories = input<readonly ApiCategory[]>([]);
  public readonly brands = input<readonly ApiBrand[]>([]);
  public readonly activeFilters = input.required<ProductFilterParams>();
  public readonly availableAttributes = input<readonly AttributeFacet[]>([]);
  public readonly lockedCategorySlug = input<string | null>(null);
  public readonly lockedBrandSlug = input<string | null>(null);
  public readonly isMobileOpen = input<boolean>(false);

  public readonly filtersApplied = output<ProductFilterParams>();
  public readonly filtersCleared = output<void>();
  public readonly closeMobile = output<void>();

  protected readonly draftBrand = signal<string>('');
  protected readonly draftMinPrice = signal<string>('');
  protected readonly draftMaxPrice = signal<string>('');
  protected readonly draftAvailability = signal<ProductAvailabilityFilter | ''>('');
  protected readonly draftDiscount = signal<boolean>(false);
  protected readonly draftFeatured = signal<boolean>(false);
  protected readonly draftAttributes = signal<Record<string, string>>({});
  protected readonly priceValidationError = signal<string | null>(null);

  protected readonly pricePresets: readonly PricePreset[] = [
    { label: 'Under ₹2,000', maxPrice: 2000 },
    { label: '₹2,000 – ₹10,000', minPrice: 2000, maxPrice: 10000 },
    { label: '₹10,000 – ₹35,000', minPrice: 10000, maxPrice: 35000 },
    { label: 'Above ₹35,000', minPrice: 35000 },
  ];

  constructor() {
    effect(() => {
      const f = this.activeFilters();
      this.draftBrand.set(f.brand ?? '');
      this.draftMinPrice.set(f.minPrice !== undefined ? String(f.minPrice) : '');
      this.draftMaxPrice.set(f.maxPrice !== undefined ? String(f.maxPrice) : '');
      this.draftAvailability.set(f.availability ?? '');
      this.draftDiscount.set(Boolean(f.discount));
      this.draftFeatured.set(Boolean(f.featured));
      this.draftAttributes.set({ ...(f.attributes ?? {}) });
      this.priceValidationError.set(null);
    });
  }

  protected selectBrand(slug: string, immediate = true): void {
    const next = this.draftBrand() === slug ? '' : slug;
    this.draftBrand.set(next);
    if (immediate && !this.isMobileOpen()) {
      this.emitApplied();
    }
  }

  protected selectPricePreset(preset: PricePreset): void {
    this.draftMinPrice.set(preset.minPrice !== undefined ? String(preset.minPrice) : '');
    this.draftMaxPrice.set(preset.maxPrice !== undefined ? String(preset.maxPrice) : '');
    this.priceValidationError.set(null);
    if (!this.isMobileOpen()) {
      this.emitApplied();
    }
  }

  protected selectAvailability(val: ProductAvailabilityFilter | '', immediate = true): void {
    const next = this.draftAvailability() === val ? '' : val;
    this.draftAvailability.set(next);
    if (immediate && !this.isMobileOpen()) {
      this.emitApplied();
    }
  }

  protected toggleDiscount(): void {
    this.draftDiscount.update((v) => !v);
    if (!this.isMobileOpen()) {
      this.emitApplied();
    }
  }

  protected toggleFeatured(): void {
    this.draftFeatured.update((v) => !v);
    if (!this.isMobileOpen()) {
      this.emitApplied();
    }
  }

  protected selectAttribute(key: string, value: string): void {
    this.draftAttributes.update((current) => {
      const next = { ...current };
      if (next[key] === value) {
        delete next[key];
      } else {
        next[key] = value;
      }
      return next;
    });
    if (!this.isMobileOpen()) {
      this.emitApplied();
    }
  }

  protected emitApplied(): void {
    const rawMin = this.draftMinPrice().trim();
    const rawMax = this.draftMaxPrice().trim();
    const minPrice = rawMin !== '' ? Number(rawMin) : undefined;
    const maxPrice = rawMax !== '' ? Number(rawMax) : undefined;

    if (
      (minPrice !== undefined && (!Number.isFinite(minPrice) || minPrice < 0)) ||
      (maxPrice !== undefined && (!Number.isFinite(maxPrice) || maxPrice < 0))
    ) {
      this.priceValidationError.set('Enter valid non-negative prices.');
      return;
    }

    if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
      this.priceValidationError.set('Minimum price cannot exceed maximum price.');
      return;
    }

    this.priceValidationError.set(null);
    this.filtersApplied.emit({
      brand: this.lockedBrandSlug() ? undefined : this.draftBrand() || undefined,
      minPrice,
      maxPrice,
      availability: this.draftAvailability() || undefined,
      discount: this.draftDiscount() ? true : undefined,
      featured: this.draftFeatured() ? true : undefined,
      attributes: this.draftAttributes(),
    });
    this.closeMobile.emit();
  }

  protected onClearAll(): void {
    this.priceValidationError.set(null);
    this.filtersCleared.emit();
    this.closeMobile.emit();
  }
}
