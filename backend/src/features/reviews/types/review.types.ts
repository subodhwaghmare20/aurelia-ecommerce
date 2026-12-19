import type { PaginationMeta } from '../../../utils/pagination.util';

export type ReviewStatus = 'pending' | 'approved' | 'rejected' | 'hidden' | 'flagged';
export type QaStatus = 'pending' | 'approved' | 'rejected' | 'hidden';
export type AnswerAuthorType = 'customer' | 'verified_purchaser' | 'admin' | 'support';
export type ReviewSortOption = 'recent' | 'oldest' | 'highest' | 'lowest' | 'helpful';

export type ReviewReportReason =
  'spam' | 'offensive' | 'irrelevant' | 'fake_review' | 'advertising' | 'other';

export const REVIEW_REPORT_REASONS: readonly ReviewReportReason[] = [
  'spam',
  'offensive',
  'irrelevant',
  'fake_review',
  'advertising',
  'other',
];

export type ReviewModerationAction = 'approve' | 'reject' | 'hide' | 'restore' | 'delete';
export type QaModerationAction = 'approve' | 'reject' | 'hide' | 'restore';

export interface ReviewMediaDto {
  readonly url: string;
  readonly storageKey: string;
  readonly storageProvider: 'local-dev' | 's3' | 'cloudinary';
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly alt: string;
}

export interface ProductReviewDto {
  readonly id: string;
  readonly productId: string;
  readonly productName?: string;
  readonly productSlug?: string;
  readonly productImage?: string;
  readonly authorDisplayName: string;
  readonly isOwnReview: boolean;
  readonly orderId: string | null;
  readonly orderItemId: string | null;
  readonly rating: number;
  readonly title: string;
  readonly description: string;
  readonly images: readonly ReviewMediaDto[];
  readonly videos: readonly ReviewMediaDto[];
  readonly verifiedPurchase: boolean;
  readonly status: ReviewStatus;
  readonly helpfulVotesCount: number;
  readonly reportCount: number;
  readonly viewerHasVotedHelpful: boolean;
  readonly canEdit: boolean;
  readonly canDelete: boolean;
  readonly moderationReason?: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface AdminProductReviewDto extends ProductReviewDto {
  readonly customerId: string;
  readonly customerEmail: string;
  readonly moderation: {
    readonly moderatedBy: string | null;
    readonly moderatedAt: string | null;
    readonly reason: string | null;
    readonly previousStatus: ReviewStatus | null;
    readonly flaggedAt: string | null;
  };
}

export interface ProductRatingSummaryDto {
  readonly productId: string;
  readonly averageRating: number;
  readonly totalReviews: number;
  readonly verifiedReviewsCount: number;
  readonly distribution: {
    readonly '5': number;
    readonly '4': number;
    readonly '3': number;
    readonly '2': number;
    readonly '1': number;
  };
  readonly percentages: {
    readonly '5': number;
    readonly '4': number;
    readonly '3': number;
    readonly '2': number;
    readonly '1': number;
  };
}

export interface ReviewEligibilityDto {
  readonly eligible: boolean;
  readonly verifiedPurchaser: boolean;
  readonly reason: string;
  readonly eligibleOrderItems: readonly {
    readonly orderId: string;
    readonly orderNumber: string;
    readonly orderItemId: string;
    readonly sku: string;
    readonly purchasedAt: string;
  }[];
  readonly alreadyReviewedAllPurchases: boolean;
}

export interface ProductReviewListData {
  readonly items: readonly ProductReviewDto[];
  readonly pagination: PaginationMeta;
  readonly summary: ProductRatingSummaryDto;
}

export interface ProductAnswerDto {
  readonly id: string;
  readonly questionId: string;
  readonly productId: string;
  readonly authorDisplayName: string;
  readonly authorType: AnswerAuthorType;
  readonly isOwnAnswer: boolean;
  readonly answerText: string;
  readonly status: QaStatus;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ProductQuestionDto {
  readonly id: string;
  readonly productId: string;
  readonly authorDisplayName: string;
  readonly isOwnQuestion: boolean;
  readonly questionText: string;
  readonly status: QaStatus;
  readonly answers: readonly ProductAnswerDto[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ProductQuestionListData {
  readonly items: readonly ProductQuestionDto[];
  readonly pagination: PaginationMeta;
}
