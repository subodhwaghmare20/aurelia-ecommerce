import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { StarRating } from '../../../../shared/components/star-rating/star-rating';
import type { ProductReviewDto, ReviewReportReason } from '../../models/review.models';
import { ReviewService } from '../../services/review.service';

@Component({
  selector: 'app-review-card',
  standalone: true,
  imports: [DatePipe, FormsModule, StarRating],
  templateUrl: './review-card.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReviewCard {
  protected readonly reviewService = inject(ReviewService);

  public readonly review = input.required<ProductReviewDto>();
  public readonly isAuthenticated = input<boolean>(false);

  public readonly helpfulToggled = output<ProductReviewDto>();
  public readonly reportSubmitted = output<{
    readonly reviewId: string;
    readonly reason: ReviewReportReason;
    readonly details: string;
  }>();

  protected readonly showReportForm = signal(false);
  protected readonly reportReason = signal<ReviewReportReason>('spam');
  protected readonly reportDetails = signal('');
  protected readonly reportSent = signal(false);

  protected onHelpful(): void {
    this.helpfulToggled.emit(this.review());
  }

  protected onSubmitReport(): void {
    this.reportSubmitted.emit({
      reviewId: this.review().id,
      reason: this.reportReason(),
      details: this.reportDetails().trim(),
    });
    this.reportSent.set(true);
    this.showReportForm.set(false);
  }
}
