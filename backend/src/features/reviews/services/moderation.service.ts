import mongoose from 'mongoose';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import { buildPaginationMeta, type PaginationMeta } from '../../../utils/pagination.util';
import type { IProductReviewDocument } from '../models/product-review.model';
import { ReviewRepository, type PopulatedAuthorRef } from '../repositories/review.repository';
import type {
  AdminProductReviewDto,
  ProductAnswerDto,
  ProductQuestionDto,
  QaModerationAction,
  QaStatus,
  ReviewModerationAction,
  ReviewStatus,
} from '../types/review.types';
import { mapAnswerToDto, mapQuestionToDto } from './question.service';
import { ReviewAggregationService, reviewAggregationService } from './review-aggregation.service';
import { mapReviewToDto } from './review.service';

function mapAdminReviewDto(doc: IProductReviewDocument): AdminProductReviewDto {
  const base = mapReviewToDto(doc, { userId: null });
  const customerRef = doc.customer as unknown as PopulatedAuthorRef | mongoose.Types.ObjectId;
  const customerId =
    customerRef && typeof customerRef === 'object' && '_id' in customerRef
      ? customerRef._id.toString()
      : String(customerRef);
  const customerEmail =
    customerRef && typeof customerRef === 'object' && 'email' in customerRef
      ? (customerRef.email ?? '')
      : '';

  return {
    ...base,
    customerId,
    customerEmail,
    moderation: {
      moderatedBy: doc.moderation?.moderatedBy ? doc.moderation.moderatedBy.toString() : null,
      moderatedAt: doc.moderation?.moderatedAt ? doc.moderation.moderatedAt.toISOString() : null,
      reason: doc.moderation?.reason ?? null,
      previousStatus: doc.moderation?.previousStatus ?? null,
      flaggedAt: doc.moderation?.flaggedAt ? doc.moderation.flaggedAt.toISOString() : null,
    },
  };
}

export class ReviewModerationService {
  constructor(
    private readonly repository: ReviewRepository = new ReviewRepository(),
    private readonly aggregationService: ReviewAggregationService = reviewAggregationService,
  ) {}

  public async listReviewsForModeration(options: {
    readonly page: number;
    readonly limit: number;
    readonly status?: ReviewStatus;
    readonly productId?: string;
    readonly search?: string;
  }): Promise<{
    readonly items: readonly AdminProductReviewDto[];
    readonly pagination: PaginationMeta;
  }> {
    const { items, totalItems } = await this.repository.listAdminReviews(options);
    return {
      items: items.map(mapAdminReviewDto),
      pagination: buildPaginationMeta(options.page, options.limit, totalItems),
    };
  }

  public async getReviewForModeration(reviewId: string): Promise<AdminProductReviewDto> {
    const doc = await this.repository.findReviewById(reviewId);
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Review not found');
    }
    return mapAdminReviewDto(doc);
  }

  public async moderateReview(input: {
    readonly reviewId: string;
    readonly moderatorId: string;
    readonly action: ReviewModerationAction;
    readonly reason: string | null;
  }): Promise<AdminProductReviewDto> {
    const review = await this.repository.findReviewById(input.reviewId);
    if (!review) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Review not found');
    }

    const previousStatus = review.status;
    const productId =
      review.product && typeof review.product === 'object' && '_id' in review.product
        ? (review.product as { _id: mongoose.Types.ObjectId })._id.toString()
        : String(review.product);

    let newStatus: ReviewStatus = previousStatus;

    if (input.action === 'approve' || input.action === 'restore') {
      newStatus = 'approved';
    } else if (input.action === 'reject') {
      newStatus = 'rejected';
    } else if (input.action === 'hide') {
      newStatus = 'hidden';
    } else if (input.action === 'delete') {
      review.isDeleted = true;
      review.deletedAt = new Date();
      newStatus = 'rejected';
    }

    review.status = newStatus;
    review.moderation = {
      moderatedBy: new mongoose.Types.ObjectId(input.moderatorId),
      moderatedAt: new Date(),
      reason: input.reason ?? review.moderation?.reason ?? null,
      previousStatus,
      flaggedAt: review.moderation?.flaggedAt ?? null,
    };

    await this.repository.saveReview(review);
    await this.aggregationService.recalculateProductRating(productId);
    await this.repository.recordAuditLog({
      targetType: 'review',
      targetId: review._id.toString(),
      productId,
      moderatorId: input.moderatorId,
      action: input.action,
      previousStatus,
      newStatus: input.action === 'delete' ? 'deleted' : newStatus,
      reason: input.reason,
    });

    const refreshed = await this.repository.findReviewById(review._id.toString());
    return mapAdminReviewDto(refreshed ?? review);
  }

  public async listQuestionsForModeration(options: {
    readonly page: number;
    readonly limit: number;
    readonly status?: QaStatus;
    readonly productId?: string;
  }): Promise<{
    readonly items: readonly ProductQuestionDto[];
    readonly pagination: PaginationMeta;
  }> {
    const { items, totalItems } = await this.repository.listAdminQuestions(options);
    const answers = await this.repository.listAnswersByQuestionIds(
      items.map((q) => q._id.toString()),
      false,
    );

    const byQuestion = new Map<string, ProductAnswerDto[]>();
    for (const ans of answers) {
      const qId = ans.question.toString();
      const bucket = byQuestion.get(qId) ?? [];
      bucket.push(mapAnswerToDto(ans, null));
      byQuestion.set(qId, bucket);
    }

    return {
      items: items.map((q) => mapQuestionToDto(q, byQuestion.get(q._id.toString()) ?? [], null)),
      pagination: buildPaginationMeta(options.page, options.limit, totalItems),
    };
  }

  public async moderateQuestionOrAnswer(input: {
    readonly questionId: string;
    readonly answerId?: string;
    readonly moderatorId: string;
    readonly action: QaModerationAction;
    readonly reason: string | null;
  }): Promise<ProductQuestionDto | ProductAnswerDto> {
    const nextStatus: QaStatus =
      input.action === 'approve' || input.action === 'restore'
        ? 'approved'
        : input.action === 'reject'
          ? 'rejected'
          : 'hidden';

    if (input.answerId) {
      const answer = await this.repository.findAnswerById(input.answerId);
      if (!answer || answer.question.toString() !== input.questionId) {
        throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Answer not found for this question');
      }

      const previousStatus = answer.status;
      answer.status = nextStatus;
      answer.moderation = {
        moderatedBy: new mongoose.Types.ObjectId(input.moderatorId),
        moderatedAt: new Date(),
        reason: input.reason,
      };
      await this.repository.saveAnswer(answer);
      await this.repository.recordAuditLog({
        targetType: 'answer',
        targetId: answer._id.toString(),
        productId: answer.product.toString(),
        moderatorId: input.moderatorId,
        action: input.action,
        previousStatus,
        newStatus: nextStatus,
        reason: input.reason,
      });

      return mapAnswerToDto(answer, null);
    }

    const question = await this.repository.findQuestionById(input.questionId);
    if (!question) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Question not found');
    }

    const previousStatus = question.status;
    question.status = nextStatus;
    question.moderation = {
      moderatedBy: new mongoose.Types.ObjectId(input.moderatorId),
      moderatedAt: new Date(),
      reason: input.reason,
    };
    await this.repository.saveQuestion(question);
    await this.repository.recordAuditLog({
      targetType: 'question',
      targetId: question._id.toString(),
      productId: question.product.toString(),
      moderatorId: input.moderatorId,
      action: input.action,
      previousStatus,
      newStatus: nextStatus,
      reason: input.reason,
    });

    const answers = await this.repository.listAnswersByQuestionIds(
      [question._id.toString()],
      false,
    );
    return mapQuestionToDto(
      question,
      answers.map((a) => mapAnswerToDto(a, null)),
      null,
    );
  }
}

export const reviewModerationService = new ReviewModerationService();
