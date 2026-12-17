import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

@Component({
  selector: 'app-rating-filter',
  standalone: true,
  templateUrl: './rating-filter.html',
  styleUrl: './rating-filter.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RatingFilter {
  public readonly selectedRating = input<number | undefined>(undefined);
  public readonly selectedDiscount = input<number | undefined>(undefined);

  public readonly ratingChanged = output<number | undefined>();
  public readonly discountChanged = output<number | undefined>();

  protected readonly ratingOptions = [4, 3, 2, 1] as const;
  protected readonly discountOptions = [
    { value: 1, label: 'Any Discount' },
    { value: 10, label: '10% and above' },
    { value: 20, label: '20% and above' },
    { value: 30, label: '30% and above' },
    { value: 50, label: '50% and above' },
  ] as const;

  protected toggleRating(stars: number): void {
    this.ratingChanged.emit(this.selectedRating() === stars ? undefined : stars);
  }

  protected toggleDiscount(minDiscount: number): void {
    this.discountChanged.emit(this.selectedDiscount() === minDiscount ? undefined : minDiscount);
  }
}
