import mongoose from 'mongoose';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import {
  mapTemplateToDto,
  NotificationTemplateModel,
  type INotificationTemplateDocument,
} from '../models/notification-template.model';
import { BUILTIN_NOTIFICATION_TEMPLATES } from '../templates/email-template.catalog';
import type { NotificationTemplateDto } from '../types/notification.types';

export class NotificationTemplateService {
  private seeded = false;

  public async ensureSeeded(): Promise<void> {
    if (this.seeded) {
      return;
    }
    const existingKeys = new Set(
      (await NotificationTemplateModel.find({}, { templateKey: 1 }).lean().exec()).map(
        (doc) => doc.templateKey,
      ),
    );

    const missing = BUILTIN_NOTIFICATION_TEMPLATES.filter(
      (tpl) => !existingKeys.has(tpl.templateKey),
    );

    if (missing.length > 0) {
      await NotificationTemplateModel.insertMany(
        missing.map((tpl) => ({
          templateKey: tpl.templateKey,
          eventKey: tpl.eventKey,
          name: tpl.name,
          description: tpl.description,
          category: tpl.category,
          messageClass: tpl.messageClass,
          channels: { inApp: tpl.channels.inApp, email: tpl.channels.email },
          isEnabled: true,
          subjectTemplate: tpl.subjectTemplate,
          titleTemplate: tpl.titleTemplate,
        })),
        { ordered: false },
      ).catch(() => undefined);
    }
    this.seeded = true;
  }

  public resetSeedCacheForTest(): void {
    this.seeded = false;
  }

  public async getTemplateByKey(
    templateKey: string,
  ): Promise<INotificationTemplateDocument | null> {
    await this.ensureSeeded();
    return NotificationTemplateModel.findOne({ templateKey }).exec();
  }

  public async listTemplates(filters?: {
    readonly category?: string;
    readonly search?: string;
  }): Promise<readonly NotificationTemplateDto[]> {
    await this.ensureSeeded();
    const query: Record<string, unknown> = {};
    if (filters?.category) {
      query['category'] = filters.category;
    }
    if (filters?.search) {
      const rx = new RegExp(filters.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      query['$or'] = [{ templateKey: rx }, { name: rx }, { eventKey: rx }];
    }

    const docs = await NotificationTemplateModel.find(query)
      .sort({ category: 1, templateKey: 1 })
      .exec();
    return docs.map(mapTemplateToDto);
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
    await this.ensureSeeded();
    const filter = mongoose.isValidObjectId(templateKeyOrId)
      ? { _id: new mongoose.Types.ObjectId(templateKeyOrId) }
      : { templateKey: templateKeyOrId.trim() };

    const updateSet: Record<string, unknown> = {
      updatedBy: mongoose.isValidObjectId(actorUserId)
        ? new mongoose.Types.ObjectId(actorUserId)
        : null,
    };

    if (typeof input.isEnabled === 'boolean') {
      updateSet['isEnabled'] = input.isEnabled;
    }
    if (typeof input.channels?.inApp === 'boolean') {
      updateSet['channels.inApp'] = input.channels.inApp;
    }
    if (typeof input.channels?.email === 'boolean') {
      updateSet['channels.email'] = input.channels.email;
    }
    if (typeof input.subjectTemplate === 'string' && input.subjectTemplate.trim()) {
      updateSet['subjectTemplate'] = input.subjectTemplate.trim().slice(0, 220);
    }
    if (typeof input.titleTemplate === 'string' && input.titleTemplate.trim()) {
      updateSet['titleTemplate'] = input.titleTemplate.trim().slice(0, 180);
    }
    if (typeof input.description === 'string') {
      updateSet['description'] = input.description.trim().slice(0, 400);
    }

    const updated = await NotificationTemplateModel.findOneAndUpdate(
      filter,
      { $set: updateSet },
      { returnDocument: 'after' },
    ).exec();

    if (!updated) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Notification template not found');
    }

    return mapTemplateToDto(updated);
  }
}

export const notificationTemplateService = new NotificationTemplateService();
