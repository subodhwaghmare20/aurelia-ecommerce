import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

export interface PriceRangeSelection {
  readonly minPrice?: number;
  readonly maxPrice?: number;
}

@Component({
  selector: 'app-price-filter',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './price-filter.html',
  styleUrl: './price-filter.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PriceFilter {
  public readonly minPrice = input<number | undefined>(undefined);
  public readonly maxPrice = input<number | undefined>(undefined);
  public readonly boundsMin = input<number>(0);
  public readonly boundsMax = input<number>(100000);

  public readonly priceApplied = output<PriceRangeSelection>();

  protected readonly draftMin = signal<string>('');
  protected readonly draftMax = signal<string>('');
  protected readonly validationError = signal<string | null>(null);

  protected readonly sliderMax = computed(() => Math.max(1000, this.boundsMax() || 100000));
  protected readonly sliderValue = computed(() => {
    const raw = Number(this.draftMax());
    if (this.draftMax() !== '' && Number.isFinite(raw) && raw >= 0) {
      return Math.min(raw, this.sliderMax());
    }
    return this.sliderMax();
  });

  constructor() {
    effect(() => {
      const min = this.minPrice();
      const max = this.maxPrice();
      this.draftMin.set(min !== undefined ? String(min) : '');
      this.draftMax.set(max !== undefined ? String(max) : '');
      this.validationError.set(null);
    });
  }

  protected onSliderInput(event: Event): void {
    const val = (event.target as HTMLInputElement).value;
    this.draftMax.set(val);
    this.validationError.set(null);
  }

  protected apply(): void {
    const rawMin = this.draftMin().trim();
    const rawMax = this.draftMax().trim();
    const minVal = rawMin !== '' ? Number(rawMin) : undefined;
    const maxVal = rawMax !== '' ? Number(rawMax) : undefined;

    if (
      (minVal !== undefined && (!Number.isFinite(minVal) || minVal < 0)) ||
      (maxVal !== undefined && (!Number.isFinite(maxVal) || maxVal < 0))
    ) {
      this.validationError.set('Prices must be non-negative numbers.');
      return;
    }

    if (minVal !== undefined && maxVal !== undefined && minVal > maxVal) {
      this.validationError.set('Minimum price cannot exceed maximum price.');
      return;
    }

    this.validationError.set(null);
    this.priceApplied.emit({ minPrice: minVal, maxPrice: maxVal });
  }

  protected clear(): void {
    this.draftMin.set('');
    this.draftMax.set('');
    this.validationError.set(null);
    this.priceApplied.emit({ minPrice: undefined, maxPrice: undefined });
  }
}
