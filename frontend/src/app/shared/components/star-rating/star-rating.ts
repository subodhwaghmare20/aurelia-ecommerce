import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

@Component({
  selector: 'app-star-rating',
  standalone: true,
  templateUrl: './star-rating.html',
  styleUrl: './star-rating.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StarRating {
  public readonly rating = input.required<number>();
  public readonly reviewCount = input.required<number>();

  protected readonly stars = [1, 2, 3, 4, 5] as const;

  protected readonly formattedRating = computed(() => this.rating().toFixed(1));
  protected readonly formattedReviews = computed(() =>
    new Intl.NumberFormat('en-IN').format(this.reviewCount()),
  );
}
