import mongoose from 'mongoose';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import { parsePaginationParams } from '../../../utils/pagination.util';
import { REVIEW_POLICY } from '../config/review-rules.config';
import {
  REVIEW_REPORT_REASONS,
  type QaModerationAction,
  type QaStatus,
  type ReviewModerationAction,
  type ReviewReportReason,
  type ReviewSortOption,
  type ReviewStatus,
} from '../types/review.types';

const FORBIDDEN_FIELDS = new Set([
  'customer',
  'customerId',
  'user',
  'userId',
  'author',
  'authorId',
  'authorType',
  'verifiedPurchase',
  'status',
  'helpfulVotesCount',
  'reportCount',
  'moderation',
  'isDeleted',
  'deletedAt',
]);

const VALID_SORT_OPTIONS: ReadonlySet<ReviewSortOption> = new Set([
  'recent',
  'oldest',
  'highest',
  'lowest',
  'helpful',
]);

const VALID_REVIEW_STATUSES: ReadonlySet<ReviewStatus> = new Set([
  'pending',
  'approved',
  'rejected',
  'hidden',
  'flagged',
]);

const VALID_QA_STATUSES: ReadonlySet<QaStatus> = new Set([
  'pending',
  'approved',
  'rejected',
  'hidden',
]);

const VALID_REVIEW_MOD_ACTIONS: ReadonlySet<ReviewModerationAction> = new Set([
  'approve',
  'reject',
  'hide',
  'restore',
  'delete',
]);

const VALID_QA_MOD_ACTIONS: ReadonlySet<QaModerationAction> = new Set([
  'approve',
  'reject',
  'hide',
  'restore',
]);

export function sanitizePlainText(raw: unknown): string {
  if (typeof raw !== 'string') {
    return '';
  }
  const stripped = raw.replace(/<[^>]*>/g, '');
  let safe = '';
  for (let i = 0; i < stripped.length; i += 1) {
    const code = stripped.charCodeAt(i);
    if ((code >= 32 && code !== 127) || code === 10 || code === 9) {
      safe += stripped.charAt(i);
    }
  }
  return safe.replace(/\s+/g, ' ').trim();
}

function assertSafeBody(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid request payload');
  }
  const obj = raw as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (FORBIDDEN_FIELDS.has(key)) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, `Client-supplied field "${key}" is not allowed`, [
        { field: key, message: 'FORBIDDEN_CLIENT_FIELD' },
      ]);
    }
  }
  return obj;
}

export function parseObjectIdParam(raw: unknown, fieldLabel = 'identifier'): string {
  if (typeof raw !== 'string' || !mongoose.isValidObjectId(raw.trim())) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, `Invalid ${fieldLabel}`);
  }
  return raw.trim();
}

export function parseCreateReviewBody(raw: unknown): {
  readonly rating: number;
  readonly title: string;
  readonly description: string;
  readonly orderId?: string;
  readonly orderItemId?: string;
} {
  const body = assertSafeBody(raw);

  const ratingRaw = Number(body['rating']);
  if (!Number.isInteger(ratingRaw) || ratingRaw < 1 || ratingRaw > 5) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Rating must be a whole number from 1 to 5', [
      { field: 'rating', message: 'INVALID_RATING' },
    ]);
  }

  const title = sanitizePlainText(body['title'] ?? '');
  if (title.length > REVIEW_POLICY.reviewTitleMaxLength) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `Review title cannot exceed ${REVIEW_POLICY.reviewTitleMaxLength} characters`,
      [{ field: 'title', message: 'TITLE_TOO_LONG' }],
    );
  }

  const description = sanitizePlainText(body['description']);
  if (description.length < REVIEW_POLICY.reviewDescMinLength) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `Review description must be at least ${REVIEW_POLICY.reviewDescMinLength} characters`,
      [{ field: 'description', message: 'DESCRIPTION_TOO_SHORT' }],
    );
  }
  if (description.length > REVIEW_POLICY.reviewDescMaxLength) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `Review description cannot exceed ${REVIEW_POLICY.reviewDescMaxLength} characters`,
      [{ field: 'description', message: 'DESCRIPTION_TOO_LONG' }],
    );
  }

  let orderId: string | undefined;
  if (body['orderId'] !== undefined && body['orderId'] !== null && body['orderId'] !== '') {
    orderId = parseObjectIdParam(body['orderId'], 'orderId');
  }

  let orderItemId: string | undefined;
  if (
    body['orderItemId'] !== undefined &&
    body['orderItemId'] !== null &&
    body['orderItemId'] !== ''
  ) {
    if (typeof body['orderItemId'] !== 'string' || body['orderItemId'].trim().length > 80) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid orderItemId');
    }
    orderItemId = body['orderItemId'].trim();
  }

  return {
    rating: ratingRaw,
    title,
    description,
    orderId,
    orderItemId,
  };
}

export function parseUpdateReviewBody(raw: unknown): {
  readonly rating?: number;
  readonly title?: string;
  readonly description?: string;
  readonly retainImageKeys?: readonly string[];
} {
  const body = assertSafeBody(raw);

  let rating: number | undefined;
  if (body['rating'] !== undefined && body['rating'] !== '') {
    const parsed = Number(body['rating']);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 5) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Rating must be a whole number from 1 to 5');
    }
    rating = parsed;
  }

  let title: string | undefined;
  if (body['title'] !== undefined) {
    title = sanitizePlainText(body['title']);
    if (title.length > REVIEW_POLICY.reviewTitleMaxLength) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `Review title cannot exceed ${REVIEW_POLICY.reviewTitleMaxLength} characters`,
      );
    }
  }

  let description: string | undefined;
  if (body['description'] !== undefined) {
    description = sanitizePlainText(body['description']);
    if (description.length < REVIEW_POLICY.reviewDescMinLength) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `Review description must be at least ${REVIEW_POLICY.reviewDescMinLength} characters`,
      );
    }
    if (description.length > REVIEW_POLICY.reviewDescMaxLength) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `Review description cannot exceed ${REVIEW_POLICY.reviewDescMaxLength} characters`,
      );
    }
  }

  let retainImageKeys: string[] | undefined;
  const rawRetain = body['retainImageKeys'];
  if (rawRetain !== undefined) {
    if (Array.isArray(rawRetain)) {
      retainImageKeys = rawRetain.filter((v): v is string => typeof v === 'string');
    } else if (typeof rawRetain === 'string') {
      try {
        const parsed = JSON.parse(rawRetain) as unknown;
        if (Array.isArray(parsed)) {
          retainImageKeys = parsed.filter((v): v is string => typeof v === 'string');
        }
      } catch {
        retainImageKeys = rawRetain
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
      }
    }
  }

  if (
    rating === undefined &&
    title === undefined &&
    description === undefined &&
    retainImageKeys === undefined
  ) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'No editable review fields provided');
  }

  return { rating, title, description, retainImageKeys };
}

export function parseListReviewsQuery(query: Record<string, unknown>): {
  readonly page: number;
  readonly limit: number;
  readonly sort: ReviewSortOption;
  readonly rating?: number;
  readonly verifiedOnly: boolean;
  readonly withImages: boolean;
} {
  const { page, limit } = parsePaginationParams(
    typeof query['page'] === 'string' ? query['page'] : undefined,
    typeof query['limit'] === 'string' ? query['limit'] : undefined,
  );

  const rawSort =
    typeof query['sort'] === 'string'
      ? (query['sort'].trim().toLowerCase() as ReviewSortOption)
      : 'recent';
  const sort: ReviewSortOption = VALID_SORT_OPTIONS.has(rawSort) ? rawSort : 'recent';

  let rating: number | undefined;
  if (typeof query['rating'] === 'string' && query['rating'].trim() !== '') {
    const parsed = Number.parseInt(query['rating'].trim(), 10);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 5) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Rating filter must be between 1 and 5');
    }
    rating = parsed;
  }

  const verifiedOnly = query['verifiedOnly'] === 'true' || query['verifiedOnly'] === '1';
  const withImages = query['withImages'] === 'true' || query['withImages'] === '1';

  return {
    page,
    limit: Math.min(25, limit),
    sort,
    rating,
    verifiedOnly,
    withImages,
  };
}

export function parseReportReviewBody(raw: unknown): {
  readonly reason: ReviewReportReason;
  readonly details: string | null;
} {
  const body = assertSafeBody(raw);
  const rawReason = typeof body['reason'] === 'string' ? body['reason'].trim().toLowerCase() : '';
  if (!REVIEW_REPORT_REASONS.includes(rawReason as ReviewReportReason)) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `Report reason must be one of: ${REVIEW_REPORT_REASONS.join(', ')}`,
    );
  }

  const details = body['details'] ? sanitizePlainText(body['details']).slice(0, 400) : null;
  return {
    reason: rawReason as ReviewReportReason,
    details,
  };
}

export function parseQuestionBody(raw: unknown): { readonly questionText: string } {
  const body = assertSafeBody(raw);
  const questionText = sanitizePlainText(body['questionText']);
  if (questionText.length < REVIEW_POLICY.questionMinLength) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `Question must be at least ${REVIEW_POLICY.questionMinLength} characters`,
    );
  }
  if (questionText.length > REVIEW_POLICY.questionMaxLength) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `Question cannot exceed ${REVIEW_POLICY.questionMaxLength} characters`,
    );
  }
  return { questionText };
}

export function parseAnswerBody(raw: unknown): { readonly answerText: string } {
  const body = assertSafeBody(raw);
  const answerText = sanitizePlainText(body['answerText']);
  if (answerText.length < REVIEW_POLICY.answerMinLength) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `Answer must be at least ${REVIEW_POLICY.answerMinLength} characters`,
    );
  }
  if (answerText.length > REVIEW_POLICY.answerMaxLength) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `Answer cannot exceed ${REVIEW_POLICY.answerMaxLength} characters`,
    );
  }
  return { answerText };
}

export function parseAdminReviewListQuery(query: Record<string, unknown>): {
  readonly page: number;
  readonly limit: number;
  readonly status?: ReviewStatus;
  readonly productId?: string;
  readonly search?: string;
} {
  const { page, limit } = parsePaginationParams(
    typeof query['page'] === 'string' ? query['page'] : undefined,
    typeof query['limit'] === 'string' ? query['limit'] : undefined,
  );

  let status: ReviewStatus | undefined;
  if (typeof query['status'] === 'string' && query['status'].trim() !== '') {
    const clean = query['status'].trim().toLowerCase() as ReviewStatus;
    if (!VALID_REVIEW_STATUSES.has(clean)) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid review moderation status filter');
    }
    status = clean;
  }

  let productId: string | undefined;
  if (typeof query['productId'] === 'string' && query['productId'].trim() !== '') {
    productId = parseObjectIdParam(query['productId'], 'productId');
  }

  const search =
    typeof query['search'] === 'string' && query['search'].trim() !== ''
      ? sanitizePlainText(query['search']).slice(0, 80)
      : undefined;

  return { page, limit: Math.min(50, limit), status, productId, search };
}

export function parseAdminQuestionListQuery(query: Record<string, unknown>): {
  readonly page: number;
  readonly limit: number;
  readonly status?: QaStatus;
  readonly productId?: string;
} {
  const { page, limit } = parsePaginationParams(
    typeof query['page'] === 'string' ? query['page'] : undefined,
    typeof query['limit'] === 'string' ? query['limit'] : undefined,
  );

  let status: QaStatus | undefined;
  if (typeof query['status'] === 'string' && query['status'].trim() !== '') {
    const clean = query['status'].trim().toLowerCase() as QaStatus;
    if (!VALID_QA_STATUSES.has(clean)) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid Q&A status filter');
    }
    status = clean;
  }

  let productId: string | undefined;
  if (typeof query['productId'] === 'string' && query['productId'].trim() !== '') {
    productId = parseObjectIdParam(query['productId'], 'productId');
  }

  return { page, limit: Math.min(50, limit), status, productId };
}

export function parseModerateReviewBody(raw: unknown): {
  readonly action: ReviewModerationAction;
  readonly reason: string | null;
} {
  const body = assertSafeBody(raw);
  const action =
    typeof body['action'] === 'string'
      ? (body['action'].trim().toLowerCase() as ReviewModerationAction)
      : undefined;
  if (!action || !VALID_REVIEW_MOD_ACTIONS.has(action)) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      'Moderation action must be approve, reject, hide, restore, or delete',
    );
  }

  const reason = body['reason'] ? sanitizePlainText(body['reason']).slice(0, 400) : null;
  if (
    (action === 'reject' || action === 'hide' || action === 'delete') &&
    (!reason || reason.length < 3)
  ) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `A moderation reason (min 3 characters) is required when action is "${action}"`,
    );
  }

  return { action, reason };
}

export function parseModerateQuestionBody(raw: unknown): {
  readonly action: QaModerationAction;
  readonly reason: string | null;
  readonly answerId?: string;
} {
  const body = assertSafeBody(raw);
  const action =
    typeof body['action'] === 'string'
      ? (body['action'].trim().toLowerCase() as QaModerationAction)
      : undefined;
  if (!action || !VALID_QA_MOD_ACTIONS.has(action)) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      'Moderation action must be approve, reject, hide, or restore',
    );
  }

  const reason = body['reason'] ? sanitizePlainText(body['reason']).slice(0, 400) : null;
  if ((action === 'reject' || action === 'hide') && (!reason || reason.length < 3)) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `A moderation reason (min 3 characters) is required when action is "${action}"`,
    );
  }

  let answerId: string | undefined;
  if (body['answerId'] !== undefined && body['answerId'] !== null && body['answerId'] !== '') {
    answerId = parseObjectIdParam(body['answerId'], 'answerId');
  }

  return { action, reason, answerId };
}
