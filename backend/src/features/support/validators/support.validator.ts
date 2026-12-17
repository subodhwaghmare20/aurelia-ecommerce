import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import {
  SUPPORT_TICKET_CATEGORIES,
  SUPPORT_TICKET_PRIORITIES,
  SUPPORT_TICKET_STATUSES,
  type SupportTicketCategory,
  type SupportTicketPriority,
  type SupportTicketStatus,
} from '../types/support.types';

function readString(value: unknown, field: string, minLen: number, maxLen: number): string {
  if (typeof value !== 'string') {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, `${field} is required`);
  }
  const trimmed = value.trim();
  if (trimmed.length < minLen || trimmed.length > maxLen) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `${field} must be between ${minLen} and ${maxLen} characters`,
    );
  }
  return trimmed;
}

function readOptionalString(value: unknown, maxLen: number): string | null {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  if (typeof value !== 'string') {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Expected string value');
  }
  return value.trim().slice(0, maxLen) || null;
}

export function validateCreateTicketPayload(body: Record<string, unknown>): {
  readonly subject: string;
  readonly description: string;
  readonly category: SupportTicketCategory;
  readonly priority: SupportTicketPriority;
  readonly orderIdentifier: string | null;
} {
  const subject = readString(body['subject'], 'Subject', 4, 200);
  const description = readString(body['description'], 'Description', 10, 5000);

  const rawCategory = typeof body['category'] === 'string' ? body['category'].trim() : '';
  if (!SUPPORT_TICKET_CATEGORIES.includes(rawCategory as SupportTicketCategory)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid support ticket category');
  }

  let priority: SupportTicketPriority = 'normal';
  if (body['priority'] !== undefined && body['priority'] !== null && body['priority'] !== '') {
    const rawPriority = typeof body['priority'] === 'string' ? body['priority'].trim() : '';
    if (!SUPPORT_TICKET_PRIORITIES.includes(rawPriority as SupportTicketPriority)) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid support ticket priority');
    }
    priority = rawPriority as SupportTicketPriority;
  }

  const orderIdentifier =
    readOptionalString(body['orderId'], 64) ?? readOptionalString(body['orderNumber'], 64);

  return {
    subject,
    description,
    category: rawCategory as SupportTicketCategory,
    priority,
    orderIdentifier,
  };
}

export function validateTicketReplyPayload(body: Record<string, unknown>): {
  readonly message: string;
} {
  return {
    message: readString(body['message'], 'Message', 2, 4000),
  };
}

export function validateInternalNotePayload(body: Record<string, unknown>): {
  readonly note: string;
} {
  return {
    note: readString(body['note'], 'Internal note', 2, 2000),
  };
}

export function validateAssignTicketPayload(body: Record<string, unknown>): {
  readonly assignedAgentId: string | null;
} {
  const raw = body['assignedAgentId'];
  if (raw === null || raw === undefined || raw === '') {
    return { assignedAgentId: null };
  }
  if (typeof raw !== 'string') {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'assignedAgentId must be a string or null');
  }
  return { assignedAgentId: raw.trim() };
}

export function validateUpdateTicketStatusPayload(body: Record<string, unknown>): {
  readonly status: SupportTicketStatus;
  readonly resolutionSummary: string | null;
} {
  const rawStatus = typeof body['status'] === 'string' ? body['status'].trim() : '';
  if (!SUPPORT_TICKET_STATUSES.includes(rawStatus as SupportTicketStatus)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid support ticket status');
  }
  return {
    status: rawStatus as SupportTicketStatus,
    resolutionSummary: readOptionalString(body['resolutionSummary'], 2000),
  };
}

export function validateUpdateTicketPriorityPayload(body: Record<string, unknown>): {
  readonly priority: SupportTicketPriority;
} {
  const rawPriority = typeof body['priority'] === 'string' ? body['priority'].trim() : '';
  if (!SUPPORT_TICKET_PRIORITIES.includes(rawPriority as SupportTicketPriority)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid support ticket priority');
  }
  return { priority: rawPriority as SupportTicketPriority };
}

export function validateSupportListQuery(query: Record<string, unknown>): {
  readonly page: number;
  readonly limit: number;
  readonly status?: SupportTicketStatus;
  readonly priority?: SupportTicketPriority;
  readonly category?: SupportTicketCategory;
  readonly search?: string;
  readonly dateFrom?: string;
  readonly dateTo?: string;
  readonly assignedAgentId?: string;
} {
  const pageRaw = typeof query['page'] === 'string' ? Number.parseInt(query['page'], 10) : 1;
  const limitRaw = typeof query['limit'] === 'string' ? Number.parseInt(query['limit'], 10) : 15;
  const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? pageRaw : 1;
  const limit = Number.isFinite(limitRaw) && limitRaw >= 1 && limitRaw <= 50 ? limitRaw : 15;

  const status =
    typeof query['status'] === 'string' &&
    SUPPORT_TICKET_STATUSES.includes(query['status'].trim() as SupportTicketStatus)
      ? (query['status'].trim() as SupportTicketStatus)
      : undefined;

  const priority =
    typeof query['priority'] === 'string' &&
    SUPPORT_TICKET_PRIORITIES.includes(query['priority'].trim() as SupportTicketPriority)
      ? (query['priority'].trim() as SupportTicketPriority)
      : undefined;

  const category =
    typeof query['category'] === 'string' &&
    SUPPORT_TICKET_CATEGORIES.includes(query['category'].trim() as SupportTicketCategory)
      ? (query['category'].trim() as SupportTicketCategory)
      : undefined;

  const search =
    typeof query['search'] === 'string' ? query['search'].trim().slice(0, 80) : undefined;
  const dateFrom = typeof query['dateFrom'] === 'string' ? query['dateFrom'].trim() : undefined;
  const dateTo = typeof query['dateTo'] === 'string' ? query['dateTo'].trim() : undefined;
  const assignedAgentId =
    typeof query['assignedAgentId'] === 'string' ? query['assignedAgentId'].trim() : undefined;

  return {
    page,
    limit,
    status,
    priority,
    category,
    search: search || undefined,
    dateFrom: dateFrom || undefined,
    dateTo: dateTo || undefined,
    assignedAgentId: assignedAgentId || undefined,
  };
}
