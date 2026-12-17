import mongoose from 'mongoose';
import {
  InAppNotificationModel,
  mapNotificationToDto,
  type IInAppNotificationDocument,
  type InAppNotificationDto,
  type InAppNotificationEventType,
} from '../models/in-app-notification.model';
import type { NotificationCategory, NotificationPriority } from '../types/notification.types';
import { buildPaginationMeta, type PaginationMeta } from '../../../utils/pagination.util';
import { notificationRealtimeService } from './notification-realtime.service';

export class NotificationService {
  /**
   * Records persisted in-app notifications and pushes a live SSE update on the authenticated user's channel.
   */
  public async emitInAppNotification(input: {
    readonly userId: string;
    readonly eventType: InAppNotificationEventType;
    readonly category?: NotificationCategory;
    readonly title: string;
    readonly message: string;
    readonly description?: string | null;
    readonly entityType: IInAppNotificationDocument['entityType'];
    readonly entityId: string;
    readonly actionUrl?: string | null;
    readonly priority?: NotificationPriority;
    readonly expiresAt?: Date | null;
    readonly metadata?: Record<string, unknown>;
  }): Promise<InAppNotificationDto | null> {
    if (!mongoose.isValidObjectId(input.userId)) {
      return null;
    }
    const created = await InAppNotificationModel.create({
      user: new mongoose.Types.ObjectId(input.userId),
      eventType: input.eventType,
      category: input.category ?? this.inferCategory(input.eventType),
      title: input.title.trim().slice(0, 180),
      message: input.message.trim().slice(0, 600),
      description: input.description ? input.description.trim().slice(0, 1200) : null,
      entityType: input.entityType,
      entityId: input.entityId.trim().slice(0, 80),
      actionUrl: input.actionUrl ?? null,
      channel: 'in_app',
      priority: input.priority ?? 'normal',
      expiresAt: input.expiresAt ?? null,
      metadata: input.metadata ?? {},
    });

    const dto = mapNotificationToDto(created);
    notificationRealtimeService.pushNotificationToUser(input.userId, dto);
    return dto;
  }

  public async listMyNotifications(
    userId: string,
    page = 1,
    limit = 20,
    unreadOnly = false,
    category?: string,
  ): Promise<{
    readonly items: readonly InAppNotificationDto[];
    readonly unreadCount: number;
    readonly pagination: PaginationMeta;
  }> {
    const userObjId = new mongoose.Types.ObjectId(userId);
    const filter: Record<string, unknown> = { user: userObjId, deletedAt: null };
    if (unreadOnly) {
      filter['isRead'] = false;
    }
    if (category && category.trim() && category !== 'all') {
      filter['category'] = category.trim();
    }

    const skip = (page - 1) * limit;
    const [docs, totalItems, unreadCount] = await Promise.all([
      InAppNotificationModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).exec(),
      InAppNotificationModel.countDocuments(filter).exec(),
      InAppNotificationModel.countDocuments({
        user: userObjId,
        deletedAt: null,
        isRead: false,
      }).exec(),
    ]);

    return {
      items: docs.map(mapNotificationToDto),
      unreadCount,
      pagination: buildPaginationMeta(page, limit, totalItems),
    };
  }

  public async getUnreadCount(userId: string): Promise<number> {
    if (!mongoose.isValidObjectId(userId)) {
      return 0;
    }
    return InAppNotificationModel.countDocuments({
      user: new mongoose.Types.ObjectId(userId),
      deletedAt: null,
      isRead: false,
    }).exec();
  }

  public async getOwnedNotification(
    userId: string,
    notificationId: string,
  ): Promise<InAppNotificationDto | null> {
    if (!mongoose.isValidObjectId(notificationId) || !mongoose.isValidObjectId(userId)) {
      return null;
    }
    const doc = await InAppNotificationModel.findOne({
      _id: new mongoose.Types.ObjectId(notificationId),
      user: new mongoose.Types.ObjectId(userId),
      deletedAt: null,
    }).exec();
    return doc ? mapNotificationToDto(doc) : null;
  }

  public async markNotificationRead(userId: string, notificationId: string): Promise<boolean> {
    if (!mongoose.isValidObjectId(notificationId) || !mongoose.isValidObjectId(userId)) {
      return false;
    }
    const updated = await InAppNotificationModel.findOneAndUpdate(
      {
        _id: new mongoose.Types.ObjectId(notificationId),
        user: new mongoose.Types.ObjectId(userId),
        deletedAt: null,
      },
      { $set: { isRead: true, readAt: new Date() } },
      { returnDocument: 'after' },
    ).exec();
    return Boolean(updated);
  }

  public async markAllNotificationsRead(userId: string): Promise<number> {
    if (!mongoose.isValidObjectId(userId)) {
      return 0;
    }
    const result = await InAppNotificationModel.updateMany(
      { user: new mongoose.Types.ObjectId(userId), deletedAt: null, isRead: false },
      { $set: { isRead: true, readAt: new Date() } },
    ).exec();
    return result.modifiedCount ?? 0;
  }

  public async dismissNotification(userId: string, notificationId: string): Promise<boolean> {
    if (!mongoose.isValidObjectId(notificationId) || !mongoose.isValidObjectId(userId)) {
      return false;
    }
    const updated = await InAppNotificationModel.findOneAndUpdate(
      {
        _id: new mongoose.Types.ObjectId(notificationId),
        user: new mongoose.Types.ObjectId(userId),
        deletedAt: null,
      },
      { $set: { deletedAt: new Date() } },
      { returnDocument: 'after' },
    ).exec();
    return Boolean(updated);
  }

  private inferCategory(eventType: string): NotificationCategory {
    if (eventType.startsWith('support')) return 'support';
    if (eventType.startsWith('return')) return 'returns';
    if (eventType.startsWith('refund')) return 'refunds';
    if (eventType.startsWith('cancellation') || eventType.startsWith('order')) return 'orders';
    if (eventType.startsWith('payment')) return 'payments';
    if (eventType.startsWith('shipment')) return 'shipping';
    if (eventType.startsWith('promotion') || eventType.startsWith('coupon')) return 'promotions';
    if (eventType.includes('password') || eventType.includes('security')) return 'security';
    if (eventType.startsWith('user')) return 'account';
    return 'system';
  }
}

export const notificationService = new NotificationService();
