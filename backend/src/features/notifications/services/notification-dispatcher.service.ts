import crypto from 'node:crypto';
import mongoose from 'mongoose';
import type { Permission } from '../../../authorization/constants/permissions';
import { ADMIN_PANEL_ROLES } from '../../../authorization/constants/roles';
import { permissionService } from '../../../authorization/services/permission.service';
import { envConfig } from '../../../config/env.config';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import {
  extractUserRoles,
  UserModel,
  type UserDocument,
} from '../../../modules/users/models/user.model';
import { ApiError } from '../../../utils/api-error.util';
import { logger } from '../../../utils/logger.util';
import { EmailSuppressionModel } from '../models/email-suppression.model';
import { InAppNotificationModel } from '../models/in-app-notification.model';
import {
  mapDeliveryToDto,
  NotificationDeliveryModel,
  type INotificationDeliveryDocument,
} from '../models/notification-delivery.model';
import {
  NotificationOutboxModel,
  type INotificationOutboxDocument,
} from '../models/notification-outbox.model';
import { emailProviderRegistry } from '../providers/email-provider.factory';
import { BUILTIN_TEMPLATE_MAP } from '../templates/email-template.catalog';
import { renderNotificationTemplate } from '../templates/email-template.renderer';
import type {
  NotificationCategory,
  NotificationDeliveryDto,
  NotificationEventKey,
  NotificationMessageClass,
  NotificationPriority,
  NotificationRelatedEntityType,
} from '../types/notification.types';
import { createSignedUnsubscribeToken } from '../utils/unsubscribe-token.util';
import { notificationTemplateService } from './notification-template.service';
import { notificationService } from './notification.service';

const LOG_CONTEXT = 'NotificationDispatcherService';
const WORKER_LOCK_STALE_MS = 120_000;

export interface PublishUserNotificationInput {
  readonly eventKey: NotificationEventKey;
  readonly userId: string;
  readonly aggregateType: NotificationRelatedEntityType;
  readonly aggregateId: string;
  readonly idempotencyKey: string;
  readonly vars?: Record<string, string | number | boolean | null | undefined>;
  readonly details?: ReadonlyArray<{ readonly label: string; readonly value: string }>;
  readonly actionUrl?: string | null;
  readonly title?: string;
  readonly message?: string;
  readonly description?: string | null;
  readonly category?: NotificationCategory;
  readonly priority?: NotificationPriority;
  readonly metadata?: Record<string, unknown>;
  readonly skipInApp?: boolean;
  readonly skipEmail?: boolean;
}

export interface PublishAdminAlertInput {
  readonly eventKey: NotificationEventKey;
  readonly requiredPermission: Permission;
  readonly aggregateType: NotificationRelatedEntityType;
  readonly aggregateId: string;
  readonly idempotencyKey: string;
  readonly vars?: Record<string, string | number | boolean | null | undefined>;
  readonly details?: ReadonlyArray<{ readonly label: string; readonly value: string }>;
  readonly actionUrl?: string | null;
  readonly title?: string;
  readonly message?: string;
  readonly priority?: NotificationPriority;
  readonly metadata?: Record<string, unknown>;
  readonly skipInApp?: boolean;
  readonly skipEmail?: boolean;
}

export class NotificationDispatcherService {
  private readonly workerId = `worker-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
  private workerTimer: ReturnType<typeof setInterval> | null = null;
  private isProcessing = false;

  public startWorker(): void {
    if (!envConfig.notificationWorkerEnabled || this.workerTimer) {
      return;
    }
    this.workerTimer = setInterval(() => {
      void this.runWorkerTick();
    }, envConfig.notificationWorkerIntervalMs);
    this.workerTimer.unref?.();
    logger.info(
      LOG_CONTEXT,
      `Started background notification outbox worker (${this.workerId}) every ${envConfig.notificationWorkerIntervalMs}ms`,
    );
  }

  public stopWorker(): void {
    if (this.workerTimer) {
      clearInterval(this.workerTimer);
      this.workerTimer = null;
    }
  }

  public async publishUserNotification(
    input: PublishUserNotificationInput,
    options?: { readonly immediate?: boolean },
  ): Promise<{ readonly outboxId: string | null; readonly deduplicated: boolean }> {
    if (!mongoose.isValidObjectId(input.userId)) {
      return { outboxId: null, deduplicated: false };
    }

    try {
      const created = await NotificationOutboxModel.create({
        eventKey: input.eventKey,
        aggregateType: input.aggregateType,
        aggregateId: input.aggregateId.trim().slice(0, 100),
        recipientUserId: new mongoose.Types.ObjectId(input.userId),
        targetAudience: 'user',
        requiredPermission: null,
        idempotencyKey: input.idempotencyKey.trim().slice(0, 180),
        status: 'pending',
        attempts: 0,
        maxAttempts: envConfig.notificationMaxRetries,
        nextAttemptAt: new Date(),
        payload: {
          vars: input.vars ?? {},
          details: input.details ?? [],
          actionUrl: input.actionUrl ?? null,
          title: input.title ?? null,
          message: input.message ?? null,
          description: input.description ?? null,
          category: input.category ?? null,
          priority: input.priority ?? null,
          metadata: input.metadata ?? {},
          skipInApp: Boolean(input.skipInApp),
          skipEmail: Boolean(input.skipEmail),
        },
      });

      if (options?.immediate) {
        await this.processSingleOutboxById(created._id.toString());
      } else if (!envConfig.isTest) {
        setImmediate(() => {
          void this.runWorkerTick();
        });
      }

      return { outboxId: created._id.toString(), deduplicated: false };
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        return { outboxId: null, deduplicated: true };
      }
      throw error;
    }
  }

  public publishUserNotificationSafely(
    input: PublishUserNotificationInput,
    options?: { readonly immediate?: boolean },
  ): Promise<void> {
    return this.publishUserNotification(input, options)
      .then(() => undefined)
      .catch((error) => {
        logger.error(
          LOG_CONTEXT,
          `Non-fatal failure queuing notification ${input.eventKey}`,
          error,
        );
      });
  }

  public async publishAdminAlert(
    input: PublishAdminAlertInput,
    options?: { readonly immediate?: boolean },
  ): Promise<{ readonly outboxId: string | null; readonly deduplicated: boolean }> {
    try {
      const created = await NotificationOutboxModel.create({
        eventKey: input.eventKey,
        aggregateType: input.aggregateType,
        aggregateId: input.aggregateId.trim().slice(0, 100),
        recipientUserId: null,
        targetAudience: 'admin_permission',
        requiredPermission: input.requiredPermission,
        idempotencyKey: input.idempotencyKey.trim().slice(0, 180),
        status: 'pending',
        attempts: 0,
        maxAttempts: envConfig.notificationMaxRetries,
        nextAttemptAt: new Date(),
        payload: {
          vars: input.vars ?? {},
          details: input.details ?? [],
          actionUrl: input.actionUrl ?? null,
          title: input.title ?? null,
          message: input.message ?? null,
          priority: input.priority ?? 'high',
          metadata: input.metadata ?? {},
        },
      });

      if (options?.immediate) {
        await this.processSingleOutboxById(created._id.toString());
      } else if (!envConfig.isTest) {
        setImmediate(() => {
          void this.runWorkerTick();
        });
      }

      return { outboxId: created._id.toString(), deduplicated: false };
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        return { outboxId: null, deduplicated: true };
      }
      throw error;
    }
  }

  public publishAdminAlertSafely(
    input: PublishAdminAlertInput,
    options?: { readonly immediate?: boolean },
  ): Promise<void> {
    return this.publishAdminAlert(input, options)
      .then(() => undefined)
      .catch((error) => {
        logger.error(LOG_CONTEXT, `Non-fatal failure queuing admin alert ${input.eventKey}`, error);
      });
  }

  public async runWorkerTick(): Promise<{
    readonly outboxProcessed: number;
    readonly retriesProcessed: number;
  }> {
    if (this.isProcessing) {
      return { outboxProcessed: 0, retriesProcessed: 0 };
    }
    this.isProcessing = true;
    try {
      const outboxProcessed = await this.processDueOutboxBatch(25);
      const retriesProcessed = await this.processDueEmailRetries(25);
      return { outboxProcessed, retriesProcessed };
    } finally {
      this.isProcessing = false;
    }
  }

  public async processDueOutboxBatch(limit = 25): Promise<number> {
    const staleBefore = new Date(Date.now() - WORKER_LOCK_STALE_MS);
    await NotificationOutboxModel.updateMany(
      { status: 'processing', lockedAt: { $lt: staleBefore } },
      { $set: { status: 'pending', lockedAt: null, lockedBy: null } },
    ).exec();

    let processedCount = 0;
    for (let i = 0; i < limit; i++) {
      const now = new Date();
      const job = await NotificationOutboxModel.findOneAndUpdate(
        {
          status: { $in: ['pending', 'failed'] },
          nextAttemptAt: { $lte: now },
        },
        {
          $set: {
            status: 'processing',
            lockedAt: now,
            lockedBy: this.workerId,
          },
          $inc: { attempts: 1 },
        },
        { sort: { nextAttemptAt: 1, createdAt: 1 }, returnDocument: 'after' },
      ).exec();

      if (!job) {
        break;
      }

      await this.executeOutboxJob(job);
      processedCount += 1;
    }
    return processedCount;
  }

  public async processSingleOutboxById(outboxId: string): Promise<void> {
    if (!mongoose.isValidObjectId(outboxId)) {
      return;
    }
    const now = new Date();
    const job = await NotificationOutboxModel.findOneAndUpdate(
      {
        _id: new mongoose.Types.ObjectId(outboxId),
        status: { $in: ['pending', 'failed'] },
      },
      {
        $set: { status: 'processing', lockedAt: now, lockedBy: this.workerId },
        $inc: { attempts: 1 },
      },
      { returnDocument: 'after' },
    ).exec();

    if (job) {
      await this.executeOutboxJob(job);
    }
  }

  public async processDueEmailRetries(limit = 25): Promise<number> {
    const staleBefore = new Date(Date.now() - WORKER_LOCK_STALE_MS);
    await NotificationDeliveryModel.updateMany(
      { status: 'processing', lockedAt: { $lt: staleBefore } },
      { $set: { status: 'failed', lockedAt: null, workerId: null } },
    ).exec();

    let processed = 0;
    for (let i = 0; i < limit; i++) {
      const now = new Date();
      const delivery = await NotificationDeliveryModel.findOneAndUpdate(
        {
          channel: 'email',
          status: { $in: ['queued', 'failed'] },
          nextRetryAt: { $lte: now },
          $expr: { $lt: ['$retryCount', '$maxRetries'] },
        },
        {
          $set: {
            status: 'processing',
            lockedAt: now,
            workerId: this.workerId,
          },
        },
        { sort: { nextRetryAt: 1, createdAt: 1 }, returnDocument: 'after' },
      ).exec();

      if (!delivery) {
        break;
      }

      await this.attemptEmailDeliveryDocument(
        delivery,
        delivery.retryCount > 0 || delivery.status === 'processing',
      );
      processed += 1;
    }
    return processed;
  }

  public async retryDeliveryManually(deliveryId: string): Promise<NotificationDeliveryDto> {
    if (!mongoose.isValidObjectId(deliveryId)) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid delivery ID');
    }
    const delivery = await NotificationDeliveryModel.findById(deliveryId).exec();
    if (!delivery) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Notification delivery record not found');
    }
    if (delivery.channel !== 'email') {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Only email deliveries can be retried');
    }
    if (
      delivery.status === 'delivered' ||
      delivery.status === 'sent' ||
      delivery.status === 'cancelled'
    ) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        `Cannot retry a delivery already in "${delivery.status}" state`,
      );
    }

    delivery.status = 'processing';
    delivery.lockedAt = new Date();
    delivery.workerId = this.workerId;
    if (delivery.retryCount >= delivery.maxRetries) {
      delivery.maxRetries = delivery.retryCount + 1;
    }
    await delivery.save();

    const updated = await this.attemptEmailDeliveryDocument(delivery, true);
    return mapDeliveryToDto(updated);
  }

  public async cancelDelivery(
    deliveryId: string,
    reason = 'Cancelled by administrator',
  ): Promise<NotificationDeliveryDto> {
    if (!mongoose.isValidObjectId(deliveryId)) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid delivery ID');
    }
    const delivery = await NotificationDeliveryModel.findOneAndUpdate(
      {
        _id: new mongoose.Types.ObjectId(deliveryId),
        status: { $in: ['queued', 'failed', 'processing'] },
      },
      {
        $set: {
          status: 'cancelled',
          nextRetryAt: null,
          lockedAt: null,
          cancelledAt: new Date(),
          cancelledReason: reason.trim().slice(0, 240),
        },
      },
      { returnDocument: 'after' },
    ).exec();

    if (!delivery) {
      throw new ApiError(
        HTTP_STATUS.NOT_FOUND,
        'Queued or retryable notification delivery record not found',
      );
    }
    return mapDeliveryToDto(delivery);
  }

  private async executeOutboxJob(job: INotificationOutboxDocument): Promise<void> {
    try {
      const templateDoc = await notificationTemplateService.getTemplateByKey(job.eventKey);
      const seed = BUILTIN_TEMPLATE_MAP.get(job.eventKey);
      const isEnabled = templateDoc ? templateDoc.isEnabled : true;

      if (!isEnabled) {
        job.status = 'processed';
        job.processedAt = new Date();
        job.lockedAt = null;
        job.lockedBy = null;
        await job.save();
        return;
      }

      const payload = (job.payload ?? {}) as {
        vars?: Record<string, string | number | boolean | null | undefined>;
        details?: ReadonlyArray<{ readonly label: string; readonly value: string }>;
        actionUrl?: string | null;
        title?: string | null;
        message?: string | null;
        description?: string | null;
        category?: NotificationCategory | null;
        priority?: NotificationPriority | null;
        metadata?: Record<string, unknown>;
        skipInApp?: boolean;
        skipEmail?: boolean;
      };

      const category: NotificationCategory =
        payload.category ?? templateDoc?.category ?? seed?.category ?? 'system';
      const messageClass: NotificationMessageClass =
        templateDoc?.messageClass ?? seed?.messageClass ?? 'transactional';
      const channels = {
        inApp:
          !payload.skipInApp &&
          (templateDoc ? templateDoc.channels.inApp : (seed?.channels.inApp ?? true)),
        email:
          !payload.skipEmail &&
          (templateDoc ? templateDoc.channels.email : (seed?.channels.email ?? false)),
      };

      if (job.targetAudience === 'admin_permission' && job.requiredPermission) {
        await this.dispatchToAuthorizedAdmins(job, payload, category, channels);
      } else if (job.recipientUserId) {
        await this.dispatchToSingleUser(
          job,
          job.recipientUserId.toString(),
          payload,
          category,
          messageClass,
          channels,
        );
      }

      job.status = 'processed';
      job.processedAt = new Date();
      job.lockedAt = null;
      job.lockedBy = null;
      job.lastError = null;
      await job.save();
    } catch (error) {
      const msg = error instanceof Error ? error.message.slice(0, 480) : 'Outbox processing error';
      const exhausted = job.attempts >= job.maxAttempts;
      job.status = exhausted ? 'dead_letter' : 'failed';
      job.lastError = msg;
      job.lockedAt = null;
      job.lockedBy = null;
      job.nextAttemptAt = exhausted
        ? job.nextAttemptAt
        : new Date(Date.now() + this.computeBackoffMs(job.attempts));
      await job.save();
    }
  }

  private async dispatchToAuthorizedAdmins(
    job: INotificationOutboxDocument,
    payload: {
      vars?: Record<string, string | number | boolean | null | undefined>;
      details?: ReadonlyArray<{ readonly label: string; readonly value: string }>;
      actionUrl?: string | null;
      title?: string | null;
      message?: string | null;
      priority?: NotificationPriority | null;
      metadata?: Record<string, unknown>;
    },
    category: NotificationCategory,
    channels: { readonly inApp: boolean; readonly email: boolean },
  ): Promise<void> {
    const staffUsers = await UserModel.find({
      accountStatus: 'active',
      roles: { $in: [...ADMIN_PANEL_ROLES] },
    })
      .select('_id firstName lastName email roles preferences notificationPreferences')
      .lean<UserDocument[]>()
      .exec();

    const requiredPerm = job.requiredPermission as Permission;
    const eligibleStaff = staffUsers.filter((staff) =>
      permissionService.hasPermission(
        permissionService.getPermissionsForRoles(extractUserRoles(staff)),
        requiredPerm,
      ),
    );

    const templateDoc = await notificationTemplateService.getTemplateByKey(job.eventKey);
    const rendered = renderNotificationTemplate(
      {
        templateKey: job.eventKey,
        recipientName: 'Operations Team',
        vars: payload.vars ?? {},
        details: payload.details,
        actionUrl: payload.actionUrl,
        titleOverride: payload.title ?? templateDoc?.titleTemplate,
        subjectOverride: templateDoc?.subjectTemplate,
        messageClass: 'transactional',
      },
      templateDoc
        ? {
            subjectTemplate: templateDoc.subjectTemplate,
            titleTemplate: templateDoc.titleTemplate,
          }
        : undefined,
    );

    const finalTitle = payload.title?.trim() || rendered.title;
    const finalMessage = payload.message?.trim() || rendered.message;

    for (const adminUser of eligibleStaff) {
      const adminId = adminUser._id.toString();
      if (channels.inApp) {
        await this.createInAppIdempotent({
          outbox: job,
          userId: adminId,
          category,
          title: finalTitle,
          message: finalMessage,
          description: null,
          priority: payload.priority ?? 'high',
          actionUrl: payload.actionUrl ?? null,
          metadata: payload.metadata ?? {},
          idempotencyKey: `${job.idempotencyKey}:in_app:${adminId}`,
        });
      }
      if (
        channels.email &&
        adminUser.email &&
        adminUser.notificationPreferences?.emailNotifications !== false
      ) {
        await this.queueAndSendEmailIdempotent({
          outbox: job,
          user: adminUser,
          category,
          messageClass: 'transactional',
          vars: payload.vars ?? {},
          details: payload.details ?? [],
          actionUrl: payload.actionUrl ?? null,
          idempotencyKey: `${job.idempotencyKey}:email:${adminId}`,
          subjectOverride: templateDoc?.subjectTemplate,
          titleOverride: payload.title ?? templateDoc?.titleTemplate,
        });
      }
    }
  }

  private async dispatchToSingleUser(
    job: INotificationOutboxDocument,
    userId: string,
    payload: {
      vars?: Record<string, string | number | boolean | null | undefined>;
      details?: ReadonlyArray<{ readonly label: string; readonly value: string }>;
      actionUrl?: string | null;
      title?: string | null;
      message?: string | null;
      description?: string | null;
      priority?: NotificationPriority | null;
      metadata?: Record<string, unknown>;
    },
    category: NotificationCategory,
    messageClass: NotificationMessageClass,
    channels: { readonly inApp: boolean; readonly email: boolean },
  ): Promise<void> {
    const user = await UserModel.findById(userId)
      .select('_id firstName lastName email accountStatus preferences notificationPreferences')
      .lean<UserDocument>()
      .exec();

    if (!user || user.accountStatus === 'disabled') {
      return;
    }

    const templateDoc = await notificationTemplateService.getTemplateByKey(job.eventKey);
    const seed = BUILTIN_TEMPLATE_MAP.get(job.eventKey);
    const rendered = renderNotificationTemplate(
      {
        templateKey: job.eventKey,
        recipientName: user.firstName,
        vars: payload.vars ?? {},
        details: payload.details,
        actionUrl: payload.actionUrl,
        titleOverride: payload.title ?? templateDoc?.titleTemplate,
        subjectOverride: templateDoc?.subjectTemplate,
        messageClass,
      },
      templateDoc
        ? {
            subjectTemplate: templateDoc.subjectTemplate,
            titleTemplate: templateDoc.titleTemplate,
          }
        : undefined,
    );

    const finalTitle = payload.title?.trim() || rendered.title;
    const finalMessage = payload.message?.trim() || rendered.message;

    const allowInApp = channels.inApp && this.shouldDeliverInApp(user, category, messageClass);
    if (allowInApp) {
      await this.createInAppIdempotent({
        outbox: job,
        userId,
        category,
        title: finalTitle,
        message: finalMessage,
        description: payload.description ?? null,
        priority: payload.priority ?? seed?.priority ?? 'normal',
        actionUrl: payload.actionUrl ?? null,
        metadata: payload.metadata ?? {},
        idempotencyKey: `${job.idempotencyKey}:in_app:${userId}`,
      });
    }

    const allowEmail = channels.email && this.shouldDeliverEmail(user, category, messageClass);
    if (channels.email && !allowEmail) {
      // Promotional opt-outs must never send emails; optional transactional opt-outs also suppressed cleanly
      return;
    }

    if (allowEmail) {
      await this.queueAndSendEmailIdempotent({
        outbox: job,
        user,
        category,
        messageClass,
        vars: payload.vars ?? {},
        details: payload.details ?? [],
        actionUrl: payload.actionUrl ?? null,
        idempotencyKey: `${job.idempotencyKey}:email:${userId}`,
        subjectOverride: templateDoc?.subjectTemplate,
        titleOverride: payload.title ?? templateDoc?.titleTemplate,
      });
    }
  }

  private async createInAppIdempotent(input: {
    readonly outbox: INotificationOutboxDocument;
    readonly userId: string;
    readonly category: NotificationCategory;
    readonly title: string;
    readonly message: string;
    readonly description: string | null;
    readonly priority: NotificationPriority;
    readonly actionUrl: string | null;
    readonly metadata: Record<string, unknown>;
    readonly idempotencyKey: string;
  }): Promise<void> {
    const existingDelivery = await NotificationDeliveryModel.findOne({
      idempotencyKey: input.idempotencyKey,
    })
      .select('_id')
      .lean()
      .exec();
    if (existingDelivery) {
      return;
    }

    const notification = await notificationService.emitInAppNotification({
      userId: input.userId,
      eventType: input.outbox.eventKey as NotificationEventKey,
      category: input.category,
      title: input.title,
      message: input.message,
      description: input.description,
      entityType: input.outbox.aggregateType as NotificationRelatedEntityType,
      entityId: input.outbox.aggregateId,
      actionUrl: input.actionUrl,
      priority: input.priority,
      metadata: input.metadata,
    });

    if (!notification) {
      return;
    }

    try {
      await NotificationDeliveryModel.create({
        outboxEventId: input.outbox._id,
        notificationId: new mongoose.Types.ObjectId(notification.id),
        eventKey: input.outbox.eventKey,
        category: input.category,
        recipientUser: new mongoose.Types.ObjectId(input.userId),
        recipientEmail: null,
        channel: 'in_app',
        messageClass: 'transactional',
        templateKey: input.outbox.eventKey,
        deliveryProvider: 'in_app',
        status: 'delivered',
        retryCount: 0,
        maxRetries: 0,
        idempotencyKey: input.idempotencyKey,
        payloadSnapshot: { title: input.title },
        sentAt: new Date(),
        deliveredAt: new Date(),
      });
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        await InAppNotificationModel.deleteOne({ _id: notification.id }).exec();
        return;
      }
      throw error;
    }
  }

  private async queueAndSendEmailIdempotent(input: {
    readonly outbox: INotificationOutboxDocument;
    readonly user: UserDocument;
    readonly category: NotificationCategory;
    readonly messageClass: NotificationMessageClass;
    readonly vars: Record<string, string | number | boolean | null | undefined>;
    readonly details: ReadonlyArray<{ readonly label: string; readonly value: string }>;
    readonly actionUrl: string | null;
    readonly idempotencyKey: string;
    readonly subjectOverride?: string;
    readonly titleOverride?: string;
  }): Promise<void> {
    const existing = await NotificationDeliveryModel.findOne({
      idempotencyKey: input.idempotencyKey,
    }).exec();
    if (existing) {
      return;
    }

    const email = input.user.email.trim().toLowerCase();
    const provider = emailProviderRegistry.getActiveProvider();

    const suppression = await EmailSuppressionModel.findOne({ email, active: true }).lean().exec();
    if (suppression && input.messageClass !== 'security') {
      await NotificationDeliveryModel.create({
        outboxEventId: input.outbox._id,
        eventKey: input.outbox.eventKey,
        category: input.category,
        recipientUser: input.user._id,
        recipientEmail: email,
        channel: 'email',
        messageClass: input.messageClass,
        templateKey: input.outbox.eventKey,
        deliveryProvider: provider.providerName,
        status: 'suppressed',
        retryCount: 0,
        maxRetries: envConfig.notificationMaxRetries,
        failureReason: `Email suppressed due to ${suppression.reason}`,
        idempotencyKey: input.idempotencyKey,
        payloadSnapshot: {},
      }).catch(() => undefined);
      return;
    }

    const unsubscribeToken =
      input.messageClass === 'marketing'
        ? createSignedUnsubscribeToken(input.user._id.toString(), 'marketing')
        : null;
    const unsubscribeUrl = unsubscribeToken
      ? `${envConfig.primaryFrontendUrl}/unsubscribe?token=${encodeURIComponent(unsubscribeToken)}`
      : null;

    let deliveryDoc: INotificationDeliveryDocument;
    try {
      deliveryDoc = await NotificationDeliveryModel.create({
        outboxEventId: input.outbox._id,
        eventKey: input.outbox.eventKey,
        category: input.category,
        recipientUser: input.user._id,
        recipientEmail: email,
        channel: 'email',
        messageClass: input.messageClass,
        templateKey: input.outbox.eventKey,
        deliveryProvider: provider.providerName,
        status: 'processing',
        retryCount: 0,
        maxRetries: envConfig.notificationMaxRetries,
        lockedAt: new Date(),
        workerId: this.workerId,
        idempotencyKey: input.idempotencyKey,
        payloadSnapshot: {
          recipientName: input.user.firstName,
          vars: input.vars,
          details: input.details,
          actionUrl: input.actionUrl,
          subjectOverride: input.subjectOverride ?? null,
          titleOverride: input.titleOverride ?? null,
          unsubscribeUrl,
        },
      });
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        return;
      }
      throw error;
    }

    await this.attemptEmailDeliveryDocument(deliveryDoc, false);
  }

  private async attemptEmailDeliveryDocument(
    delivery: INotificationDeliveryDocument,
    isRetryAttempt: boolean,
  ): Promise<INotificationDeliveryDocument> {
    const provider = emailProviderRegistry.getActiveProvider();
    const snap = (delivery.payloadSnapshot ?? {}) as {
      recipientName?: string;
      vars?: Record<string, string | number | boolean | null | undefined>;
      details?: ReadonlyArray<{ readonly label: string; readonly value: string }>;
      actionUrl?: string | null;
      subjectOverride?: string | null;
      titleOverride?: string | null;
      unsubscribeUrl?: string | null;
    };

    const rendered = renderNotificationTemplate({
      templateKey: delivery.templateKey,
      recipientName: snap.recipientName || 'Customer',
      vars: snap.vars ?? {},
      details: snap.details,
      actionUrl: snap.actionUrl,
      subjectOverride: snap.subjectOverride ?? undefined,
      titleOverride: snap.titleOverride ?? undefined,
      unsubscribeUrl: snap.unsubscribeUrl ?? undefined,
      messageClass: delivery.messageClass,
    });

    const headers: Record<string, string> = {};
    if (snap.unsubscribeUrl) {
      headers['List-Unsubscribe'] = `<${snap.unsubscribeUrl}>`;
      headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click';
    }

    const result = await provider.sendEmail({
      to: delivery.recipientEmail || '',
      from: envConfig.emailFrom,
      replyTo: envConfig.emailReplyTo || undefined,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      headers: Object.keys(headers).length > 0 ? headers : undefined,
      templateKey: delivery.templateKey,
      actionUrl: rendered.resolvedActionUrl ?? undefined,
      tags: [
        { name: 'event', value: delivery.eventKey },
        { name: 'category', value: delivery.category },
      ],
    });

    delivery.deliveryProvider = result.provider;
    delivery.providerResponseCode = result.responseCode;
    delivery.lockedAt = null;
    delivery.workerId = null;

    if (result.accepted) {
      delivery.status = 'sent';
      delivery.providerMessageId = result.providerMessageId || null;
      delivery.failureReason = null;
      delivery.nextRetryAt = null;
      delivery.sentAt = new Date();
    } else {
      const nextRetryCount = isRetryAttempt ? delivery.retryCount + 1 : delivery.retryCount + 1;
      delivery.retryCount = nextRetryCount;
      delivery.status = 'failed';
      delivery.failureReason = result.failureReason || 'Email provider failed to accept message';
      delivery.nextRetryAt =
        nextRetryCount < delivery.maxRetries
          ? new Date(Date.now() + this.computeBackoffMs(nextRetryCount))
          : null;
    }

    await delivery.save();
    return delivery;
  }

  private shouldDeliverInApp(
    user: UserDocument,
    category: NotificationCategory,
    messageClass: NotificationMessageClass,
  ): boolean {
    if (messageClass === 'security') {
      return true;
    }
    const prefs = user.notificationPreferences;
    if (prefs?.inAppNotifications === false) {
      return false;
    }
    if (category === 'promotions') {
      return Boolean(prefs?.promotionalEmails || user.preferences?.marketingEmails);
    }
    return true;
  }

  private shouldDeliverEmail(
    user: UserDocument,
    category: NotificationCategory,
    messageClass: NotificationMessageClass,
  ): boolean {
    if (messageClass === 'security') {
      return true;
    }
    const prefs = user.notificationPreferences;
    if (messageClass === 'marketing') {
      return Boolean(
        prefs?.promotionalEmails === true ||
        user.preferences?.notifications?.promotions === true ||
        user.preferences?.marketingEmails === true,
      );
    }
    if (prefs?.emailNotifications === false) {
      return false;
    }
    if (category === 'orders' || category === 'payments') {
      return prefs?.orderUpdates !== false;
    }
    if (category === 'shipping') {
      return prefs?.shipmentUpdates !== false;
    }
    if (category === 'returns' || category === 'refunds') {
      return prefs?.returnUpdates !== false;
    }
    if (category === 'support') {
      return prefs?.supportUpdates !== false;
    }
    return true;
  }

  private computeBackoffMs(attemptNumber: number): number {
    const baseMs = envConfig.isTest ? 50 : 15_000;
    const capMs = envConfig.isTest ? 2_000 : 30 * 60 * 1000;
    return Math.min(capMs, baseMs * Math.pow(2, Math.max(0, attemptNumber - 1)));
  }
}

export const notificationDispatcherService = new NotificationDispatcherService();
