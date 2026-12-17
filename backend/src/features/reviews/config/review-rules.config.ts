import type { OrderFulfillmentStatus } from '../../orders/types/order.types';

export interface ReviewPolicyConfig {
  readonly requireVerifiedPurchaseForReview: boolean;
  readonly eligibleOrderStatuses: readonly OrderFulfillmentStatus[];
  readonly initialReviewStatus: 'pending' | 'approved';
  readonly initialQuestionStatus: 'pending' | 'approved';
  readonly initialCustomerAnswerStatus: 'pending' | 'approved';
  readonly autoFlagReportThreshold: number;
  readonly reviewTitleMaxLength: number;
  readonly reviewDescMinLength: number;
  readonly reviewDescMaxLength: number;
  readonly reviewMaxImages: number;
  readonly questionMinLength: number;
  readonly questionMaxLength: number;
  readonly answerMinLength: number;
  readonly answerMaxLength: number;
}

export const REVIEW_POLICY: ReviewPolicyConfig = {
  requireVerifiedPurchaseForReview: true,
  eligibleOrderStatuses: ['delivered'],
  initialReviewStatus: 'pending',
  initialQuestionStatus: 'pending',
  initialCustomerAnswerStatus: 'pending',
  autoFlagReportThreshold: 3,
  reviewTitleMaxLength: 120,
  reviewDescMinLength: 20,
  reviewDescMaxLength: 2000,
  reviewMaxImages: 5,
  questionMinLength: 10,
  questionMaxLength: 500,
  answerMinLength: 5,
  answerMaxLength: 1500,
};
