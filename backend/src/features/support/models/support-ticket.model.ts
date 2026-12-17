import { Schema, model, type Document, type Types } from 'mongoose';
import { envConfig } from '../../../config/env.config';
import { localStorageProvider } from '../../../storage/local-storage.provider';
import {
  SUPPORT_TICKET_CATEGORIES,
  SUPPORT_TICKET_PRIORITIES,
  SUPPORT_TICKET_STATUSES,
  type PrivateAttachmentDto,
  type SupportTicketAdminDto,
  type SupportTicketCategory,
  type SupportTicketCustomerDto,
  type SupportTicketInternalNoteDto,
  type SupportTicketMessageDto,
  type SupportTicketPriority,
  type SupportTicketStatus,
} from '../types/support.types';

export interface ISupportAttachmentSubdoc {
  _id: Types.ObjectId;
  fileName: string;
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
  uploadedBy: Types.ObjectId;
  createdAt: Date;
}

export interface ISupportMessageSubdoc {
  _id: Types.ObjectId;
  sender: Types.ObjectId | null;
  senderRole: 'customer' | 'support' | 'admin' | 'system';
  senderName: string;
  message: string;
  attachments: ISupportAttachmentSubdoc[];
  createdAt: Date;
}

export interface ISupportInternalNoteSubdoc {
  _id: Types.ObjectId;
  author: Types.ObjectId | null;
  authorName: string;
  note: string;
  createdAt: Date;
}

export interface ISupportTicketDocument extends Document {
  ticketNumber: string;
  customer: Types.ObjectId;
  relatedOrder: Types.ObjectId | null;
  relatedOrderNumber: string | null;
  subject: string;
  description: string;
  category: SupportTicketCategory;
  priority: SupportTicketPriority;
  status: SupportTicketStatus;
  assignedAgent: Types.ObjectId | null;
  attachments: ISupportAttachmentSubdoc[];
  messages: ISupportMessageSubdoc[];
  internalNotes: ISupportInternalNoteSubdoc[];
  resolution: {
    summary: string | null;
    resolvedBy: Types.ObjectId | null;
    resolvedAt: Date | null;
  } | null;
  resolvedAt: Date | null;
  closedAt: Date | null;
  reopenedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const SupportAttachmentSchema = new Schema<ISupportAttachmentSubdoc>(
  {
    fileName: { type: String, required: true, trim: true, maxlength: 200 },
    storageKey: { type: String, required: true, trim: true, maxlength: 300 },
    mimeType: { type: String, required: true, trim: true, maxlength: 100 },
    sizeBytes: { type: Number, required: true, min: 1 },
    uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    createdAt: { type: Date, default: () => new Date() },
  },
  { _id: true },
);

const SupportMessageSchema = new Schema<ISupportMessageSubdoc>(
  {
    sender: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    senderRole: {
      type: String,
      enum: ['customer', 'support', 'admin', 'system'],
      required: true,
    },
    senderName: { type: String, required: true, trim: true, maxlength: 120 },
    message: { type: String, required: true, trim: true, maxlength: 4000 },
    attachments: { type: [SupportAttachmentSchema], default: [] },
    createdAt: { type: Date, default: () => new Date() },
  },
  { _id: true },
);

const SupportInternalNoteSchema = new Schema<ISupportInternalNoteSubdoc>(
  {
    author: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    authorName: { type: String, required: true, trim: true, maxlength: 120 },
    note: { type: String, required: true, trim: true, maxlength: 2000 },
    createdAt: { type: Date, default: () => new Date() },
  },
  { _id: true },
);

const SupportTicketSchema = new Schema<ISupportTicketDocument>(
  {
    ticketNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
    },
    customer: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    relatedOrder: {
      type: Schema.Types.ObjectId,
      ref: 'Order',
      default: null,
      index: true,
    },
    relatedOrderNumber: {
      type: String,
      trim: true,
      uppercase: true,
      default: null,
    },
    subject: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, required: true, trim: true, maxlength: 5000 },
    category: {
      type: String,
      enum: SUPPORT_TICKET_CATEGORIES,
      required: true,
      index: true,
    },
    priority: {
      type: String,
      enum: SUPPORT_TICKET_PRIORITIES,
      default: 'normal',
      index: true,
    },
    status: {
      type: String,
      enum: SUPPORT_TICKET_STATUSES,
      default: 'open',
      index: true,
    },
    assignedAgent: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    attachments: { type: [SupportAttachmentSchema], default: [] },
    messages: { type: [SupportMessageSchema], default: [] },
    internalNotes: { type: [SupportInternalNoteSchema], default: [] },
    resolution: {
      type: {
        summary: { type: String, trim: true, default: null, maxlength: 2000 },
        resolvedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
        resolvedAt: { type: Date, default: null },
      },
      default: null,
    },
    resolvedAt: { type: Date, default: null },
    closedAt: { type: Date, default: null },
    reopenedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    collection: 'support_tickets',
  },
);

SupportTicketSchema.index({ customer: 1, createdAt: -1 });
SupportTicketSchema.index({ status: 1, priority: 1, updatedAt: -1 });

export const SupportTicketModel = model<ISupportTicketDocument>(
  'SupportTicket',
  SupportTicketSchema,
);

const REOPEN_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;

function mapAttachment(
  ticketId: string,
  att: ISupportAttachmentSubdoc,
  isAdminRoute: boolean,
): PrivateAttachmentDto {
  const attId = att._id.toString();
  const { exp, sig } = localStorageProvider.signPrivateAttachmentQuery({
    storageKey: att.storageKey,
    resourceId: ticketId,
  });
  const basePath = isAdminRoute
    ? `/api/${envConfig.apiVersion}/admin/support/tickets/${ticketId}/attachments/${attId}`
    : `/api/${envConfig.apiVersion}/support/tickets/${ticketId}/attachments/${attId}`;
  return {
    id: attId,
    fileName: att.fileName,
    mimeType: att.mimeType,
    sizeBytes: att.sizeBytes,
    accessUrl: `${basePath}?exp=${exp}&sig=${sig}`,
    createdAt: att.createdAt.toISOString(),
  };
}

function mapMessage(
  ticketId: string,
  msg: ISupportMessageSubdoc,
  isAdminRoute: boolean,
): SupportTicketMessageDto {
  return {
    id: msg._id.toString(),
    senderId: msg.sender ? msg.sender.toString() : null,
    senderRole: msg.senderRole,
    senderName: msg.senderName,
    message: msg.message,
    attachments: (msg.attachments ?? []).map((a) => mapAttachment(ticketId, a, isAdminRoute)),
    createdAt: msg.createdAt.toISOString(),
  };
}

export function canCustomerReopenTicket(doc: {
  readonly status: SupportTicketStatus;
  readonly closedAt: Date | null;
}): boolean {
  if (doc.status === 'resolved') {
    return true;
  }
  if (doc.status === 'closed' && doc.closedAt) {
    return Date.now() - doc.closedAt.getTime() <= REOPEN_WINDOW_MS;
  }
  return false;
}

export function mapSupportTicketToCustomerDto(
  doc: ISupportTicketDocument,
  assignedAgentName: string | null = null,
): SupportTicketCustomerDto {
  const id = doc._id.toString();
  return {
    id,
    ticketNumber: doc.ticketNumber,
    subject: doc.subject,
    description: doc.description,
    category: doc.category,
    priority: doc.priority,
    status: doc.status,
    relatedOrderId: doc.relatedOrder ? doc.relatedOrder.toString() : null,
    relatedOrderNumber: doc.relatedOrderNumber ?? null,
    assignedAgentName,
    attachments: (doc.attachments ?? []).map((a) => mapAttachment(id, a, false)),
    messages: (doc.messages ?? []).map((m) => mapMessage(id, m, false)),
    resolution: doc.resolution
      ? {
          summary: doc.resolution.summary ?? null,
          resolvedAt: doc.resolution.resolvedAt ? doc.resolution.resolvedAt.toISOString() : null,
        }
      : null,
    canReopen: canCustomerReopenTicket(doc),
    canClose: doc.status !== 'closed',
    resolvedAt: doc.resolvedAt ? doc.resolvedAt.toISOString() : null,
    closedAt: doc.closedAt ? doc.closedAt.toISOString() : null,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export function mapSupportTicketToAdminDto(input: {
  readonly doc: ISupportTicketDocument;
  readonly customerName: string;
  readonly customerEmail: string;
  readonly assignedAgentName: string | null;
  readonly relatedOrderSummary: SupportTicketAdminDto['relatedOrderSummary'];
}): SupportTicketAdminDto {
  const { doc } = input;
  const id = doc._id.toString();
  const base = mapSupportTicketToCustomerDto(doc, input.assignedAgentName);
  const notes: SupportTicketInternalNoteDto[] = (doc.internalNotes ?? []).map((n) => ({
    id: n._id.toString(),
    authorId: n.author ? n.author.toString() : null,
    authorName: n.authorName,
    note: n.note,
    createdAt: n.createdAt.toISOString(),
  }));

  return {
    ...base,
    attachments: (doc.attachments ?? []).map((a) => mapAttachment(id, a, true)),
    messages: (doc.messages ?? []).map((m) => mapMessage(id, m, true)),
    customer: {
      id: doc.customer.toString(),
      name: input.customerName,
      email: input.customerEmail,
    },
    assignedAgentId: doc.assignedAgent ? doc.assignedAgent.toString() : null,
    relatedOrderSummary: input.relatedOrderSummary,
    internalNotes: notes,
  };
}
