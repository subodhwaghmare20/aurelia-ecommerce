import mongoose from 'mongoose';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { envConfig } from '../../../config/env.config';
import { ApiError } from '../../../utils/api-error.util';
import { buildPaginationMeta, type PaginationMeta } from '../../../utils/pagination.util';
import { EmailSuppressionModel } from '../models/email-suppression.model';
import { mapDeliveryToDto, NotificationDeliveryModel } from '../models/notification-delivery.model';
import { NotificationOutboxModel } from '../models/notification-outbox.model';
import type { NotificationDeliveryDto, NotificationTemplateDto } from '../types/notification.types';
import { notificationDispatcherService } from './notification-dispatcher.service';
import { notificationTemplateService } from './notification-template.service';

export interface AdminNotificationStatsDto {
  readonly totalDeliveries: number;
  readonly sentCount: number;
  readonly deliveredCount: number;
  readonly failedCount: number;
  readonly queuedCount: number;
  readonly suppressedCount: number;
  readonly cancelledCount: number;
  readonly outboxPendingCount: number;
  readonly outboxDeadLetterCount: number;
  readonly suppressionListCount: number;
  readonly activeEmailProvider: string;
  readonly emailProviderConfigured: boolean;
}

export class AdminNotificationService {
  public async getStats(): Promise<AdminNotificationStatsDto> {
    const [statusBuckets, outboxPendingCount, outboxDeadLetterCount, suppressionListCount] =
      await Promise.all([
        NotificationDeliveryModel.aggregate<{ _id: string; count: number }>([
          { $group: { _id: '$status', count: { $sum: 1 } } },
        ]).exec(),
        NotificationOutboxModel.countDocuments({
          status: { $in: ['pending', 'failed', 'processing'] },
        }).exec(),
        NotificationOutboxModel.countDocuments({ status: 'dead_letter' }).exec(),
        EmailSuppressionModel.countDocuments({ active: true }).exec(),
      ]);

    const counts = new Map(statusBuckets.map((row) => [row._id, row.count]));
    const sentCount = counts.get('sent') ?? 0;
    const deliveredCount = counts.get('delivered') ?? 0;
    const failedCount = counts.get('failed') ?? 0;
    const queuedCount = (counts.get('queued') ?? 0) + (counts.get('processing') ?? 0);
    const suppressedCount = counts.get('suppressed') ?? 0;
    const cancelledCount = counts.get('cancelled') ?? 0;
    const totalDeliveries =
      sentCount + deliveredCount + failedCount + queuedCount + suppressedCount + cancelledCount;

    const emailProviderConfigured =
      envConfig.emailProvider === 'dev' ||
      envConfig.emailProvider === 'ethereal' ||
      (envConfig.emailProvider === 'resend' && Boolean(envConfig.emailApiKey)) ||
      (envConfig.emailProvider === 'smtp' &&
        Boolean(envConfig.emailHost && envConfig.emailUser && envConfig.emailApiKey));

    return {
      totalDeliveries,
      sentCount,
      deliveredCount,
      failedCount,
      queuedCount,
      suppressedCount,
      cancelledCount,
      outboxPendingCount,
      outboxDeadLetterCount,
      suppressionListCount,
      activeEmailProvider: envConfig.emailProvider,
      emailProviderConfigured,
    };
  }

  public async listDeliveries(query: {
    readonly status?: string;
    readonly channel?: string;
    readonly category?: string;
    readonly search?: string;
    readonly page: number;
    readonly limit: number;
  }): Promise<{
    readonly items: readonly NotificationDeliveryDto[];
    readonly pagination: PaginationMeta;
  }> {
    const filter: Record<string, unknown> = {};
    if (query.status && query.status !== 'all') {
      filter['status'] = query.status;
    }
    if (query.channel && query.channel !== 'all') {
      filter['channel'] = query.channel;
    }
    if (query.category && query.category !== 'all') {
      filter['category'] = query.category;
    }
    if (query.search) {
      const rx = new RegExp(query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter['$or'] = [
        { recipientEmail: rx },
        { eventKey: rx },
        { providerMessageId: rx },
        { failureReason: rx },
      ];
    }

    const skip = (query.page - 1) * query.limit;
    const [docs, totalItems] = await Promise.all([
      NotificationDeliveryModel.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(query.limit)
        .exec(),
      NotificationDeliveryModel.countDocuments(filter).exec(),
    ]);

    return {
      items: docs.map(mapDeliveryToDto),
      pagination: buildPaginationMeta(query.page, query.limit, totalItems),
    };
  }

  public async getDeliveryById(deliveryId: string): Promise<NotificationDeliveryDto> {
    if (!mongoose.isValidObjectId(deliveryId)) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid delivery identifier');
    }
    const doc = await NotificationDeliveryModel.findById(deliveryId).exec();
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Notification delivery not found');
    }
    return mapDeliveryToDto(doc);
  }

  public async retryDelivery(deliveryId: string): Promise<NotificationDeliveryDto> {
    return notificationDispatcherService.retryDeliveryManually(deliveryId);
  }

  public async cancelDelivery(
    deliveryId: string,
    reason?: string,
  ): Promise<NotificationDeliveryDto> {
    return notificationDispatcherService.cancelDelivery(deliveryId, reason);
  }

  public async listTemplates(filters?: {
    readonly category?: string;
    readonly search?: string;
  }): Promise<readonly NotificationTemplateDto[]> {
    return notificationTemplateService.listTemplates(filters);
  }

  public async updateTemplate(
    templateKeyOrId: string,
    input: {
      readonly isEnabled?: boolean;
      readonly channels?: { readonly inApp?: boolean; readonly email?: boolean };
      readonly subjectTemplate?: string;
      readonly titleTemplate?: string;
      readonly description?: string;
    },
    actorUserId: string,
  ): Promise<NotificationTemplateDto> {
    return notificationTemplateService.updateTemplate(templateKeyOrId, input, actorUserId);
  }
}

export const adminNotificationService = new AdminNotificationService();
