import { Schema, model, type Document, type Types } from 'mongoose';
import type {
  NotificationCategory,
  NotificationMessageClass,
  NotificationTemplateDto,
} from '../types/notification.types';

export interface INotificationTemplateDocument extends Document {
  templateKey: string;
  eventKey: string;
  name: string;
  description: string;
  category: NotificationCategory;
  messageClass: NotificationMessageClass;
  channels: {
    inApp: boolean;
    email: boolean;
  };
  isEnabled: boolean;
  subjectTemplate: string;
  titleTemplate: string;
  updatedBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const NotificationTemplateSchema = new Schema<INotificationTemplateDocument>(
  {
    templateKey: { type: String, required: true, trim: true, maxlength: 100 },
    eventKey: { type: String, required: true, trim: true, maxlength: 100, index: true },
    name: { type: String, required: true, trim: true, maxlength: 140 },
    description: { type: String, default: '', trim: true, maxlength: 400 },
    category: {
      type: String,
      enum: [
        'account',
        'security',
        'orders',
        'payments',
        'shipping',
        'returns',
        'refunds',
        'support',
        'promotions',
        'system',
      ],
      required: true,
      index: true,
    },
    messageClass: {
      type: String,
      enum: ['transactional', 'marketing', 'security'],
      default: 'transactional',
    },
    channels: {
      inApp: { type: Boolean, default: true },
      email: { type: Boolean, default: true },
    },
    isEnabled: { type: Boolean, default: true, index: true },
    subjectTemplate: { type: String, required: true, trim: true, maxlength: 220 },
    titleTemplate: { type: String, required: true, trim: true, maxlength: 180 },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  {
    timestamps: true,
    collection: 'notification_templates',
  },
);

NotificationTemplateSchema.index({ templateKey: 1 }, { unique: true });

export const NotificationTemplateModel = model<INotificationTemplateDocument>(
  'NotificationTemplate',
  NotificationTemplateSchema,
);

export function mapTemplateToDto(doc: INotificationTemplateDocument): NotificationTemplateDto {
  return {
    id: doc._id.toString(),
    templateKey: doc.templateKey,
    eventKey: doc.eventKey,
    name: doc.name,
    description: doc.description || '',
    category: doc.category,
    messageClass: doc.messageClass,
    channels: {
      inApp: Boolean(doc.channels?.inApp ?? true),
      email: Boolean(doc.channels?.email ?? true),
    },
    isEnabled: Boolean(doc.isEnabled),
    subjectTemplate: doc.subjectTemplate,
    titleTemplate: doc.titleTemplate,
    updatedAt: doc.updatedAt.toISOString(),
  };
}
