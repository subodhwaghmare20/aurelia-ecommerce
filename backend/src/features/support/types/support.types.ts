import type { PaginationMeta } from '../../../utils/pagination.util';

export const SUPPORT_TICKET_CATEGORIES = [
  'order_issue',
  'payment_issue',
  'delivery_issue',
  'damaged_product',
  'missing_product',
  'product_quality',
  'return_request',
  'refund_issue',
  'account_issue',
  'general_question',
] as const;

export type SupportTicketCategory = (typeof SUPPORT_TICKET_CATEGORIES)[number];

export const SUPPORT_TICKET_PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;
export type SupportTicketPriority = (typeof SUPPORT_TICKET_PRIORITIES)[number];

export const SUPPORT_TICKET_STATUSES = [
  'open',
  'in_progress',
  'waiting_for_customer',
  'waiting_for_admin',
  'resolved',
  'closed',
] as const;
export type SupportTicketStatus = (typeof SUPPORT_TICKET_STATUSES)[number];

export const SUPPORT_TICKET_TRANSITIONS: Readonly<
  Record<SupportTicketStatus, readonly SupportTicketStatus[]>
> = {
  open: ['in_progress', 'waiting_for_customer', 'waiting_for_admin', 'resolved', 'closed'],
  in_progress: ['waiting_for_customer', 'waiting_for_admin', 'resolved', 'closed'],
  waiting_for_customer: ['in_progress', 'waiting_for_admin', 'resolved', 'closed'],
  waiting_for_admin: ['in_progress', 'waiting_for_customer', 'resolved', 'closed'],
  resolved: ['closed', 'open', 'in_progress'],
  closed: ['open'],
};

export function canTransitionSupportTicketStatus(
  from: SupportTicketStatus,
  to: SupportTicketStatus,
): boolean {
  if (from === to) {
    return false;
  }
  return SUPPORT_TICKET_TRANSITIONS[from].includes(to);
}

export interface PrivateAttachmentDto {
  readonly id: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly accessUrl: string;
  readonly createdAt: string;
}

export interface SupportTicketMessageDto {
  readonly id: string;
  readonly senderId: string | null;
  readonly senderRole: 'customer' | 'support' | 'admin' | 'system';
  readonly senderName: string;
  readonly message: string;
  readonly attachments: readonly PrivateAttachmentDto[];
  readonly createdAt: string;
}

export interface SupportTicketInternalNoteDto {
  readonly id: string;
  readonly authorId: string | null;
  readonly authorName: string;
  readonly note: string;
  readonly createdAt: string;
}

export interface SupportTicketCustomerDto {
  readonly id: string;
  readonly ticketNumber: string;
  readonly subject: string;
  readonly description: string;
  readonly category: SupportTicketCategory;
  readonly priority: SupportTicketPriority;
  readonly status: SupportTicketStatus;
  readonly relatedOrderId: string | null;
  readonly relatedOrderNumber: string | null;
  readonly assignedAgentName: string | null;
  readonly attachments: readonly PrivateAttachmentDto[];
  readonly messages: readonly SupportTicketMessageDto[];
  readonly resolution: {
    readonly summary: string | null;
    readonly resolvedAt: string | null;
  } | null;
  readonly canReopen: boolean;
  readonly canClose: boolean;
  readonly resolvedAt: string | null;
  readonly closedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface SupportTicketAdminDto extends SupportTicketCustomerDto {
  readonly customer: {
    readonly id: string;
    readonly name: string;
    readonly email: string;
  };
  readonly assignedAgentId: string | null;
  readonly relatedOrderSummary: {
    readonly id: string;
    readonly orderNumber: string;
    readonly fulfillmentStatus: string;
    readonly grandTotal: number;
    readonly paymentStatus: string;
    readonly createdAt: string;
  } | null;
  readonly internalNotes: readonly SupportTicketInternalNoteDto[];
}

export interface AdminSupportSummaryDto {
  readonly totalTickets: number;
  readonly openTickets: number;
  readonly awaitingAdminResponse: number;
  readonly highPriorityTickets: number;
  readonly resolvedTickets: number;
}

export interface AdminSupportListResponseDto {
  readonly tickets: readonly SupportTicketAdminDto[];
  readonly pagination: PaginationMeta;
  readonly summary: AdminSupportSummaryDto;
}

export interface CustomerSupportListResponseDto {
  readonly tickets: readonly SupportTicketCustomerDto[];
  readonly pagination: PaginationMeta;
}
