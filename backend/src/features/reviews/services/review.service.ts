import mongoose from 'mongoose';
import type { AuthorizedSubject } from '../../../authorization/types/authorization.types';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ProductModel } from '../../../modules/products/models/product.model';
import { validateReviewImageBuffer } from '../../../storage/image-upload.util';
import { localStorageProvider } from '../../../storage/local-storage.provider';
import type { StorageProvider } from '../../../storage/storage-provider.interface';
import { ApiError } from '../../../utils/api-error.util';
import { buildPaginationMeta, type PaginationMeta } from '../../../utils/pagination.util';
import { REVIEW_POLICY } from '../config/review-rules.config';
import type { IProductReviewDocument } from '../models/product-review.model';
import {
  ReviewRepository,
  type PopulatedAuthorRef,
  type PopulatedProductRef,
} from '../repositories/review.repository';
import type {
  ProductRatingSummaryDto,
  ProductReviewDto,
  ProductReviewListData,
  ReviewEligibilityDto,
  ReviewMediaDto,
  ReviewReportReason,
  ReviewSortOption,
} from '../types/review.types';
import {
  PurchaseEligibilityService,
  purchaseEligibilityService,
} from './purchase-eligibility.service';
import { ReviewAggregationService, reviewAggregationService } from './review-aggregation.service';

export interface UploadedReviewFileInput {
  readonly originalname: string;
  readonly mimetype: string;
  readonly buffer: Buffer;
}

export function formatAuthorDisplayName(author: unknown): string {
  if (!author || typeof author !== 'object') {
    return 'Verified Customer';
  }
  const ref = author as PopulatedAuthorRef;
  const first = (ref.firstName ?? '').trim();
  const lastInitial = (ref.lastName ?? '').trim().charAt(0).toUpperCase();
  if (!first) {
    return 'Customer';
  }
  return lastInitial ? `${first} ${lastInitial}.` : first;
}

export function mapReviewToDto(
  doc: IProductReviewDocument,
  viewer: { readonly userId: string | null; readonly votedIds?: Set<string> },
): ProductReviewDto {
  const customerObj = doc.customer as unknown as PopulatedAuthorRef | mongoose.Types.ObjectId;
  const customerId =
    customerObj && typeof customerObj === 'object' && '_id' in customerObj
      ? customerObj._id.toString()
      : String(customerObj);

  const prodObj = doc.product as unknown as PopulatedProductRef | mongoose.Types.ObjectId;
  const isPopulatedProduct = prodObj && typeof prodObj === 'object' && 'name' in prodObj;
  const productId =
    prodObj && typeof prodObj === 'object' && '_id' in prodObj
      ? prodObj._id.toString()
      : String(prodObj);

  const isOwn = viewer.userId !== null && viewer.userId === customerId;
  const canEdit = isOwn && doc.status !== 'rejected';

  return {
    id: doc._id.toString(),
    productId,
    ...(isPopulatedProduct
      ? {
          productName: prodObj.name ?? '',
          productSlug: prodObj.slug ?? '',
          productImage: prodObj.mainImage?.url ?? '',
        }
      : {}),
    authorDisplayName: formatAuthorDisplayName(customerObj),
    isOwnReview: isOwn,
    orderId: doc.order ? doc.order.toString() : null,
    orderItemId: doc.orderItemId ?? null,
    rating: doc.rating,
    title: doc.title,
    description: doc.description,
    images: doc.images.map((img) => ({
      url: img.url,
      storageKey: img.storageKey,
      storageProvider: img.storageProvider,
      mimeType: img.mimeType,
      sizeBytes: img.sizeBytes,
      alt: img.alt,
    })),
    videos: doc.videos ?? [],
    verifiedPurchase: doc.verifiedPurchase,
    status: doc.status,
    helpfulVotesCount: doc.helpfulVotesCount,
    reportCount: doc.reportCount,
    viewerHasVotedHelpful: viewer.votedIds ? viewer.votedIds.has(doc._id.toString()) : false,
    canEdit,
    canDelete: isOwn,
    ...(isOwn && doc.moderation?.reason && doc.status === 'rejected'
      ? { moderationReason: doc.moderation.reason }
      : {}),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export class ReviewService {
  constructor(
    private readonly repository: ReviewRepository = new ReviewRepository(),
    private readonly eligibilityService: PurchaseEligibilityService = purchaseEligibilityService,
    private readonly aggregationService: ReviewAggregationService = reviewAggregationService,
    private readonly storage: StorageProvider = localStorageProvider,
  ) {}

  public async getEligibility(
    customerId: string,
    productId: string,
  ): Promise<ReviewEligibilityDto> {
    await this.requireActiveProduct(productId);
    return this.eligibilityService.checkReviewEligibility(customerId, productId);
  }

  public async submitReview(input: {
    readonly customerId: string;
    readonly productId: string;
    readonly rating: number;
    readonly title: string;
    readonly description: string;
    readonly orderId?: string;
    readonly orderItemId?: string;
    readonly files: readonly UploadedReviewFileInput[];
  }): Promise<ProductReviewDto> {
    await this.requireActiveProduct(input.productId);

    const eligibility = await this.eligibilityService.checkReviewEligibility(
      input.customerId,
      input.productId,
    );

    if (!eligibility.eligible) {
      const status = eligibility.alreadyReviewedAllPurchases
        ? HTTP_STATUS.CONFLICT
        : HTTP_STATUS.FORBIDDEN;
      throw new ApiError(status, eligibility.reason, [
        {
          field: 'eligibility',
          message: eligibility.alreadyReviewedAllPurchases
            ? 'DUPLICATE_REVIEW'
            : 'VERIFIED_PURCHASE_REQUIRED',
        },
      ]);
    }

    let chosenOrderId: string | null = null;
    let chosenOrderItemId: string | null = null;

    if (eligibility.verifiedPurchaser && eligibility.eligibleOrderItems.length > 0) {
      const requestedMatch = input.orderItemId
        ? eligibility.eligibleOrderItems.find(
            (e) =>
              e.orderItemId === input.orderItemId &&
              (!input.orderId || e.orderId === input.orderId),
          )
        : input.orderId
          ? eligibility.eligibleOrderItems.find((e) => e.orderId === input.orderId)
          : eligibility.eligibleOrderItems[0];

      if (!requestedMatch) {
        throw new ApiError(
          HTTP_STATUS.FORBIDDEN,
          'Specified order item is not eligible for reviewing this product.',
        );
      }

      chosenOrderId = requestedMatch.orderId;
      chosenOrderItemId = requestedMatch.orderItemId;
    } else if (!REVIEW_POLICY.requireVerifiedPurchaseForReview) {
      chosenOrderItemId = 'unverified_direct';
    }

    if (chosenOrderItemId) {
      const dup = await this.repository.findActiveReviewForPurchase(
        input.customerId,
        input.productId,
        chosenOrderItemId,
      );
      if (dup) {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          'You have already submitted a review for this purchased item.',
          [{ field: 'review', message: 'DUPLICATE_REVIEW' }],
        );
      }
    }

    if (input.files.length > REVIEW_POLICY.reviewMaxImages) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `Maximum ${REVIEW_POLICY.reviewMaxImages} images allowed per review`,
      );
    }

    const uploadedMedia = await this.validateAndUploadFiles(input.files, input.title);

    try {
      const created = await this.repository.createReview({
        product: new mongoose.Types.ObjectId(input.productId),
        customer: new mongoose.Types.ObjectId(input.customerId),
        order: chosenOrderId ? new mongoose.Types.ObjectId(chosenOrderId) : null,
        orderItemId: chosenOrderItemId,
        rating: input.rating,
        title: input.title,
        description: input.description,
        images: uploadedMedia,
        videos: [],
        verifiedPurchase: eligibility.verifiedPurchaser,
        status: REVIEW_POLICY.initialReviewStatus,
      });

      if (created.status === 'approved') {
        await this.aggregationService.recalculateProductRating(input.productId);
      }

      return mapReviewToDto(created, { userId: input.customerId });
    } catch (error) {
      // Clean up orphaned uploaded files if review persistence fails
      await Promise.all(uploadedMedia.map((m) => this.storage.deleteObject(m.storageKey)));
      if ((error as { code?: number })?.code === 11000) {
        throw new ApiError(HTTP_STATUS.CONFLICT, 'Duplicate review detected for this purchase.', [
          { field: 'review', message: 'DUPLICATE_REVIEW' },
        ]);
      }
      throw error;
    }
  }

  public async listProductReviews(options: {
    readonly productId: string;
    readonly viewerUserId: string | null;
    readonly page: number;
    readonly limit: number;
    readonly sort: ReviewSortOption;
    readonly rating?: number;
    readonly verifiedOnly: boolean;
    readonly withImages: boolean;
  }): Promise<ProductReviewListData> {
    await this.requireActiveProduct(options.productId);

    const [{ items, totalItems }, summary] = await Promise.all([
      this.repository.listApprovedProductReviews({
        productId: options.productId,
        page: options.page,
        limit: options.limit,
        sort: options.sort,
        rating: options.rating,
        verifiedOnly: options.verifiedOnly,
        withImages: options.withImages,
      }),
      this.aggregationService.getProductRatingSummary(options.productId),
    ]);

    const votedIds = options.viewerUserId
      ? await this.repository.findHelpfulVotedReviewIds(
          options.viewerUserId,
          items.map((r) => r._id.toString()),
        )
      : new Set<string>();

    return {
      items: items.map((doc) => mapReviewToDto(doc, { userId: options.viewerUserId, votedIds })),
      pagination: buildPaginationMeta(options.page, options.limit, totalItems),
      summary,
    };
  }

  public async getSummary(productId: string): Promise<ProductRatingSummaryDto> {
    await this.requireActiveProduct(productId);
    return this.aggregationService.getProductRatingSummary(productId);
  }

  public async listMyReviews(
    customerId: string,
    page: number,
    limit: number,
  ): Promise<{ readonly items: readonly ProductReviewDto[]; readonly pagination: PaginationMeta }> {
    const { items, totalItems } = await this.repository.listCustomerReviews(
      customerId,
      page,
      limit,
    );
    return {
      items: items.map((doc) => mapReviewToDto(doc, { userId: customerId })),
      pagination: buildPaginationMeta(page, limit, totalItems),
    };
  }

  public async getReviewById(
    reviewId: string,
    viewer: AuthorizedSubject | null,
  ): Promise<ProductReviewDto> {
    const review = await this.repository.findReviewById(reviewId);
    if (!review) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Review not found');
    }

    const ownerId = this.extractCustomerId(review);
    const isOwner = viewer?.id === ownerId;
    const isModerator = Boolean(
      viewer &&
      (viewer.permissions.includes('reviews:read') ||
        viewer.permissions.includes('reviews:moderate')),
    );

    if (review.status !== 'approved' && !isOwner && !isModerator) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Review not found');
    }

    const votedIds = viewer
      ? await this.repository.findHelpfulVotedReviewIds(viewer.id, [review._id.toString()])
      : new Set<string>();

    return mapReviewToDto(review, { userId: viewer?.id ?? null, votedIds });
  }

  public async updateOwnReview(input: {
    readonly customerId: string;
    readonly reviewId: string;
    readonly rating?: number;
    readonly title?: string;
    readonly description?: string;
    readonly retainImageKeys?: readonly string[];
    readonly newFiles: readonly UploadedReviewFileInput[];
  }): Promise<ProductReviewDto> {
    const review = await this.repository.findReviewById(input.reviewId);
    if (!review || this.extractCustomerId(review) !== input.customerId) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Review not found');
    }

    if (review.status === 'rejected') {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        'Rejected reviews cannot be edited. Please contact support or delete the review.',
      );
    }

    const retainedSet = input.retainImageKeys ? new Set(input.retainImageKeys) : null;
    const keptImages = retainedSet
      ? review.images.filter((img) => retainedSet.has(img.storageKey))
      : review.images;
    const removedImages = retainedSet
      ? review.images.filter((img) => !retainedSet.has(img.storageKey))
      : [];

    if (keptImages.length + input.newFiles.length > REVIEW_POLICY.reviewMaxImages) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `Total images per review cannot exceed ${REVIEW_POLICY.reviewMaxImages}`,
      );
    }

    const nextTitle = input.title ?? review.title;
    const uploadedNew = await this.validateAndUploadFiles(input.newFiles, nextTitle);

    try {
      if (input.rating !== undefined) {
        review.rating = input.rating;
      }
      if (input.title !== undefined) {
        review.title = input.title;
      }
      if (input.description !== undefined) {
        review.description = input.description;
      }
      review.images = [...keptImages, ...uploadedNew];

      await this.repository.saveReview(review);
      await Promise.all(removedImages.map((img) => this.storage.deleteObject(img.storageKey)));

      if (review.status === 'approved') {
        await this.aggregationService.recalculateProductRating(this.extractProductId(review));
      }

      const refreshed = await this.repository.findReviewById(review._id.toString());
      return mapReviewToDto(refreshed ?? review, { userId: input.customerId });
    } catch (error) {
      await Promise.all(uploadedNew.map((img) => this.storage.deleteObject(img.storageKey)));
      throw error;
    }
  }

  public async deleteOwnReview(customerId: string, reviewId: string): Promise<void> {
    const review = await this.repository.findReviewById(reviewId);
    if (!review || this.extractCustomerId(review) !== customerId) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Review not found');
    }

    const wasApproved = review.status === 'approved';
    const productId = this.extractProductId(review);

    review.isDeleted = true;
    review.deletedAt = new Date();
    await this.repository.saveReview(review);

    await Promise.all(review.images.map((img) => this.storage.deleteObject(img.storageKey)));

    if (wasApproved) {
      await this.aggregationService.recalculateProductRating(productId);
    }
  }

  public async voteHelpful(customerId: string, reviewId: string): Promise<ProductReviewDto> {
    const review = await this.repository.findReviewById(reviewId);
    if (!review || review.status !== 'approved') {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Approved review not found');
    }

    if (this.extractCustomerId(review) === customerId) {
      throw new ApiError(HTTP_STATUS.CONFLICT, 'Customers cannot vote on their own review.', [
        { field: 'reviewId', message: 'SELF_VOTE_FORBIDDEN' },
      ]);
    }

    const inserted = await this.repository.insertHelpfulVote(reviewId, customerId);
    if (!inserted) {
      throw new ApiError(HTTP_STATUS.CONFLICT, 'You have already marked this review as helpful.', [
        { field: 'reviewId', message: 'DUPLICATE_HELPFUL_VOTE' },
      ]);
    }

    const refreshed = await this.repository.findReviewById(reviewId);
    const votedIds = new Set([reviewId]);
    return mapReviewToDto(refreshed ?? review, { userId: customerId, votedIds });
  }

  public async removeHelpfulVote(customerId: string, reviewId: string): Promise<ProductReviewDto> {
    const review = await this.repository.findReviewById(reviewId);
    if (!review || review.status !== 'approved') {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Approved review not found');
    }

    await this.repository.deleteHelpfulVote(reviewId, customerId);
    const refreshed = await this.repository.findReviewById(reviewId);
    return mapReviewToDto(refreshed ?? review, { userId: customerId, votedIds: new Set() });
  }

  public async reportReview(input: {
    readonly customerId: string;
    readonly reviewId: string;
    readonly reason: ReviewReportReason;
    readonly details: string | null;
  }): Promise<{
    readonly reported: boolean;
    readonly reportCount: number;
    readonly autoFlagged: boolean;
  }> {
    const review = await this.repository.findReviewById(input.reviewId);
    if (!review || (review.status !== 'approved' && review.status !== 'flagged')) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Review not found');
    }

    if (this.extractCustomerId(review) === input.customerId) {
      throw new ApiError(HTTP_STATUS.CONFLICT, 'You cannot report your own review.');
    }

    const { created, reportCount } = await this.repository.insertReport({
      reviewId: input.reviewId,
      reporterId: input.customerId,
      reason: input.reason,
      details: input.details,
    });

    if (!created) {
      throw new ApiError(HTTP_STATUS.CONFLICT, 'You have already reported this review.', [
        { field: 'reviewId', message: 'DUPLICATE_REPORT' },
      ]);
    }

    let autoFlagged = false;
    if (reportCount >= REVIEW_POLICY.autoFlagReportThreshold && review.status === 'approved') {
      const previousStatus = review.status;
      review.status = 'flagged';
      review.moderation = {
        moderatedBy: null,
        moderatedAt: new Date(),
        reason: `Automatically flagged after reaching ${reportCount} customer report(s).`,
        previousStatus,
        flaggedAt: new Date(),
      };
      await this.repository.saveReview(review);
      await this.aggregationService.recalculateProductRating(this.extractProductId(review));
      await this.repository.recordAuditLog({
        targetType: 'review',
        targetId: review._id.toString(),
        productId: this.extractProductId(review),
        moderatorId: null,
        action: 'auto_flag',
        previousStatus,
        newStatus: 'flagged',
        reason: review.moderation.reason,
      });
      autoFlagged = true;
    }

    return { reported: true, reportCount, autoFlagged };
  }

  private async validateAndUploadFiles(
    files: readonly UploadedReviewFileInput[],
    title: string,
  ): Promise<ReviewMediaDto[]> {
    const validated = files.map((file) =>
      validateReviewImageBuffer({
        originalName: file.originalname,
        declaredMimeType: file.mimetype,
        buffer: file.buffer,
      }),
    );

    const saved: ReviewMediaDto[] = [];
    try {
      for (const item of validated) {
        const stored = await this.storage.saveReviewMedia(item);
        saved.push({
          url: stored.publicUrl,
          storageKey: stored.storageKey,
          storageProvider: stored.storageProvider,
          mimeType: stored.mimeType,
          sizeBytes: stored.sizeBytes,
          alt: title ? `${title} review photo` : 'Customer review photo',
        });
      }
      return saved;
    } catch (err) {
      await Promise.all(saved.map((m) => this.storage.deleteObject(m.storageKey)));
      throw err;
    }
  }

  private async requireActiveProduct(productId: string): Promise<void> {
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
  }

  private extractCustomerId(doc: IProductReviewDocument): string {
    const ref = doc.customer as unknown as PopulatedAuthorRef | mongoose.Types.ObjectId;
    return ref && typeof ref === 'object' && '_id' in ref ? ref._id.toString() : String(ref);
  }

  private extractProductId(doc: IProductReviewDocument): string {
    const ref = doc.product as unknown as PopulatedProductRef | mongoose.Types.ObjectId;
    return ref && typeof ref === 'object' && '_id' in ref ? ref._id.toString() : String(ref);
  }
}

export const reviewService = new ReviewService();
