import mongoose, { type SortOrder, type Types } from 'mongoose';
import {
  ModerationAuditLogModel,
  type ModerationAuditAction,
  type ModerationTargetType,
} from '../models/moderation-audit-log.model';
import { ProductAnswerModel, type IProductAnswerDocument } from '../models/product-answer.model';
import {
  ProductQuestionModel,
  type IProductQuestionDocument,
} from '../models/product-question.model';
import { ProductReviewModel, type IProductReviewDocument } from '../models/product-review.model';
import { ReviewHelpfulVoteModel } from '../models/review-helpful-vote.model';
import { ReviewReportModel } from '../models/review-report.model';
import type {
  ProductRatingSummaryDto,
  QaStatus,
  ReviewReportReason,
  ReviewSortOption,
  ReviewStatus,
} from '../types/review.types';

export interface PopulatedAuthorRef {
  _id: Types.ObjectId;
  firstName?: string;
  lastName?: string;
  email?: string;
}

export interface PopulatedProductRef {
  _id: Types.ObjectId;
  name?: string;
  slug?: string;
  mainImage?: { url?: string };
}

interface AggregationRatingRow {
  _id: number;
  count: number;
  verifiedCount: number;
}

export class ReviewRepository {
  public async findReviewById(reviewId: string): Promise<IProductReviewDocument | null> {
    if (!mongoose.isValidObjectId(reviewId)) {
      return null;
    }
    return ProductReviewModel.findOne({
      _id: new mongoose.Types.ObjectId(reviewId),
      isDeleted: false,
    })
      .populate('customer', 'firstName lastName email')
      .populate('product', 'name slug mainImage')
      .exec();
  }

  public async findActiveReviewForPurchase(
    customerId: string,
    productId: string,
    orderItemId: string,
  ): Promise<IProductReviewDocument | null> {
    return ProductReviewModel.findOne({
      customer: new mongoose.Types.ObjectId(customerId),
      product: new mongoose.Types.ObjectId(productId),
      orderItemId,
      isDeleted: false,
    }).exec();
  }

  public async findCustomerReviewsForProduct(
    customerId: string,
    productId: string,
  ): Promise<IProductReviewDocument[]> {
    return ProductReviewModel.find({
      customer: new mongoose.Types.ObjectId(customerId),
      product: new mongoose.Types.ObjectId(productId),
      isDeleted: false,
    }).exec();
  }

  public async createReview(payload: Record<string, unknown>): Promise<IProductReviewDocument> {
    const created = await ProductReviewModel.create(payload);
    return (await this.findReviewById(created._id.toString())) ?? created;
  }

  public async saveReview(doc: IProductReviewDocument): Promise<IProductReviewDocument> {
    return doc.save();
  }

  public async listApprovedProductReviews(options: {
    readonly productId: string;
    readonly page: number;
    readonly limit: number;
    readonly sort: ReviewSortOption;
    readonly rating?: number;
    readonly verifiedOnly: boolean;
    readonly withImages: boolean;
  }): Promise<{ readonly items: IProductReviewDocument[]; readonly totalItems: number }> {
    const filter: Record<string, unknown> = {
      product: new mongoose.Types.ObjectId(options.productId),
      status: 'approved',
      isDeleted: false,
    };

    if (options.rating !== undefined) {
      filter['rating'] = options.rating;
    }
    if (options.verifiedOnly) {
      filter['verifiedPurchase'] = true;
    }
    if (options.withImages) {
      filter['images.0'] = { $exists: true };
    }

    const sortMap: Readonly<Record<ReviewSortOption, Record<string, SortOrder>>> = {
      recent: { createdAt: -1 },
      oldest: { createdAt: 1 },
      highest: { rating: -1, createdAt: -1 },
      lowest: { rating: 1, createdAt: -1 },
      helpful: { helpfulVotesCount: -1, createdAt: -1 },
    };

    const skip = (options.page - 1) * options.limit;

    const [items, totalItems] = await Promise.all([
      ProductReviewModel.find(filter)
        .sort(sortMap[options.sort])
        .skip(skip)
        .limit(options.limit)
        .populate('customer', 'firstName lastName')
        .exec(),
      ProductReviewModel.countDocuments(filter).exec(),
    ]);

    return { items, totalItems };
  }

  public async listCustomerReviews(
    customerId: string,
    page: number,
    limit: number,
  ): Promise<{ readonly items: IProductReviewDocument[]; readonly totalItems: number }> {
    const filter = {
      customer: new mongoose.Types.ObjectId(customerId),
      isDeleted: false,
    };
    const skip = (page - 1) * limit;

    const [items, totalItems] = await Promise.all([
      ProductReviewModel.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('customer', 'firstName lastName')
        .populate('product', 'name slug mainImage')
        .exec(),
      ProductReviewModel.countDocuments(filter).exec(),
    ]);

    return { items, totalItems };
  }

  public async listAdminReviews(options: {
    readonly page: number;
    readonly limit: number;
    readonly status?: ReviewStatus;
    readonly productId?: string;
    readonly search?: string;
  }): Promise<{ readonly items: IProductReviewDocument[]; readonly totalItems: number }> {
    const filter: Record<string, unknown> = { isDeleted: false };
    if (options.status) {
      filter['status'] = options.status;
    }
    if (options.productId) {
      filter['product'] = new mongoose.Types.ObjectId(options.productId);
    }
    if (options.search) {
      const escaped = options.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter['$or'] = [
        { title: { $regex: escaped, $options: 'i' } },
        { description: { $regex: escaped, $options: 'i' } },
      ];
    }

    const skip = (options.page - 1) * options.limit;
    const [items, totalItems] = await Promise.all([
      ProductReviewModel.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(options.limit)
        .populate('customer', 'firstName lastName email')
        .populate('product', 'name slug mainImage')
        .exec(),
      ProductReviewModel.countDocuments(filter).exec(),
    ]);

    return { items, totalItems };
  }

  public async aggregateRatingSummary(productId: string): Promise<ProductRatingSummaryDto> {
    if (!mongoose.isValidObjectId(productId)) {
      return {
        productId,
        averageRating: 0,
        totalReviews: 0,
        verifiedReviewsCount: 0,
        distribution: { '5': 0, '4': 0, '3': 0, '2': 0, '1': 0 },
        percentages: { '5': 0, '4': 0, '3': 0, '2': 0, '1': 0 },
      };
    }

    const rows = await ProductReviewModel.aggregate<AggregationRatingRow>([
      {
        $match: {
          product: new mongoose.Types.ObjectId(productId),
          status: 'approved',
          isDeleted: false,
        },
      },
      {
        $group: {
          _id: '$rating',
          count: { $sum: 1 },
          verifiedCount: {
            $sum: { $cond: [{ $eq: ['$verifiedPurchase', true] }, 1, 0] },
          },
        },
      },
    ]).exec();

    const dist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let totalReviews = 0;
    let verifiedReviewsCount = 0;
    let weightedSum = 0;

    for (const row of rows) {
      const star = row._id;
      if (star >= 1 && star <= 5) {
        dist[star as 1 | 2 | 3 | 4 | 5] = row.count;
        totalReviews += row.count;
        verifiedReviewsCount += row.verifiedCount;
        weightedSum += star * row.count;
      }
    }

    const averageRating = totalReviews > 0 ? Math.round((weightedSum / totalReviews) * 10) / 10 : 0;

    const pct = (count: number): number =>
      totalReviews > 0 ? Math.round((count / totalReviews) * 100) : 0;

    return {
      productId,
      averageRating,
      totalReviews,
      verifiedReviewsCount,
      distribution: {
        '5': dist[5],
        '4': dist[4],
        '3': dist[3],
        '2': dist[2],
        '1': dist[1],
      },
      percentages: {
        '5': pct(dist[5]),
        '4': pct(dist[4]),
        '3': pct(dist[3]),
        '2': pct(dist[2]),
        '1': pct(dist[1]),
      },
    };
  }

  public async findHelpfulVotedReviewIds(
    customerId: string,
    reviewIds: readonly string[],
  ): Promise<Set<string>> {
    if (!mongoose.isValidObjectId(customerId) || reviewIds.length === 0) {
      return new Set();
    }
    const docs = await ReviewHelpfulVoteModel.find(
      {
        customer: new mongoose.Types.ObjectId(customerId),
        review: { $in: reviewIds.map((id) => new mongoose.Types.ObjectId(id)) },
      },
      'review',
    )
      .lean()
      .exec();

    return new Set(docs.map((d) => d.review.toString()));
  }

  public async insertHelpfulVote(reviewId: string, customerId: string): Promise<boolean> {
    try {
      await ReviewHelpfulVoteModel.create({
        review: new mongoose.Types.ObjectId(reviewId),
        customer: new mongoose.Types.ObjectId(customerId),
      });
      await this.syncHelpfulVotesCount(reviewId);
      return true;
    } catch (err) {
      if ((err as { code?: number })?.code === 11000) {
        return false;
      }
      throw err;
    }
  }

  public async deleteHelpfulVote(reviewId: string, customerId: string): Promise<boolean> {
    const res = await ReviewHelpfulVoteModel.deleteOne({
      review: new mongoose.Types.ObjectId(reviewId),
      customer: new mongoose.Types.ObjectId(customerId),
    }).exec();
    await this.syncHelpfulVotesCount(reviewId);
    return (res.deletedCount ?? 0) > 0;
  }

  private async syncHelpfulVotesCount(reviewId: string): Promise<void> {
    const count = await ReviewHelpfulVoteModel.countDocuments({
      review: new mongoose.Types.ObjectId(reviewId),
    }).exec();
    await ProductReviewModel.updateOne(
      { _id: new mongoose.Types.ObjectId(reviewId) },
      { $set: { helpfulVotesCount: count } },
    ).exec();
  }

  public async insertReport(input: {
    readonly reviewId: string;
    readonly reporterId: string;
    readonly reason: ReviewReportReason;
    readonly details: string | null;
  }): Promise<{ readonly created: boolean; readonly reportCount: number }> {
    try {
      await ReviewReportModel.create({
        review: new mongoose.Types.ObjectId(input.reviewId),
        reporter: new mongoose.Types.ObjectId(input.reporterId),
        reason: input.reason,
        details: input.details,
      });
    } catch (err) {
      if ((err as { code?: number })?.code === 11000) {
        const count = await ReviewReportModel.countDocuments({
          review: new mongoose.Types.ObjectId(input.reviewId),
        }).exec();
        return { created: false, reportCount: count };
      }
      throw err;
    }

    const reportCount = await ReviewReportModel.countDocuments({
      review: new mongoose.Types.ObjectId(input.reviewId),
    }).exec();
    await ProductReviewModel.updateOne(
      { _id: new mongoose.Types.ObjectId(input.reviewId) },
      { $set: { reportCount } },
    ).exec();

    return { created: true, reportCount };
  }

  // Questions & Answers
  public async createQuestion(payload: Record<string, unknown>): Promise<IProductQuestionDocument> {
    const created = await ProductQuestionModel.create(payload);
    return (await this.findQuestionById(created._id.toString())) ?? created;
  }

  public async findQuestionById(questionId: string): Promise<IProductQuestionDocument | null> {
    if (!mongoose.isValidObjectId(questionId)) {
      return null;
    }
    return ProductQuestionModel.findOne({
      _id: new mongoose.Types.ObjectId(questionId),
      isDeleted: false,
    })
      .populate('customer', 'firstName lastName')
      .exec();
  }

  public async saveQuestion(doc: IProductQuestionDocument): Promise<IProductQuestionDocument> {
    return doc.save();
  }

  public async listApprovedProductQuestions(
    productId: string,
    page: number,
    limit: number,
  ): Promise<{ readonly items: IProductQuestionDocument[]; readonly totalItems: number }> {
    const filter: Record<string, unknown> = {
      product: new mongoose.Types.ObjectId(productId),
      status: 'approved',
      isDeleted: false,
    };
    const skip = (page - 1) * limit;

    const [items, totalItems] = await Promise.all([
      ProductQuestionModel.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('customer', 'firstName lastName')
        .exec(),
      ProductQuestionModel.countDocuments(filter).exec(),
    ]);

    return { items, totalItems };
  }

  public async listAdminQuestions(options: {
    readonly page: number;
    readonly limit: number;
    readonly status?: QaStatus;
    readonly productId?: string;
  }): Promise<{ readonly items: IProductQuestionDocument[]; readonly totalItems: number }> {
    const filter: Record<string, unknown> = { isDeleted: false };
    if (options.status) {
      filter['status'] = options.status;
    }
    if (options.productId) {
      filter['product'] = new mongoose.Types.ObjectId(options.productId);
    }

    const skip = (options.page - 1) * options.limit;
    const [items, totalItems] = await Promise.all([
      ProductQuestionModel.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(options.limit)
        .populate('customer', 'firstName lastName email')
        .exec(),
      ProductQuestionModel.countDocuments(filter).exec(),
    ]);

    return { items, totalItems };
  }

  public async createAnswer(payload: Record<string, unknown>): Promise<IProductAnswerDocument> {
    const created = await ProductAnswerModel.create(payload);
    return (await this.findAnswerById(created._id.toString())) ?? created;
  }

  public async findAnswerById(answerId: string): Promise<IProductAnswerDocument | null> {
    if (!mongoose.isValidObjectId(answerId)) {
      return null;
    }
    return ProductAnswerModel.findOne({
      _id: new mongoose.Types.ObjectId(answerId),
      isDeleted: false,
    })
      .populate('author', 'firstName lastName')
      .exec();
  }

  public async saveAnswer(doc: IProductAnswerDocument): Promise<IProductAnswerDocument> {
    return doc.save();
  }

  public async listAnswersByQuestionIds(
    questionIds: readonly string[],
    approvedOnly: boolean,
  ): Promise<IProductAnswerDocument[]> {
    if (questionIds.length === 0) {
      return [];
    }
    const filter: Record<string, unknown> = {
      question: { $in: questionIds.map((id) => new mongoose.Types.ObjectId(id)) },
      isDeleted: false,
    };
    if (approvedOnly) {
      filter['status'] = 'approved';
    }
    return ProductAnswerModel.find(filter)
      .sort({ createdAt: 1 })
      .populate('author', 'firstName lastName')
      .exec();
  }

  public async recordAuditLog(input: {
    readonly targetType: ModerationTargetType;
    readonly targetId: string;
    readonly productId: string | null;
    readonly moderatorId: string | null;
    readonly action: ModerationAuditAction;
    readonly previousStatus: string | null;
    readonly newStatus: string;
    readonly reason: string | null;
  }): Promise<void> {
    await ModerationAuditLogModel.create({
      targetType: input.targetType,
      targetId: new mongoose.Types.ObjectId(input.targetId),
      productId: input.productId ? new mongoose.Types.ObjectId(input.productId) : null,
      moderator:
        input.moderatorId && mongoose.isValidObjectId(input.moderatorId)
          ? new mongoose.Types.ObjectId(input.moderatorId)
          : null,
      action: input.action,
      previousStatus: input.previousStatus,
      newStatus: input.newStatus,
      reason: input.reason,
    });
  }
}

export const reviewRepository = new ReviewRepository();
