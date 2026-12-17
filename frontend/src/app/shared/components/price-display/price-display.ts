import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

const INR_FORMATTER = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

@Component({
  selector: 'app-price-display',
  standalone: true,
  templateUrl: './price-display.html',
  styleUrl: './price-display.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PriceDisplay {
  public readonly currentPrice = input.required<number>();
  public readonly originalPrice = input<number>();
  public readonly discountPercentage = input<number>();
  public readonly size = input<'sm' | 'lg'>('sm');

  protected readonly formattedCurrent = computed(() => INR_FORMATTER.format(this.currentPrice()));

  protected readonly hasDiscount = computed(() => {
    const orig = this.originalPrice();
    return orig !== undefined && orig > this.currentPrice();
  });

  protected readonly formattedOriginal = computed(() => {
    const orig = this.originalPrice();
    return orig !== undefined ? INR_FORMATTER.format(orig) : '';
  });

  protected readonly computedDiscount = computed(() => {
    const explicit = this.discountPercentage();
    if (explicit !== undefined && explicit > 0) {
      return Math.round(explicit);
    }
    const orig = this.originalPrice();
    if (orig !== undefined && orig > this.currentPrice()) {
      return Math.round(((orig - this.currentPrice()) / orig) * 100);
    }
    return 0;
  });
}
