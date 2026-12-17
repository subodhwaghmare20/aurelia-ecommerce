import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
  type OnChanges,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../../core/services/auth.service';
import { PlatformService } from '../../../../core/services/platform.service';
import type {
  ProductRatingSummaryDto,
  ProductReviewDto,
  ReviewReportReason,
  ReviewSortOption,
} from '../../models/review.models';
import { ReviewService } from '../../services/review.service';
import { ReviewCard } from '../review-card/review-card';
import { ReviewForm, type ReviewFormSubmitPayload } from '../review-form/review-form';
import { ReviewSummaryCard } from '../review-summary-card/review-summary-card';

@Component({
  selector: 'app-product-reviews-section',
  standalone: true,
  imports: [RouterLink, FormsModule, ReviewSummaryCard, ReviewCard, ReviewForm],
  templateUrl: './product-reviews-section.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductReviewsSection implements OnChanges {
  protected readonly reviewService = inject(ReviewService);
  protected readonly authService = inject(AuthService);
  private readonly platformService = inject(PlatformService);

  public readonly productId = input.required<string>();
  public readonly productName = input.required<string>();
  public readonly fallbackAverage = input<number>(0);
  public readonly fallbackCount = input<number>(0);

  protected readonly selectedStar = signal<number | null>(null);
  protected readonly verifiedOnly = signal(false);
  protected readonly withImages = signal(false);
  protected readonly sort = signal<ReviewSortOption>('recent');
  protected readonly page = signal(1);
  protected readonly showReviewForm = signal(false);

  protected readonly effectiveSummary = computed<ProductRatingSummaryDto>(() => {
    const loaded = this.reviewService.summary();
    if (loaded) {
      return loaded;
    }
    return {
      productId: this.productId(),
      averageRating: this.fallbackAverage(),
      totalReviews: this.fallbackCount(),
      verifiedReviewsCount: 0,
      distribution: { '5': 0, '4': 0, '3': 0, '2': 0, '1': 0 },
      percentages: { '5': 0, '4': 0, '3': 0, '2': 0, '1': 0 },
    };
  });

  public ngOnChanges(): void {
    const pid = this.productId();
    if (!pid || !this.platformService.isBrowser) {
      return;
    }

    this.page.set(1);
    this.showReviewForm.set(false);
    this.fetchReviews();

    if (this.authService.isAuthenticated()) {
      this.reviewService.checkEligibility(pid).subscribe({ error: () => undefined });
    }
  }

  protected onStarFilter(star: number | null): void {
    this.selectedStar.set(star);
    this.page.set(1);
    this.fetchReviews();
  }

  protected onFilterChange(): void {
    this.page.set(1);
    this.fetchReviews();
  }

  protected onPageChange(nextPage: number): void {
    this.page.set(nextPage);
    this.fetchReviews();
  }

  protected onSubmitReview(payload: ReviewFormSubmitPayload): void {
    const elig = this.reviewService.eligibility();
    const firstEligible = elig?.eligibleOrderItems[0];
    this.reviewService
      .submitReview(this.productId(), {
        rating: payload.rating,
        title: payload.title,
        description: payload.description,
        orderId: firstEligible?.orderId,
        orderItemId: firstEligible?.orderItemId,
        files: payload.files,
      })
      .subscribe({
        next: () => {
          this.showReviewForm.set(false);
          this.fetchReviews();
          if (this.authService.isAuthenticated()) {
            this.reviewService
              .checkEligibility(this.productId())
              .subscribe({ error: () => undefined });
          }
        },
        error: () => undefined,
      });
  }

  protected onHelpfulToggled(review: ProductReviewDto): void {
    if (!this.authService.isAuthenticated()) {
      return;
    }
    this.reviewService.toggleHelpfulVote(review).subscribe({ error: () => undefined });
  }

  protected onReportSubmitted(payload: {
    readonly reviewId: string;
    readonly reason: ReviewReportReason;
    readonly details: string;
  }): void {
    this.reviewService
      .reportReview(payload.reviewId, payload.reason, payload.details)
      .subscribe({ error: () => undefined });
  }

  private fetchReviews(): void {
    this.reviewService
      .loadProductReviews(this.productId(), {
        page: this.page(),
        limit: 8,
        sort: this.sort(),
        rating: this.selectedStar(),
        verifiedOnly: this.verifiedOnly(),
        withImages: this.withImages(),
      })
      .subscribe({ error: () => undefined });
  }
}
