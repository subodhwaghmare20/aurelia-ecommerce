import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { StarRating } from '../../../../shared/components/star-rating/star-rating';

@Component({
  selector: 'app-product-rating-summary',
  standalone: true,
  imports: [StarRating],
  templateUrl: './product-rating-summary.html',
  styleUrl: './product-rating-summary.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductRatingSummary {
  public readonly average = input.required<number>();
  public readonly count = input.required<number>();
  public readonly productName = input.required<string>();

  protected readonly formattedCount = computed(() =>
    new Intl.NumberFormat('en-IN').format(this.count()),
  );
}
