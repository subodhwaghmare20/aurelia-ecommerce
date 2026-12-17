import mongoose from 'mongoose';
import type { AuthorizedSubject } from '../../../authorization/types/authorization.types';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ProductModel } from '../../../modules/products/models/product.model';
import { ApiError } from '../../../utils/api-error.util';
import { buildPaginationMeta } from '../../../utils/pagination.util';
import { REVIEW_POLICY } from '../config/review-rules.config';
import type { IProductAnswerDocument } from '../models/product-answer.model';
import type { IProductQuestionDocument } from '../models/product-question.model';
import { ReviewRepository, type PopulatedAuthorRef } from '../repositories/review.repository';
import type {
  AnswerAuthorType,
  ProductAnswerDto,
  ProductQuestionDto,
  ProductQuestionListData,
} from '../types/review.types';
import {
  PurchaseEligibilityService,
  purchaseEligibilityService,
} from './purchase-eligibility.service';
import { formatAuthorDisplayName } from './review.service';

export function mapAnswerToDto(
  doc: IProductAnswerDocument,
  viewerUserId: string | null,
): ProductAnswerDto {
  const authorRef = doc.author as unknown as PopulatedAuthorRef | mongoose.Types.ObjectId;
  const authorId =
    authorRef && typeof authorRef === 'object' && '_id' in authorRef
      ? authorRef._id.toString()
      : String(authorRef);

  const label =
    doc.authorType === 'admin'
      ? 'Store Admin'
      : doc.authorType === 'support'
        ? 'Customer Support'
        : formatAuthorDisplayName(authorRef);

  return {
    id: doc._id.toString(),
    questionId: doc.question.toString(),
    productId: doc.product.toString(),
    authorDisplayName: label,
    authorType: doc.authorType,
    isOwnAnswer: viewerUserId !== null && viewerUserId === authorId,
    answerText: doc.answerText,
    status: doc.status,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export function mapQuestionToDto(
  doc: IProductQuestionDocument,
  answers: readonly ProductAnswerDto[],
  viewerUserId: string | null,
): ProductQuestionDto {
  const custRef = doc.customer as unknown as PopulatedAuthorRef | mongoose.Types.ObjectId;
  const customerId =
    custRef && typeof custRef === 'object' && '_id' in custRef
      ? custRef._id.toString()
      : String(custRef);

  return {
    id: doc._id.toString(),
    productId: doc.product.toString(),
    authorDisplayName: formatAuthorDisplayName(custRef),
    isOwnQuestion: viewerUserId !== null && viewerUserId === customerId,
    questionText: doc.questionText,
    status: doc.status,
    answers,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export class QuestionService {
  constructor(
    private readonly repository: ReviewRepository = new ReviewRepository(),
    private readonly eligibilityService: PurchaseEligibilityService = purchaseEligibilityService,
  ) {}

  public async submitQuestion(
    customerId: string,
    productId: string,
    questionText: string,
  ): Promise<ProductQuestionDto> {
    if (!mongoose.isValidObjectId(productId)) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid product identifier');
    }

    const exists = await ProductModel.exists({
      _id: new mongoose.Types.ObjectId(productId),
      publicationStatus: 'published',
      status: { $ne: 'archived' },
    }).exec();
    if (!exists) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Product not found');
    }

    const created = await this.repository.createQuestion({
      product: new mongoose.Types.ObjectId(productId),
      customer: new mongoose.Types.ObjectId(customerId),
      questionText,
      status: REVIEW_POLICY.initialQuestionStatus,
    });

    return mapQuestionToDto(created, [], customerId);
  }

  public async listApprovedProductQuestions(input: {
    readonly productId: string;
    readonly viewerUserId: string | null;
    readonly page: number;
    readonly limit: number;
  }): Promise<ProductQuestionListData> {
    if (!mongoose.isValidObjectId(input.productId)) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid product identifier');
    }

    const { items, totalItems } = await this.repository.listApprovedProductQuestions(
      input.productId,
      input.page,
      input.limit,
    );

    const questionIds = items.map((q) => q._id.toString());
    const answers = await this.repository.listAnswersByQuestionIds(questionIds, true);

    const answersByQuestion = new Map<string, ProductAnswerDto[]>();
    for (const ans of answers) {
      const qId = ans.question.toString();
      const bucket = answersByQuestion.get(qId) ?? [];
      bucket.push(mapAnswerToDto(ans, input.viewerUserId));
      answersByQuestion.set(qId, bucket);
    }

    return {
      items: items.map((q) =>
        mapQuestionToDto(q, answersByQuestion.get(q._id.toString()) ?? [], input.viewerUserId),
      ),
      pagination: buildPaginationMeta(input.page, input.limit, totalItems),
    };
  }

  public async submitAnswer(input: {
    readonly actor: AuthorizedSubject;
    readonly questionId: string;
    readonly answerText: string;
  }): Promise<ProductAnswerDto> {
    const question = await this.repository.findQuestionById(input.questionId);
    if (!question || question.status !== 'approved') {
      throw new ApiError(
        HTTP_STATUS.NOT_FOUND,
        'Approved product question not found for answering.',
      );
    }

    const productId = question.product.toString();
    const authorType = await this.resolveAuthorType(input.actor, productId);
    const isStaff = authorType === 'admin' || authorType === 'support';

    const created = await this.repository.createAnswer({
      question: question._id,
      product: question.product,
      author: new mongoose.Types.ObjectId(input.actor.id),
      answerText: input.answerText,
      authorType,
      status: isStaff ? 'approved' : REVIEW_POLICY.initialCustomerAnswerStatus,
    });

    return mapAnswerToDto(created, input.actor.id);
  }

  public async updateOwnQuestion(
    actorId: string,
    questionId: string,
    questionText: string,
  ): Promise<ProductQuestionDto> {
    const question = await this.repository.findQuestionById(questionId);
    if (!question || this.extractAuthorId(question.customer) !== actorId) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Question not found');
    }

    if (question.status === 'rejected') {
      throw new ApiError(HTTP_STATUS.CONFLICT, 'Rejected questions cannot be edited');
    }

    question.questionText = questionText;
    await this.repository.saveQuestion(question);

    const answers = await this.repository.listAnswersByQuestionIds([questionId], true);
    return mapQuestionToDto(
      question,
      answers.map((a) => mapAnswerToDto(a, actorId)),
      actorId,
    );
  }

  public async deleteOwnQuestion(actorId: string, questionId: string): Promise<void> {
    const question = await this.repository.findQuestionById(questionId);
    if (!question || this.extractAuthorId(question.customer) !== actorId) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Question not found');
    }

    question.isDeleted = true;
    question.deletedAt = new Date();
    await this.repository.saveQuestion(question);
  }

  private async resolveAuthorType(
    actor: AuthorizedSubject,
    productId: string,
  ): Promise<AnswerAuthorType> {
    if (actor.roles.includes('super_admin') || actor.roles.includes('admin')) {
      return 'admin';
    }
    if (actor.roles.includes('support') || actor.permissions.includes('support:manage')) {
      return 'support';
    }
    const purchases = await this.eligibilityService.findDeliveredPurchasesForProduct(
      actor.id,
      productId,
    );
    return purchases.length > 0 ? 'verified_purchaser' : 'customer';
  }

  private extractAuthorId(ref: unknown): string {
    if (ref && typeof ref === 'object' && '_id' in ref) {
      return (ref as PopulatedAuthorRef)._id.toString();
    }
    return String(ref);
  }
}

export const questionService = new QuestionService();
