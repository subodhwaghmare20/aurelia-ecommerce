import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { PriceDisplay } from '../../../../shared/components/price-display/price-display';

const INR_FORMATTER = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

@Component({
  selector: 'app-product-price',
  standalone: true,
  imports: [PriceDisplay],
  templateUrl: './product-price.html',
  styleUrl: './product-price.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductPrice {
  public readonly sellingPrice = input.required<number>();
  public readonly originalPrice = input.required<number>();
  public readonly taxPercentage = input<number>(18);
  public readonly taxInclusive = input<boolean>(true);
  public readonly currency = input<string>('INR');

  protected readonly savingsAmount = computed(() => {
    const diff = this.originalPrice() - this.sellingPrice();
    return diff > 0 ? INR_FORMATTER.format(diff) : null;
  });

  protected readonly taxNote = computed(() =>
    this.taxInclusive()
      ? `Inclusive of all taxes (${this.taxPercentage()}% GST)`
      : `Exclusive of ${this.taxPercentage()}% GST`,
  );
}
