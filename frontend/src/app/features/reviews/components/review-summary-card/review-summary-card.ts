import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { StarRating } from '../../../../shared/components/star-rating/star-rating';
import type { ProductRatingSummaryDto } from '../../models/review.models';

@Component({
  selector: 'app-review-summary-card',
  standalone: true,
  imports: [StarRating],
  templateUrl: './review-summary-card.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReviewSummaryCard {
  public readonly summary = input.required<ProductRatingSummaryDto>();
  public readonly productName = input.required<string>();
  public readonly selectedStar = input<number | null>(null);
  public readonly starSelected = output<number | null>();

  protected readonly starRows = computed(() => {
    const s = this.summary();
    return ([5, 4, 3, 2, 1] as const).map((star) => ({
      star,
      count: s.distribution[String(star) as '5' | '4' | '3' | '2' | '1'],
      percentage: s.percentages[String(star) as '5' | '4' | '3' | '2' | '1'],
    }));
  });

  protected onStarClick(star: number): void {
    this.starSelected.emit(this.selectedStar() === star ? null : star);
  }
}
