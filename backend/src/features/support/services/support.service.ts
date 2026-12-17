import crypto from 'node:crypto';
import type { Request } from 'express';
import mongoose from 'mongoose';
import type { AuthorizedSubject } from '../../../authorization/types/authorization.types';
import { recordSecurityAuditEvent } from '../../../authorization/utils/authorization.utils';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { UserModel } from '../../../modules/users/models/user.model';
import {
  SUPPORT_MAX_ATTACHMENTS,
  validatePrivateAttachmentBuffer,
} from '../../../storage/image-upload.util';
import { localStorageProvider } from '../../../storage/local-storage.provider';
import { ApiError } from '../../../utils/api-error.util';
import { buildPaginationMeta } from '../../../utils/pagination.util';
import { paiseToRupees } from '../../cart/config/cart-rules.config';
import { notificationService } from '../../notifications/services/notification.service';
import { notificationDispatcherService } from '../../notifications/services/notification-dispatcher.service';
import { OrderModel, type IOrderDocument } from '../../orders/models/order.model';
import {
  canCustomerReopenTicket,
  mapSupportTicketToAdminDto,
  mapSupportTicketToCustomerDto,
  SupportTicketModel,
  type ISupportAttachmentSubdoc,
  type ISupportTicketDocument,
} from '../models/support-ticket.model';
import {
  canTransitionSupportTicketStatus,
  type AdminSupportListResponseDto,
  type CustomerSupportListResponseDto,
  type SupportTicketAdminDto,
  type SupportTicketCategory,
  type SupportTicketCustomerDto,
  type SupportTicketPriority,
  type SupportTicketStatus,
} from '../types/support.types';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function generateTicketNumber(): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randomPart = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `TKT-${datePart}-${randomPart}`;
}

export interface UploadedAttachmentInput {
  readonly originalname: string;
  readonly mimetype: string;
  readonly buffer: Buffer;
}

export class SupportService {
  private async saveTicketAttachments(
    files: readonly UploadedAttachmentInput[],
    uploaderId: string,
  ): Promise<ISupportAttachmentSubdoc[]> {
    if (files.length === 0) {
      return [];
    }
    if (files.length > SUPPORT_MAX_ATTACHMENTS) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `At most ${SUPPORT_MAX_ATTACHMENTS} attachments are permitted per request.`,
      );
    }

    const storedKeys: string[] = [];
    const subdocs: ISupportAttachmentSubdoc[] = [];

    try {
      for (const file of files) {
        const validated = validatePrivateAttachmentBuffer({
          originalName: file.originalname,
          declaredMimeType: file.mimetype,
          buffer: file.buffer,
          allowPdf: true,
          label: 'Support attachment',
        });
        const stored = await localStorageProvider.savePrivateAttachment({
          bucket: 'support',
          buffer: validated.buffer,
          extension: validated.extension,
          mimeType: validated.mimeType,
        });
        storedKeys.push(stored.storageKey);
        subdocs.push({
          _id: new mongoose.Types.ObjectId(),
          fileName: (file.originalname || `attachment${validated.extension}`).slice(0, 180),
          storageKey: stored.storageKey,
          mimeType: stored.mimeType,
          sizeBytes: stored.sizeBytes,
          uploadedBy: new mongoose.Types.ObjectId(uploaderId),
          createdAt: new Date(),
        });
      }
      return subdocs;
    } catch (err) {
      for (const key of storedKeys) {
        await localStorageProvider.deletePrivateAttachment(key).catch(() => undefined);
      }
      throw err;
    }
  }

  private async resolveRelatedOrderForCustomer(
    customerId: string,
    orderIdentifier: string | null,
  ): Promise<IOrderDocument | null> {
    if (!orderIdentifier) {
      return null;
    }
    const filter = mongoose.isValidObjectId(orderIdentifier)
      ? {
          _id: new mongoose.Types.ObjectId(orderIdentifier),
          user: new mongoose.Types.ObjectId(customerId),
        }
      : {
          orderNumber: orderIdentifier.trim().toUpperCase(),
          user: new mongoose.Types.ObjectId(customerId),
        };
    const order = await OrderModel.findOne(filter).exec();
    if (!order) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Related order was not found for your account.');
    }
    return order;
  }

  private async findTicketByIdentifier(identifier: string): Promise<ISupportTicketDocument | null> {
    const trimmed = identifier.trim();
    if (!trimmed) {
      return null;
    }
    if (mongoose.isValidObjectId(trimmed)) {
      return SupportTicketModel.findById(trimmed).exec();
    }
    return SupportTicketModel.findOne({ ticketNumber: trimmed.toUpperCase() }).exec();
  }

  private async hydrateAdminTicket(doc: ISupportTicketDocument): Promise<SupportTicketAdminDto> {
    const [customerDoc, agentDoc, orderDoc] = await Promise.all([
      UserModel.findById(doc.customer).select('firstName lastName email').lean(),
      doc.assignedAgent
        ? UserModel.findById(doc.assignedAgent).select('firstName lastName email').lean()
        : null,
      doc.relatedOrder
        ? OrderModel.findById(doc.relatedOrder)
            .select(
              'orderNumber fulfillmentStatus pricing.grandTotalPaise paymentSnapshot.status createdAt',
            )
            .lean()
        : null,
    ]);

    const customerName = customerDoc
      ? `${customerDoc.firstName} ${customerDoc.lastName}`.trim() || customerDoc.email
      : 'Customer';
    const customerEmail = customerDoc?.email ?? '';
    const assignedAgentName = agentDoc
      ? `${agentDoc.firstName} ${agentDoc.lastName}`.trim() || agentDoc.email
      : null;

    return mapSupportTicketToAdminDto({
      doc,
      customerName,
      customerEmail,
      assignedAgentName,
      relatedOrderSummary: orderDoc
        ? {
            id: orderDoc._id.toString(),
            orderNumber: orderDoc.orderNumber,
            fulfillmentStatus: orderDoc.fulfillmentStatus,
            grandTotal: paiseToRupees(orderDoc.pricing.grandTotalPaise),
            paymentStatus: orderDoc.paymentSnapshot.status,
            createdAt: orderDoc.createdAt.toISOString(),
          }
        : null,
    });
  }

  private async hydrateCustomerTicket(
    doc: ISupportTicketDocument,
  ): Promise<SupportTicketCustomerDto> {
    const agentDoc = doc.assignedAgent
      ? await UserModel.findById(doc.assignedAgent).select('firstName lastName').lean()
      : null;
    const agentName = agentDoc ? `${agentDoc.firstName} ${agentDoc.lastName}`.trim() : null;
    return mapSupportTicketToCustomerDto(doc, agentName);
  }

  public async createCustomerTicket(
    actor: AuthorizedSubject,
    input: {
      readonly subject: string;
      readonly description: string;
      readonly category: SupportTicketCategory;
      readonly priority: SupportTicketPriority;
      readonly orderIdentifier: string | null;
      readonly files: readonly UploadedAttachmentInput[];
    },
    req: Request,
  ): Promise<SupportTicketCustomerDto> {
    const [customerUser, relatedOrder] = await Promise.all([
      UserModel.findById(actor.id).select('firstName lastName email').lean(),
      this.resolveRelatedOrderForCustomer(actor.id, input.orderIdentifier),
    ]);

    const attachments = await this.saveTicketAttachments(input.files, actor.id);
    const senderName = customerUser
      ? `${customerUser.firstName} ${customerUser.lastName}`.trim() || customerUser.email
      : 'Customer';

    const ticket = await SupportTicketModel.create({
      ticketNumber: generateTicketNumber(),
      customer: new mongoose.Types.ObjectId(actor.id),
      relatedOrder: relatedOrder ? relatedOrder._id : null,
      relatedOrderNumber: relatedOrder ? relatedOrder.orderNumber : null,
      subject: input.subject,
      description: input.description,
      category: input.category,
      priority: input.priority,
      status: 'open',
      attachments,
      messages: [
        {
          _id: new mongoose.Types.ObjectId(),
          sender: new mongoose.Types.ObjectId(actor.id),
          senderRole: 'customer',
          senderName,
          message: input.description,
          attachments: [],
          createdAt: new Date(),
        },
      ],
    });

    await Promise.all([
      notificationService.emitInAppNotification({
        userId: actor.id,
        eventType: 'support_ticket_created',
        title: `Support ticket ${ticket.ticketNumber} created`,
        message: `Your request "${ticket.subject}" has been logged with status Open.`,
        entityType: 'support_ticket',
        entityId: ticket._id.toString(),
        actionUrl: `/account/support/${ticket._id.toString()}`,
      }),
      notificationDispatcherService.publishUserNotificationSafely({
        eventKey: 'support.ticket_created',
        userId: actor.id,
        aggregateType: 'support_ticket',
        aggregateId: ticket._id.toString(),
        idempotencyKey: `support.ticket_created:${ticket._id.toString()}`,
        vars: { ticketNumber: ticket.ticketNumber, subject: ticket.subject },
        actionUrl: `/account/support/${ticket._id.toString()}`,
        skipInApp: true,
      }),
      notificationDispatcherService.publishAdminAlertSafely({
        eventKey: 'support.ticket_created',
        requiredPermission: 'support:read',
        aggregateType: 'support_ticket',
        aggregateId: ticket._id.toString(),
        idempotencyKey: `admin.support.ticket_created:${ticket._id.toString()}`,
        vars: { ticketNumber: ticket.ticketNumber, subject: ticket.subject },
        title: `New support ticket ${ticket.ticketNumber}`,
        message: `Customer opened ticket ${ticket.ticketNumber}: "${ticket.subject}".`,
        actionUrl: `/admin/support/${ticket._id.toString()}`,
      }),
      recordSecurityAuditEvent(req, {
        eventType: 'support_ticket_created',
        actorUserId: actor.id,
        action: 'customer_create_support_ticket',
        targetResource: `support_ticket:${ticket._id.toString()}`,
        outcome: 'success',
        reason: `Created ${ticket.ticketNumber} (${ticket.category}, ${ticket.priority})`,
      }),
    ]);

    return mapSupportTicketToCustomerDto(ticket, null);
  }

  public async listCustomerTickets(
    customerId: string,
    query: {
      readonly page: number;
      readonly limit: number;
      readonly status?: SupportTicketStatus;
      readonly category?: SupportTicketCategory;
      readonly priority?: SupportTicketPriority;
      readonly search?: string;
    },
  ): Promise<CustomerSupportListResponseDto> {
    const filter: Record<string, unknown> = {
      customer: new mongoose.Types.ObjectId(customerId),
    };
    if (query.status) filter['status'] = query.status;
    if (query.category) filter['category'] = query.category;
    if (query.priority) filter['priority'] = query.priority;
    if (query.search) {
      const rx = new RegExp(escapeRegex(query.search), 'i');
      filter['$or'] = [{ ticketNumber: rx }, { subject: rx }, { relatedOrderNumber: rx }];
    }

    const skip = (query.page - 1) * query.limit;
    const [docs, totalItems] = await Promise.all([
      SupportTicketModel.find(filter).sort({ updatedAt: -1 }).skip(skip).limit(query.limit).exec(),
      SupportTicketModel.countDocuments(filter).exec(),
    ]);

    const tickets = await Promise.all(docs.map((doc) => this.hydrateCustomerTicket(doc)));
    return {
      tickets,
      pagination: buildPaginationMeta(query.page, query.limit, totalItems),
    };
  }

  public async getCustomerTicketDetail(
    actor: AuthorizedSubject,
    ticketIdentifier: string,
  ): Promise<SupportTicketCustomerDto> {
    const doc = await this.findTicketByIdentifier(ticketIdentifier);
    if (!doc || doc.customer.toString() !== actor.id) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Support ticket not found');
    }
    return this.hydrateCustomerTicket(doc);
  }

  public async replyAsCustomer(
    actor: AuthorizedSubject,
    ticketIdentifier: string,
    input: {
      readonly message: string;
      readonly files: readonly UploadedAttachmentInput[];
    },
    req: Request,
  ): Promise<SupportTicketCustomerDto> {
    const doc = await this.findTicketByIdentifier(ticketIdentifier);
    if (!doc || doc.customer.toString() !== actor.id) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Support ticket not found');
    }
    if (doc.status === 'closed') {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        'Closed tickets cannot receive replies. Please reopen the ticket first if eligible.',
      );
    }

    const [customerUser, attachments] = await Promise.all([
      UserModel.findById(actor.id).select('firstName lastName email').lean(),
      this.saveTicketAttachments(input.files, actor.id),
    ]);
    const senderName = customerUser
      ? `${customerUser.firstName} ${customerUser.lastName}`.trim() || customerUser.email
      : 'Customer';

    doc.messages.push({
      _id: new mongoose.Types.ObjectId(),
      sender: new mongoose.Types.ObjectId(actor.id),
      senderRole: 'customer',
      senderName,
      message: input.message,
      attachments,
      createdAt: new Date(),
    });

    if (
      doc.status === 'open' ||
      doc.status === 'waiting_for_customer' ||
      doc.status === 'resolved'
    ) {
      doc.status = 'waiting_for_admin';
    }

    await doc.save();

    await recordSecurityAuditEvent(req, {
      eventType: 'support_ticket_replied',
      actorUserId: actor.id,
      action: 'customer_reply_support_ticket',
      targetResource: `support_ticket:${doc._id.toString()}`,
      outcome: 'success',
      reason: `Customer replied on ${doc.ticketNumber}`,
    });

    return this.hydrateCustomerTicket(doc);
  }

  public async closeAsCustomer(
    actor: AuthorizedSubject,
    ticketIdentifier: string,
    req: Request,
  ): Promise<SupportTicketCustomerDto> {
    const doc = await this.findTicketByIdentifier(ticketIdentifier);
    if (!doc || doc.customer.toString() !== actor.id) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Support ticket not found');
    }
    if (doc.status === 'closed') {
      throw new ApiError(HTTP_STATUS.CONFLICT, 'Support ticket is already closed');
    }

    doc.status = 'closed';
    doc.closedAt = new Date();
    await doc.save();

    await recordSecurityAuditEvent(req, {
      eventType: 'support_ticket_closed',
      actorUserId: actor.id,
      action: 'customer_close_support_ticket',
      targetResource: `support_ticket:${doc._id.toString()}`,
      outcome: 'success',
      reason: `Customer closed ${doc.ticketNumber}`,
    });

    return this.hydrateCustomerTicket(doc);
  }

  public async reopenAsCustomer(
    actor: AuthorizedSubject,
    ticketIdentifier: string,
    req: Request,
  ): Promise<SupportTicketCustomerDto> {
    const doc = await this.findTicketByIdentifier(ticketIdentifier);
    if (!doc || doc.customer.toString() !== actor.id) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Support ticket not found');
    }
    if (!canCustomerReopenTicket(doc)) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        'This support ticket is not eligible to be reopened.',
      );
    }

    doc.status = 'open';
    doc.closedAt = null;
    doc.reopenedAt = new Date();
    await doc.save();

    await recordSecurityAuditEvent(req, {
      eventType: 'support_ticket_reopened',
      actorUserId: actor.id,
      action: 'customer_reopen_support_ticket',
      targetResource: `support_ticket:${doc._id.toString()}`,
      outcome: 'success',
      reason: `Customer reopened ${doc.ticketNumber}`,
    });

    return this.hydrateCustomerTicket(doc);
  }

  public async listAdminTickets(query: {
    readonly page: number;
    readonly limit: number;
    readonly status?: SupportTicketStatus;
    readonly priority?: SupportTicketPriority;
    readonly category?: SupportTicketCategory;
    readonly search?: string;
    readonly dateFrom?: string;
    readonly dateTo?: string;
    readonly assignedAgentId?: string;
  }): Promise<AdminSupportListResponseDto> {
    const filter: Record<string, unknown> = {};
    if (query.status) filter['status'] = query.status;
    if (query.priority) filter['priority'] = query.priority;
    if (query.category) filter['category'] = query.category;
    if (query.assignedAgentId && mongoose.isValidObjectId(query.assignedAgentId)) {
      filter['assignedAgent'] = new mongoose.Types.ObjectId(query.assignedAgentId);
    }
    if (query.dateFrom || query.dateTo) {
      const dateRange: Record<string, Date> = {};
      if (query.dateFrom) {
        const from = new Date(query.dateFrom);
        if (!Number.isNaN(from.getTime())) dateRange['$gte'] = from;
      }
      if (query.dateTo) {
        const to = new Date(query.dateTo);
        if (!Number.isNaN(to.getTime())) {
          to.setUTCHours(23, 59, 59, 999);
          dateRange['$lte'] = to;
        }
      }
      if (Object.keys(dateRange).length > 0) filter['createdAt'] = dateRange;
    }
    if (query.search) {
      const rx = new RegExp(escapeRegex(query.search), 'i');
      const matchingUsers = await UserModel.find({
        $or: [{ email: rx }, { firstName: rx }, { lastName: rx }],
      })
        .select('_id')
        .limit(50)
        .lean();
      filter['$or'] = [
        { ticketNumber: rx },
        { subject: rx },
        { relatedOrderNumber: rx },
        ...(matchingUsers.length > 0
          ? [{ customer: { $in: matchingUsers.map((u) => u._id) } }]
          : []),
      ];
    }

    const skip = (query.page - 1) * query.limit;
    const [
      docs,
      totalItems,
      totalTickets,
      openTickets,
      awaitingAdminResponse,
      highPriorityTickets,
      resolvedTickets,
    ] = await Promise.all([
      SupportTicketModel.find(filter).sort({ updatedAt: -1 }).skip(skip).limit(query.limit).exec(),
      SupportTicketModel.countDocuments(filter).exec(),
      SupportTicketModel.countDocuments({}).exec(),
      SupportTicketModel.countDocuments({
        status: { $in: ['open', 'in_progress', 'waiting_for_customer', 'waiting_for_admin'] },
      }).exec(),
      SupportTicketModel.countDocuments({ status: { $in: ['open', 'waiting_for_admin'] } }).exec(),
      SupportTicketModel.countDocuments({
        priority: { $in: ['high', 'urgent'] },
        status: { $nin: ['resolved', 'closed'] },
      }).exec(),
      SupportTicketModel.countDocuments({ status: 'resolved' }).exec(),
    ]);

    const tickets = await Promise.all(docs.map((doc) => this.hydrateAdminTicket(doc)));
    return {
      tickets,
      pagination: buildPaginationMeta(query.page, query.limit, totalItems),
      summary: {
        totalTickets,
        openTickets,
        awaitingAdminResponse,
        highPriorityTickets,
        resolvedTickets,
      },
    };
  }

  public async listSupportAgents() {
    const users = await UserModel.find({
      accountStatus: 'active',
      $or: [
        { role: { $in: ['support', 'admin', 'super_admin'] } },
        { roles: { $in: ['support', 'admin', 'super_admin'] } },
      ],
    })
      .select('firstName lastName email role')
      .sort({ firstName: 1 })
      .lean();

    return users.map((u) => ({
      id: u._id.toString(),
      name: `${u.firstName} ${u.lastName}`.trim() || u.email,
      email: u.email,
      role: u.role,
    }));
  }

  public async getAdminTicketDetail(ticketIdentifier: string): Promise<SupportTicketAdminDto> {
    const doc = await this.findTicketByIdentifier(ticketIdentifier);
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Support ticket not found');
    }
    return this.hydrateAdminTicket(doc);
  }

  public async assignTicket(
    ticketIdentifier: string,
    assignedAgentId: string | null,
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<SupportTicketAdminDto> {
    const doc = await this.findTicketByIdentifier(ticketIdentifier);
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Support ticket not found');
    }

    let assigneeName = 'Unassigned';
    if (assignedAgentId) {
      if (!mongoose.isValidObjectId(assignedAgentId)) {
        throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid support agent ID');
      }
      const agent = await UserModel.findById(assignedAgentId)
        .select('firstName lastName email role roles accountStatus')
        .lean();
      if (!agent || agent.accountStatus !== 'active') {
        throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Assignee must be an active staff account');
      }
      const userRoles = agent.roles?.length ? agent.roles : [agent.role];
      if (!userRoles.some((r) => r === 'support' || r === 'admin' || r === 'super_admin')) {
        throw new ApiError(
          HTTP_STATUS.BAD_REQUEST,
          'Target user is not authorized to handle support tickets',
        );
      }
      doc.assignedAgent = agent._id;
      if (doc.status === 'open') {
        doc.status = 'in_progress';
      }
      assigneeName = `${agent.firstName} ${agent.lastName}`.trim() || agent.email;
    } else {
      doc.assignedAgent = null;
    }

    await doc.save();

    await recordSecurityAuditEvent(req, {
      eventType: 'support_ticket_assigned',
      actorUserId: actor.id,
      action: 'admin_assign_support_ticket',
      targetResource: `support_ticket:${doc._id.toString()}`,
      outcome: 'success',
      reason: `Assigned ${doc.ticketNumber} to ${assigneeName}`,
    });

    return this.hydrateAdminTicket(doc);
  }

  public async updateTicketStatus(
    ticketIdentifier: string,
    input: { readonly status: SupportTicketStatus; readonly resolutionSummary: string | null },
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<SupportTicketAdminDto> {
    const doc = await this.findTicketByIdentifier(ticketIdentifier);
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Support ticket not found');
    }
    if (!canTransitionSupportTicketStatus(doc.status, input.status)) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        `Invalid ticket status transition from "${doc.status}" to "${input.status}"`,
      );
    }

    const previous = doc.status;
    doc.status = input.status;
    if (input.status === 'resolved') {
      doc.resolvedAt = new Date();
      doc.resolution = {
        summary: input.resolutionSummary ?? doc.resolution?.summary ?? 'Resolved by support team.',
        resolvedBy: new mongoose.Types.ObjectId(actor.id),
        resolvedAt: doc.resolvedAt,
      };
    } else if (input.status === 'closed') {
      doc.closedAt = new Date();
    } else if (input.status === 'open') {
      doc.closedAt = null;
      doc.reopenedAt = new Date();
    }

    await doc.save();

    if (input.status === 'resolved') {
      await notificationService.emitInAppNotification({
        userId: doc.customer.toString(),
        eventType: 'support_ticket_resolved',
        title: `Support ticket ${doc.ticketNumber} resolved`,
        message: doc.resolution?.summary ?? 'Your support ticket has been marked as resolved.',
        entityType: 'support_ticket',
        entityId: doc._id.toString(),
        actionUrl: `/account/support/${doc._id.toString()}`,
      });
      void notificationDispatcherService.publishUserNotificationSafely({
        eventKey: 'support.ticket_resolved',
        userId: doc.customer.toString(),
        aggregateType: 'support_ticket',
        aggregateId: doc._id.toString(),
        idempotencyKey: `support.ticket_resolved:${doc._id.toString()}:${Date.now()}`,
        vars: { ticketNumber: doc.ticketNumber },
        actionUrl: `/account/support/${doc._id.toString()}`,
        skipInApp: true,
      });
    }

    await recordSecurityAuditEvent(req, {
      eventType: 'support_ticket_updated',
      actorUserId: actor.id,
      action: 'admin_update_support_ticket_status',
      targetResource: `support_ticket:${doc._id.toString()}`,
      outcome: 'success',
      reason: `${doc.ticketNumber}: ${previous} -> ${input.status}`,
    });

    return this.hydrateAdminTicket(doc);
  }

  public async updateTicketPriority(
    ticketIdentifier: string,
    priority: SupportTicketPriority,
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<SupportTicketAdminDto> {
    const doc = await this.findTicketByIdentifier(ticketIdentifier);
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Support ticket not found');
    }
    const previous = doc.priority;
    doc.priority = priority;
    await doc.save();

    await recordSecurityAuditEvent(req, {
      eventType: 'support_ticket_updated',
      actorUserId: actor.id,
      action: 'admin_update_support_ticket_priority',
      targetResource: `support_ticket:${doc._id.toString()}`,
      outcome: 'success',
      reason: `${doc.ticketNumber} priority: ${previous} -> ${priority}`,
    });

    return this.hydrateAdminTicket(doc);
  }

  public async replyAsAgent(
    ticketIdentifier: string,
    input: { readonly message: string; readonly files: readonly UploadedAttachmentInput[] },
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<SupportTicketAdminDto> {
    const doc = await this.findTicketByIdentifier(ticketIdentifier);
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Support ticket not found');
    }
    if (doc.status === 'closed') {
      throw new ApiError(HTTP_STATUS.CONFLICT, 'Reopen this ticket before posting an agent reply.');
    }

    const [agentUser, attachments] = await Promise.all([
      UserModel.findById(actor.id).select('firstName lastName email role').lean(),
      this.saveTicketAttachments(input.files, actor.id),
    ]);
    const agentName = agentUser
      ? `${agentUser.firstName} ${agentUser.lastName}`.trim() || agentUser.email
      : 'Support Team';
    const senderRole =
      actor.roles.includes('admin') || actor.roles.includes('super_admin') ? 'admin' : 'support';

    doc.messages.push({
      _id: new mongoose.Types.ObjectId(),
      sender: new mongoose.Types.ObjectId(actor.id),
      senderRole,
      senderName: agentName,
      message: input.message,
      attachments,
      createdAt: new Date(),
    });
    doc.status = 'waiting_for_customer';
    if (!doc.assignedAgent) {
      doc.assignedAgent = new mongoose.Types.ObjectId(actor.id);
    }
    await doc.save();

    await Promise.all([
      notificationService.emitInAppNotification({
        userId: doc.customer.toString(),
        eventType: 'support_agent_replied',
        title: `New reply on ticket ${doc.ticketNumber}`,
        message: `${agentName} replied: "${input.message.slice(0, 120)}"`,
        entityType: 'support_ticket',
        entityId: doc._id.toString(),
        actionUrl: `/account/support/${doc._id.toString()}`,
      }),
      notificationDispatcherService.publishUserNotificationSafely({
        eventKey: 'support.ticket_replied',
        userId: doc.customer.toString(),
        aggregateType: 'support_ticket',
        aggregateId: doc._id.toString(),
        idempotencyKey: `support.ticket_replied:${doc._id.toString()}:${doc.messages.length}`,
        vars: { ticketNumber: doc.ticketNumber, replyPreview: input.message.slice(0, 140) },
        actionUrl: `/account/support/${doc._id.toString()}`,
        skipInApp: true,
      }),
      recordSecurityAuditEvent(req, {
        eventType: 'support_ticket_replied',
        actorUserId: actor.id,
        action: 'admin_reply_support_ticket',
        targetResource: `support_ticket:${doc._id.toString()}`,
        outcome: 'success',
        reason: `Agent replied on ${doc.ticketNumber}`,
      }),
    ]);

    return this.hydrateAdminTicket(doc);
  }

  public async addInternalNote(
    ticketIdentifier: string,
    note: string,
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<SupportTicketAdminDto> {
    const doc = await this.findTicketByIdentifier(ticketIdentifier);
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Support ticket not found');
    }

    const authorUser = await UserModel.findById(actor.id).select('firstName lastName email').lean();
    const authorName = authorUser
      ? `${authorUser.firstName} ${authorUser.lastName}`.trim() || authorUser.email
      : 'Staff';

    doc.internalNotes.push({
      _id: new mongoose.Types.ObjectId(),
      author: new mongoose.Types.ObjectId(actor.id),
      authorName,
      note,
      createdAt: new Date(),
    });
    await doc.save();

    await recordSecurityAuditEvent(req, {
      eventType: 'support_ticket_note_added',
      actorUserId: actor.id,
      action: 'admin_add_support_internal_note',
      targetResource: `support_ticket:${doc._id.toString()}`,
      outcome: 'success',
      reason: `Internal note added on ${doc.ticketNumber}`,
    });

    return this.hydrateAdminTicket(doc);
  }

  public async getAttachmentDownload(input: {
    readonly ticketIdentifier: string;
    readonly attachmentId: string;
    readonly actor: AuthorizedSubject;
    readonly isAdminContext: boolean;
    readonly exp?: string;
    readonly sig?: string;
  }): Promise<{ readonly buffer: Buffer; readonly mimeType: string; readonly fileName: string }> {
    const doc = await this.findTicketByIdentifier(input.ticketIdentifier);
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Support ticket not found');
    }
    if (!input.isAdminContext && doc.customer.toString() !== input.actor.id) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Attachment not found');
    }

    const allAttachments: ISupportAttachmentSubdoc[] = [
      ...(doc.attachments ?? []),
      ...(doc.messages ?? []).flatMap((m) => m.attachments ?? []),
    ];
    const matched = allAttachments.find((att) => att._id.toString() === input.attachmentId);
    if (!matched) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Attachment not found');
    }

    if (input.exp !== undefined || input.sig !== undefined) {
      const validSig = localStorageProvider.verifyPrivateAttachmentSignature({
        storageKey: matched.storageKey,
        resourceId: doc._id.toString(),
        exp: input.exp ?? '',
        sig: input.sig ?? '',
      });
      if (!validSig) {
        throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Attachment access link is invalid or expired');
      }
    }

    const buffer = await localStorageProvider.readPrivateAttachment(matched.storageKey);
    return {
      buffer,
      mimeType: matched.mimeType,
      fileName: matched.fileName,
    };
  }
}

export const supportService = new SupportService();
