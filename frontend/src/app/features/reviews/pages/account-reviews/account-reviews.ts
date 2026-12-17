import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal, type OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PlatformService } from '../../../../core/services/platform.service';
import { SeoService } from '../../../../core/services/seo.service';
import { StarRating } from '../../../../shared/components/star-rating/star-rating';
import { AccountShell } from '../../../account/components/account-shell/account-shell';
import { ReviewForm, type ReviewFormSubmitPayload } from '../../components/review-form/review-form';
import type { ProductReviewDto, ReviewStatus } from '../../models/review.models';
import { ReviewService } from '../../services/review.service';

@Component({
  selector: 'app-account-reviews-page',
  standalone: true,
  imports: [RouterLink, DatePipe, AccountShell, StarRating, ReviewForm],
  templateUrl: './account-reviews.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountReviewsPage implements OnInit {
  protected readonly reviewService = inject(ReviewService);
  private readonly platformService = inject(PlatformService);
  private readonly seoService = inject(SeoService);

  protected readonly editingReview = signal<ProductReviewDto | null>(null);
  protected readonly confirmDeleteId = signal<string | null>(null);

  public ngOnInit(): void {
    this.seoService.updateMetadata({
      title: 'My Reviews | Aurelia Commerce',
      description: 'Manage your submitted product reviews, edit ratings, or delete feedback.',
      canonicalPath: '/account/reviews',
      robots: 'noindex, nofollow',
    });

    if (this.platformService.isBrowser) {
      this.fetchPage(1);
    }
  }

  protected onPageChange(nextPage: number): void {
    this.fetchPage(nextPage);
  }

  protected startEdit(review: ProductReviewDto): void {
    this.editingReview.set(review);
    this.confirmDeleteId.set(null);
  }

  protected onSaveEdit(payload: ReviewFormSubmitPayload): void {
    const target = this.editingReview();
    if (!target) {
      return;
    }

    this.reviewService
      .updateOwnReview(target.id, {
        rating: payload.rating,
        title: payload.title,
        description: payload.description,
        retainImageKeys: payload.retainImageKeys,
        newFiles: payload.files,
      })
      .subscribe({
        next: () => {
          this.editingReview.set(null);
        },
        error: () => undefined,
      });
  }

  protected onConfirmDelete(reviewId: string): void {
    this.reviewService.deleteOwnReview(reviewId).subscribe({
      next: () => {
        this.confirmDeleteId.set(null);
      },
      error: () => undefined,
    });
  }

  protected formatStatusLabel(status: ReviewStatus): string {
    switch (status) {
      case 'pending':
        return 'Pending Moderation';
      case 'approved':
        return 'Published';
      case 'rejected':
        return 'Rejected';
      case 'hidden':
        return 'Hidden';
      case 'flagged':
        return 'Flagged for Review';
    }
  }

  private fetchPage(page: number): void {
    this.reviewService.loadMyReviews(page, 10).subscribe({ error: () => undefined });
  }
}
