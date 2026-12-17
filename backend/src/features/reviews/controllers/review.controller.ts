import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import type { AuthenticatedRequest } from '../../../middlewares/auth.middleware';
import { REVIEW_IMAGE_MAX_BYTES, REVIEW_MAX_IMAGES } from '../../../storage/image-upload.util';
import { ApiError } from '../../../utils/api-error.util';
import { sendSuccessResponse } from '../../../utils/api-response.util';
import { parsePaginationParams } from '../../../utils/pagination.util';
import { reviewModerationService } from '../services/moderation.service';
import { questionService } from '../services/question.service';
import { reviewService, type UploadedReviewFileInput } from '../services/review.service';
import {
  parseAdminQuestionListQuery,
  parseAdminReviewListQuery,
  parseAnswerBody,
  parseCreateReviewBody,
  parseListReviewsQuery,
  parseModerateQuestionBody,
  parseModerateReviewBody,
  parseObjectIdParam,
  parseQuestionBody,
  parseReportReviewBody,
  parseUpdateReviewBody,
} from '../validators/review.validator';

const reviewUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: REVIEW_IMAGE_MAX_BYTES,
    files: REVIEW_MAX_IMAGES,
  },
}).array('images', REVIEW_MAX_IMAGES);

export function handleReviewImagesUpload(req: Request, res: Response, next: NextFunction): void {
  const contentType = (req.headers['content-type'] ?? '').toLowerCase();
  if (!contentType.includes('multipart/form-data')) {
    next();
    return;
  }

  reviewUpload(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        next(
          new ApiError(
            HTTP_STATUS.BAD_REQUEST,
            `Each review image must not exceed ${REVIEW_IMAGE_MAX_BYTES / (1024 * 1024)} MB`,
          ),
        );
        return;
      }
      if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
        next(
          new ApiError(
            HTTP_STATUS.BAD_REQUEST,
            `Maximum ${REVIEW_MAX_IMAGES} images allowed per review`,
          ),
        );
        return;
      }
      next(new ApiError(HTTP_STATUS.BAD_REQUEST, `Upload error: ${err.message}`));
      return;
    }
    next(err);
  });
}

function extractUploadedFiles(req: Request): readonly UploadedReviewFileInput[] {
  const files = (req as Request & { files?: Express.Multer.File[] }).files;
  if (!Array.isArray(files)) {
    return [];
  }
  return files.map((f) => ({
    originalname: f.originalname,
    mimetype: f.mimetype,
    buffer: f.buffer,
  }));
}

export class ReviewController {
  public readonly getEligibility = async (
    req: AuthenticatedRequest,
    res: Response,
  ): Promise<void> => {
    const auth = req.auth;
    if (!auth) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    }
    const productId = parseObjectIdParam(req.params['productId'], 'productId');
    const eligibility = await reviewService.getEligibility(auth.user.id, productId);
    sendSuccessResponse(res, { eligibility }, 'Review eligibility evaluated successfully');
  };

  public readonly submitReview = async (
    req: AuthenticatedRequest,
    res: Response,
  ): Promise<void> => {
    const auth = req.auth;
    if (!auth) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    }

    const productId = parseObjectIdParam(req.params['productId'], 'productId');
    const parsed = parseCreateReviewBody(req.body ?? {});
    const files = extractUploadedFiles(req);

    const review = await reviewService.submitReview({
      customerId: auth.user.id,
      productId,
      rating: parsed.rating,
      title: parsed.title,
      description: parsed.description,
      orderId: parsed.orderId,
      orderItemId: parsed.orderItemId,
      files,
    });

    sendSuccessResponse(
      res,
      { review },
      review.status === 'approved'
        ? 'Review published successfully'
        : 'Review submitted and awaiting moderation',
      HTTP_STATUS.CREATED,
    );
  };

  public readonly listProductReviews = async (
    req: AuthenticatedRequest,
    res: Response,
  ): Promise<void> => {
    const productId = parseObjectIdParam(req.params['productId'], 'productId');
    const query = parseListReviewsQuery(req.query);
    const data = await reviewService.listProductReviews({
      productId,
      viewerUserId: req.auth?.user.id ?? null,
      page: query.page,
      limit: query.limit,
      sort: query.sort,
      rating: query.rating,
      verifiedOnly: query.verifiedOnly,
      withImages: query.withImages,
    });

    sendSuccessResponse(res, data, 'Product reviews retrieved successfully');
  };

  public readonly getProductRatingSummary = async (req: Request, res: Response): Promise<void> => {
    const productId = parseObjectIdParam(req.params['productId'], 'productId');
    const summary = await reviewService.getSummary(productId);
    sendSuccessResponse(res, summary, 'Product rating summary retrieved successfully');
  };

  public readonly listMyReviews = async (
    req: AuthenticatedRequest,
    res: Response,
  ): Promise<void> => {
    const auth = req.auth;
    if (!auth) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    }
    const { page, limit } = parsePaginationParams(
      typeof req.query['page'] === 'string' ? req.query['page'] : undefined,
      typeof req.query['limit'] === 'string' ? req.query['limit'] : undefined,
    );
    const data = await reviewService.listMyReviews(auth.user.id, page, Math.min(25, limit));
    sendSuccessResponse(res, data, 'Customer reviews retrieved successfully');
  };

  public readonly getReviewById = async (
    req: AuthenticatedRequest,
    res: Response,
  ): Promise<void> => {
    const reviewId = parseObjectIdParam(req.params['reviewId'], 'reviewId');
    const viewer = req.auth ? req.auth.user : null;
    const review = await reviewService.getReviewById(reviewId, viewer);
    sendSuccessResponse(res, { review }, 'Review retrieved successfully');
  };

  public readonly updateOwnReview = async (
    req: AuthenticatedRequest,
    res: Response,
  ): Promise<void> => {
    const auth = req.auth;
    if (!auth) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    }

    const reviewId = parseObjectIdParam(req.params['reviewId'], 'reviewId');
    const parsed = parseUpdateReviewBody(req.body ?? {});
    const newFiles = extractUploadedFiles(req);

    const review = await reviewService.updateOwnReview({
      customerId: auth.user.id,
      reviewId,
      rating: parsed.rating,
      title: parsed.title,
      description: parsed.description,
      retainImageKeys: parsed.retainImageKeys,
      newFiles,
    });

    sendSuccessResponse(res, { review }, 'Review updated successfully');
  };

  public readonly deleteOwnReview = async (
    req: AuthenticatedRequest,
    res: Response,
  ): Promise<void> => {
    const auth = req.auth;
    if (!auth) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    }

    const reviewId = parseObjectIdParam(req.params['reviewId'], 'reviewId');
    await reviewService.deleteOwnReview(auth.user.id, reviewId);
    sendSuccessResponse(res, { deleted: true }, 'Review deleted successfully');
  };

  public readonly voteHelpful = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const auth = req.auth;
    if (!auth) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    }

    const reviewId = parseObjectIdParam(req.params['reviewId'], 'reviewId');
    const review = await reviewService.voteHelpful(auth.user.id, reviewId);
    sendSuccessResponse(res, { review }, 'Helpful vote recorded');
  };

  public readonly removeHelpfulVote = async (
    req: AuthenticatedRequest,
    res: Response,
  ): Promise<void> => {
    const auth = req.auth;
    if (!auth) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    }

    const reviewId = parseObjectIdParam(req.params['reviewId'], 'reviewId');
    const review = await reviewService.removeHelpfulVote(auth.user.id, reviewId);
    sendSuccessResponse(res, { review }, 'Helpful vote removed');
  };

  public readonly reportReview = async (
    req: AuthenticatedRequest,
    res: Response,
  ): Promise<void> => {
    const auth = req.auth;
    if (!auth) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    }

    const reviewId = parseObjectIdParam(req.params['reviewId'], 'reviewId');
    const parsed = parseReportReviewBody(req.body ?? {});
    const result = await reviewService.reportReview({
      customerId: auth.user.id,
      reviewId,
      reason: parsed.reason,
      details: parsed.details,
    });
    sendSuccessResponse(res, result, 'Review report submitted for moderation review');
  };

  // Questions & Answers
  public readonly submitQuestion = async (
    req: AuthenticatedRequest,
    res: Response,
  ): Promise<void> => {
    const auth = req.auth;
    if (!auth) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    }

    const productId = parseObjectIdParam(req.params['productId'], 'productId');
    const { questionText } = parseQuestionBody(req.body ?? {});
    const question = await questionService.submitQuestion(auth.user.id, productId, questionText);
    sendSuccessResponse(
      res,
      { question },
      question.status === 'approved'
        ? 'Question posted successfully'
        : 'Question submitted and awaiting moderation',
      HTTP_STATUS.CREATED,
    );
  };

  public readonly listProductQuestions = async (
    req: AuthenticatedRequest,
    res: Response,
  ): Promise<void> => {
    const productId = parseObjectIdParam(req.params['productId'], 'productId');
    const { page, limit } = parsePaginationParams(
      typeof req.query['page'] === 'string' ? req.query['page'] : undefined,
      typeof req.query['limit'] === 'string' ? req.query['limit'] : undefined,
    );

    const data = await questionService.listApprovedProductQuestions({
      productId,
      viewerUserId: req.auth?.user.id ?? null,
      page,
      limit: Math.min(20, limit),
    });

    sendSuccessResponse(res, data, 'Product questions retrieved successfully');
  };

  public readonly submitAnswer = async (
    req: AuthenticatedRequest,
    res: Response,
  ): Promise<void> => {
    const auth = req.auth;
    if (!auth) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    }

    const questionId = parseObjectIdParam(req.params['questionId'], 'questionId');
    const { answerText } = parseAnswerBody(req.body ?? {});
    const answer = await questionService.submitAnswer({
      actor: auth.user,
      questionId,
      answerText,
    });

    sendSuccessResponse(
      res,
      { answer },
      answer.status === 'approved'
        ? 'Answer published successfully'
        : 'Answer submitted and awaiting moderation',
      HTTP_STATUS.CREATED,
    );
  };

  public readonly updateOwnQuestion = async (
    req: AuthenticatedRequest,
    res: Response,
  ): Promise<void> => {
    const auth = req.auth;
    if (!auth) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    }

    const questionId = parseObjectIdParam(req.params['questionId'], 'questionId');
    const { questionText } = parseQuestionBody(req.body ?? {});
    const question = await questionService.updateOwnQuestion(
      auth.user.id,
      questionId,
      questionText,
    );
    sendSuccessResponse(res, { question }, 'Question updated successfully');
  };

  public readonly deleteOwnQuestion = async (
    req: AuthenticatedRequest,
    res: Response,
  ): Promise<void> => {
    const auth = req.auth;
    if (!auth) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    }

    const questionId = parseObjectIdParam(req.params['questionId'], 'questionId');
    await questionService.deleteOwnQuestion(auth.user.id, questionId);
    sendSuccessResponse(res, { deleted: true }, 'Question deleted successfully');
  };

  // Admin Moderation Backend
  public readonly adminListReviews = async (req: Request, res: Response): Promise<void> => {
    const query = parseAdminReviewListQuery(req.query);
    const data = await reviewModerationService.listReviewsForModeration(query);
    sendSuccessResponse(res, data, 'Moderation reviews retrieved successfully');
  };

  public readonly adminGetReviewById = async (req: Request, res: Response): Promise<void> => {
    const reviewId = parseObjectIdParam(req.params['reviewId'], 'reviewId');
    const review = await reviewModerationService.getReviewForModeration(reviewId);
    sendSuccessResponse(res, { review }, 'Moderation review retrieved successfully');
  };

  public readonly adminModerateReview = async (
    req: AuthenticatedRequest,
    res: Response,
  ): Promise<void> => {
    const auth = req.auth;
    if (!auth) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    }

    const reviewId = parseObjectIdParam(req.params['reviewId'], 'reviewId');
    const parsed = parseModerateReviewBody(req.body ?? {});
    const review = await reviewModerationService.moderateReview({
      reviewId,
      moderatorId: auth.user.id,
      action: parsed.action,
      reason: parsed.reason,
    });
    sendSuccessResponse(res, { review }, `Review moderation "${parsed.action}" completed`);
  };

  public readonly adminListQuestions = async (req: Request, res: Response): Promise<void> => {
    const query = parseAdminQuestionListQuery(req.query);
    const data = await reviewModerationService.listQuestionsForModeration(query);
    sendSuccessResponse(res, data, 'Moderation questions retrieved successfully');
  };

  public readonly adminModerateQuestion = async (
    req: AuthenticatedRequest,
    res: Response,
  ): Promise<void> => {
    const auth = req.auth;
    if (!auth) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    }

    const questionId = parseObjectIdParam(req.params['questionId'], 'questionId');
    const parsed = parseModerateQuestionBody(req.body ?? {});
    const target = await reviewModerationService.moderateQuestionOrAnswer({
      questionId,
      answerId: parsed.answerId,
      moderatorId: auth.user.id,
      action: parsed.action,
      reason: parsed.reason,
    });
    sendSuccessResponse(res, { target }, `Q&A moderation "${parsed.action}" completed`);
  };
}

export const reviewController = new ReviewController();
