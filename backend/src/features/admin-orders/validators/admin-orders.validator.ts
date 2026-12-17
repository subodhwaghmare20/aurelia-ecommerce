import { HTTP_STATUS } from '../../../constants/http-status.constants';
import type { ApiErrorDetail } from '../../../types/api-response.types';
import { ApiError } from '../../../utils/api-error.util';
import { assertValidObjectId } from '../../../utils/object-id.util';
import type { OrderFulfillmentStatus } from '../../orders/types/order.types';
import type { PaymentStatus } from '../../payments/types/payment.types';
import type { OrderNoteCategory } from '../models/order-internal-note.model';
import { SHIPMENT_STATUSES, type ShipmentStatus } from '../models/shipment.model';
import type { ShipmentTrackingEventCode } from '../models/shipment-tracking-event.model';
import type {
  AdminOrderListQuery,
  AdminOrderQueueBucket,
  AdminOrderSortOption,
} from '../types/admin-orders.types';

const VALID_ORDER_STATUSES: ReadonlySet<OrderFulfillmentStatus> = new Set([
  'pending_confirmation',
  'confirmed',
  'processing',
  'packed',
  'shipped',
  'out_for_delivery',
  'delivered',
  'cancellation_requested',
  'cancelled',
  'return_requested',
  'returned',
]);

const VALID_PAYMENT_STATUSES: ReadonlySet<PaymentStatus> = new Set([
  'created',
  'pending',
  'authorized',
  'captured',
  'failed',
  'cancelled',
  'refunded',
  'partially_refunded',
]);

const VALID_TRACKING_CODES: ReadonlySet<ShipmentTrackingEventCode> = new Set([
  'shipment_created',
  'pickup_scheduled',
  'picked_up',
  'in_transit',
  'arrived_at_facility',
  'out_for_delivery',
  'delivery_attempted',
  'delivered',
  'delivery_failed',
  'returned_to_sender',
  'cancelled',
]);

function asPlainObject(raw: unknown, label = 'Request body'): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, `${label} must be a JSON object.`);
  }
  return raw as Record<string, unknown>;
}

function parseIntParam(raw: unknown, fallback: number): number {
  if (typeof raw !== 'string') {
    return fallback;
  }
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function parseDateFilter(raw: unknown, endOfDay: boolean): Date | null {
  if (typeof raw !== 'string' || !raw.trim()) {
    return null;
  }
  const parsed = new Date(raw.trim());
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  if (endOfDay) {
    parsed.setUTCHours(23, 59, 59, 999);
  } else {
    parsed.setUTCHours(0, 0, 0, 0);
  }
  return parsed;
}

export function validateSafeTrackingUrl(raw: unknown): string | null {
  if (raw === undefined || raw === null || raw === '') {
    return null;
  }
  if (typeof raw !== 'string') {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'trackingUrl must be a string.');
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Tracking URL must be a valid HTTP or HTTPS URL.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Tracking URL protocol must be http or https.');
  }
  return trimmed.slice(0, 500);
}

export function parseAdminOrderListQuery(query: Record<string, unknown>): AdminOrderListQuery {
  const search = typeof query['search'] === 'string' ? query['search'].trim() : '';
  const rawQueue = typeof query['queue'] === 'string' ? query['queue'].trim() : 'all';
  const queue: AdminOrderQueueBucket =
    rawQueue === 'pending' ||
    rawQueue === 'processing' ||
    rawQueue === 'shipped' ||
    rawQueue === 'cancelled'
      ? rawQueue
      : 'all';

  const rawStatus = typeof query['status'] === 'string' ? query['status'].trim() : 'all';
  const status = VALID_ORDER_STATUSES.has(rawStatus as OrderFulfillmentStatus)
    ? (rawStatus as OrderFulfillmentStatus)
    : 'all';

  const rawPayStatus =
    typeof query['paymentStatus'] === 'string' ? query['paymentStatus'].trim() : 'all';
  const paymentStatus = VALID_PAYMENT_STATUSES.has(rawPayStatus as PaymentStatus)
    ? (rawPayStatus as PaymentStatus)
    : 'all';

  const paymentMethod =
    typeof query['paymentMethod'] === 'string' ? query['paymentMethod'].trim().toLowerCase() : '';

  const rawShipping =
    typeof query['shippingMethod'] === 'string' ? query['shippingMethod'].trim() : 'all';
  const shippingMethod =
    rawShipping === 'standard' || rawShipping === 'express' ? rawShipping : 'all';

  const warehouseId = typeof query['warehouseId'] === 'string' ? query['warehouseId'].trim() : '';
  if (warehouseId) {
    assertValidObjectId(warehouseId, 'warehouseId');
  }

  let minTotalPaise: number | null = null;
  if (typeof query['minTotal'] === 'string' && query['minTotal'].trim()) {
    const val = Number(query['minTotal']);
    if (Number.isFinite(val) && val >= 0) {
      minTotalPaise = Math.round(val * 100);
    }
  }

  let maxTotalPaise: number | null = null;
  if (typeof query['maxTotal'] === 'string' && query['maxTotal'].trim()) {
    const val = Number(query['maxTotal']);
    if (Number.isFinite(val) && val >= 0) {
      maxTotalPaise = Math.round(val * 100);
    }
  }

  const rawSort = typeof query['sort'] === 'string' ? query['sort'].trim() : 'newest';
  const sort: AdminOrderSortOption =
    rawSort === 'oldest' ||
    rawSort === 'highest_value' ||
    rawSort === 'lowest_value' ||
    rawSort === 'recently_updated'
      ? rawSort
      : 'newest';

  const page = Math.max(1, parseIntParam(query['page'], 1));
  const limit = Math.min(100, Math.max(1, parseIntParam(query['limit'], 20)));

  return {
    search,
    queue,
    status,
    paymentStatus,
    paymentMethod,
    shippingMethod,
    warehouseId,
    minTotalPaise,
    maxTotalPaise,
    dateFrom: parseDateFilter(query['dateFrom'], false),
    dateTo: parseDateFilter(query['dateTo'], true),
    sort,
    page,
    limit,
  };
}

export function parseOrderStatusUpdateBody(rawBody: unknown): {
  readonly nextStatus: OrderFulfillmentStatus;
  readonly reason: string;
  readonly warehouseId?: string;
} {
  const body = asPlainObject(rawBody);
  const nextStatus = body['nextStatus'] as OrderFulfillmentStatus;
  if (!VALID_ORDER_STATUSES.has(nextStatus)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid target fulfillment status.');
  }

  const reason = typeof body['reason'] === 'string' ? body['reason'].trim().slice(0, 300) : '';
  if (
    (nextStatus === 'cancelled' ||
      nextStatus === 'cancellation_requested' ||
      nextStatus === 'return_requested' ||
      nextStatus === 'returned') &&
    reason.length < 3
  ) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      'A descriptive reason (minimum 3 characters) is required for cancellation or return transitions.',
    );
  }

  let warehouseId: string | undefined;
  if (typeof body['warehouseId'] === 'string' && body['warehouseId'].trim()) {
    warehouseId = body['warehouseId'].trim();
    assertValidObjectId(warehouseId, 'warehouseId');
  }

  return { nextStatus, reason, warehouseId };
}

export function parseOrderBulkStatusBody(rawBody: unknown): {
  readonly orderIds: readonly string[];
  readonly nextStatus: 'confirmed' | 'processing' | 'packed';
  readonly warehouseId?: string;
  readonly reason: string;
} {
  const body = asPlainObject(rawBody);
  const rawIds = body['orderIds'];
  if (!Array.isArray(rawIds) || rawIds.length === 0 || rawIds.length > 50) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      'orderIds must contain between 1 and 50 order IDs.',
    );
  }
  const orderIds = Array.from(
    new Set(
      rawIds.map((id, idx) => {
        if (typeof id !== 'string') {
          throw new ApiError(HTTP_STATUS.BAD_REQUEST, `orderIds[${idx}] must be a string ID.`);
        }
        assertValidObjectId(id.trim(), `orderIds[${idx}]`);
        return id.trim();
      }),
    ),
  );

  const nextStatus = body['nextStatus'];
  if (nextStatus !== 'confirmed' && nextStatus !== 'processing' && nextStatus !== 'packed') {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      'Bulk order updates only permit confirmed, processing, or packed transitions.',
    );
  }

  let warehouseId: string | undefined;
  if (typeof body['warehouseId'] === 'string' && body['warehouseId'].trim()) {
    warehouseId = body['warehouseId'].trim();
    assertValidObjectId(warehouseId, 'warehouseId');
  }

  const reason = typeof body['reason'] === 'string' ? body['reason'].trim().slice(0, 240) : '';
  return { orderIds, nextStatus, warehouseId, reason };
}

export function parseOrderAssignmentBody(rawBody: unknown): {
  readonly assignedToUserId: string | null;
} {
  const body = asPlainObject(rawBody);
  if (body['assignedToUserId'] === null || body['assignedToUserId'] === '') {
    return { assignedToUserId: null };
  }
  if (typeof body['assignedToUserId'] !== 'string') {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      'assignedToUserId must be a valid user ID or null.',
    );
  }
  const trimmed = body['assignedToUserId'].trim();
  assertValidObjectId(trimmed, 'assignedToUserId');
  return { assignedToUserId: trimmed };
}

export function parseOrderNoteBody(rawBody: unknown): {
  readonly category: OrderNoteCategory;
  readonly content: string;
} {
  const body = asPlainObject(rawBody);
  const rawCat = typeof body['category'] === 'string' ? body['category'].trim() : 'general';
  const validCats: readonly OrderNoteCategory[] = [
    'general',
    'processing',
    'packing',
    'customer_communication',
    'exception',
  ];
  const category = validCats.includes(rawCat as OrderNoteCategory)
    ? (rawCat as OrderNoteCategory)
    : 'general';

  const content = typeof body['content'] === 'string' ? body['content'].trim() : '';
  if (content.length < 2 || content.length > 1000) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      'Note content must be between 2 and 1000 characters.',
    );
  }
  return { category, content };
}

export function parseCancellationDecisionBody(rawBody: unknown): {
  readonly decision: 'approve' | 'reject';
  readonly reason: string;
} {
  const body = asPlainObject(rawBody);
  const decision = body['decision'];
  if (decision !== 'approve' && decision !== 'reject') {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'decision must be "approve" or "reject".');
  }
  const reason = typeof body['reason'] === 'string' ? body['reason'].trim().slice(0, 300) : '';
  if (reason.length < 3) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      'A reason (minimum 3 characters) is required when processing a cancellation request.',
    );
  }
  return { decision, reason };
}

export function parseShipmentCreateBody(
  rawBody: unknown,
  idempotencyHeader: string | string[] | undefined,
) {
  const body = asPlainObject(rawBody);
  const errors: ApiErrorDetail[] = [];

  const orderId = typeof body['orderId'] === 'string' ? body['orderId'].trim() : '';
  const warehouseId = typeof body['warehouseId'] === 'string' ? body['warehouseId'].trim() : '';
  assertValidObjectId(orderId, 'orderId');
  assertValidObjectId(warehouseId, 'warehouseId');

  const carrierCode =
    typeof body['carrierCode'] === 'string' && body['carrierCode'].trim()
      ? body['carrierCode'].trim().toLowerCase().slice(0, 60)
      : 'manual';
  const carrierName =
    typeof body['carrierName'] === 'string' ? body['carrierName'].trim().slice(0, 120) : '';
  if (carrierName.length < 2) {
    errors.push({ field: 'carrierName', message: 'Carrier name is required (min 2 chars).' });
  }

  const carrierService =
    typeof body['carrierService'] === 'string' && body['carrierService'].trim()
      ? body['carrierService'].trim().slice(0, 120)
      : 'Standard Surface';

  const trackingNumber =
    typeof body['trackingNumber'] === 'string' && body['trackingNumber'].trim()
      ? body['trackingNumber'].trim().slice(0, 120)
      : null;
  const trackingUrl = validateSafeTrackingUrl(body['trackingUrl']);

  const rawItems = body['items'];
  if (!Array.isArray(rawItems) || rawItems.length === 0 || rawItems.length > 100) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Shipment items must be a non-empty array.');
  }

  const items: Array<{ orderItemId: string; quantity: number }> = [];
  const seen = new Set<string>();
  for (let i = 0; i < rawItems.length; i += 1) {
    const entry = asPlainObject(rawItems[i], `items[${i}]`);
    const orderItemId = typeof entry['orderItemId'] === 'string' ? entry['orderItemId'].trim() : '';
    assertValidObjectId(orderItemId, `items[${i}].orderItemId`);
    if (seen.has(orderItemId)) {
      errors.push({ field: `items[${i}]`, message: 'Duplicate orderItemId in shipment.' });
    }
    seen.add(orderItemId);

    const quantity = Number(entry['quantity']);
    if (!Number.isInteger(quantity) || quantity <= 0 || quantity > 100000) {
      errors.push({
        field: `items[${i}].quantity`,
        message: 'Shipment item quantity must be a positive integer.',
      });
    }
    items.push({ orderItemId, quantity });
  }

  const packageCount = body['packageCount'] !== undefined ? Number(body['packageCount']) : 1;
  if (!Number.isInteger(packageCount) || packageCount < 1 || packageCount > 100) {
    errors.push({ field: 'packageCount', message: 'packageCount must be an integer (1-100).' });
  }

  let packageWeightGrams: number | null = null;
  if (
    body['packageWeightGrams'] !== undefined &&
    body['packageWeightGrams'] !== null &&
    body['packageWeightGrams'] !== ''
  ) {
    const w = Number(body['packageWeightGrams']);
    if (!Number.isFinite(w) || w <= 0) {
      errors.push({ field: 'packageWeightGrams', message: 'packageWeightGrams must be > 0.' });
    } else {
      packageWeightGrams = Math.round(w);
    }
  }

  let shippingCostPaise: number | null = null;
  if (
    body['shippingCostPaise'] !== undefined &&
    body['shippingCostPaise'] !== null &&
    body['shippingCostPaise'] !== ''
  ) {
    const c = Number(body['shippingCostPaise']);
    if (!Number.isInteger(c) || c < 0) {
      errors.push({
        field: 'shippingCostPaise',
        message: 'shippingCostPaise must be a non-negative integer.',
      });
    } else {
      shippingCostPaise = c;
    }
  }

  let estimatedDeliveryAt: Date | null = null;
  if (typeof body['estimatedDeliveryAt'] === 'string' && body['estimatedDeliveryAt'].trim()) {
    const dt = new Date(body['estimatedDeliveryAt'].trim());
    if (Number.isNaN(dt.getTime())) {
      errors.push({ field: 'estimatedDeliveryAt', message: 'Invalid estimatedDeliveryAt date.' });
    } else {
      estimatedDeliveryAt = dt;
    }
  }

  const rawInitial = body['initialStatus'];
  const initialStatus: 'pending' | 'ready_to_ship' | 'packed' | 'shipped' =
    rawInitial === 'ready_to_ship' || rawInitial === 'packed' || rawInitial === 'shipped'
      ? rawInitial
      : 'pending';

  const dimensionsRaw =
    body['dimensions'] && typeof body['dimensions'] === 'object'
      ? (body['dimensions'] as Record<string, unknown>)
      : {};
  const dim = (k: string): number | null => {
    const v = dimensionsRaw[k];
    if (v === undefined || v === null || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? n : null;
  };

  const idempotencyKey =
    typeof body['idempotencyKey'] === 'string' && body['idempotencyKey'].trim()
      ? body['idempotencyKey'].trim().slice(0, 128)
      : typeof idempotencyHeader === 'string' && idempotencyHeader.trim()
        ? idempotencyHeader.trim().slice(0, 128)
        : null;

  if (errors.length > 0) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      errors[0]?.message ?? 'Invalid shipment payload.',
      errors,
    );
  }

  return {
    orderId,
    warehouseId,
    carrierCode,
    carrierName,
    carrierService,
    trackingNumber,
    trackingUrl,
    items,
    packageCount,
    packageWeightGrams,
    dimensions: { lengthCm: dim('lengthCm'), widthCm: dim('widthCm'), heightCm: dim('heightCm') },
    shippingCostPaise,
    shippingReference:
      typeof body['shippingReference'] === 'string'
        ? body['shippingReference'].trim().slice(0, 120)
        : '',
    notes: typeof body['notes'] === 'string' ? body['notes'].trim().slice(0, 800) : '',
    estimatedDeliveryAt,
    initialStatus,
    idempotencyKey,
  };
}

export function parseShipmentUpdateBody(rawBody: unknown) {
  const body = asPlainObject(rawBody);
  const trackingUrl =
    body['trackingUrl'] !== undefined ? validateSafeTrackingUrl(body['trackingUrl']) : undefined;

  let estimatedDeliveryAt: Date | null | undefined;
  if (body['estimatedDeliveryAt'] === null || body['estimatedDeliveryAt'] === '') {
    estimatedDeliveryAt = null;
  } else if (typeof body['estimatedDeliveryAt'] === 'string') {
    const dt = new Date(body['estimatedDeliveryAt'].trim());
    if (Number.isNaN(dt.getTime())) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid estimatedDeliveryAt date.');
    }
    estimatedDeliveryAt = dt;
  }

  let labelExternalUrl: string | null | undefined;
  if (body['labelUrl'] !== undefined) {
    labelExternalUrl = validateSafeTrackingUrl(body['labelUrl']);
  }

  return {
    carrierName:
      typeof body['carrierName'] === 'string'
        ? body['carrierName'].trim().slice(0, 120)
        : undefined,
    carrierService:
      typeof body['carrierService'] === 'string'
        ? body['carrierService'].trim().slice(0, 120)
        : undefined,
    trackingNumber:
      body['trackingNumber'] === null
        ? null
        : typeof body['trackingNumber'] === 'string'
          ? body['trackingNumber'].trim().slice(0, 120) || null
          : undefined,
    trackingUrl,
    shippingReference:
      typeof body['shippingReference'] === 'string'
        ? body['shippingReference'].trim().slice(0, 120)
        : undefined,
    notes: typeof body['notes'] === 'string' ? body['notes'].trim().slice(0, 800) : undefined,
    estimatedDeliveryAt,
    labelExternalUrl,
  };
}

export function parseShipmentStatusBody(rawBody: unknown): {
  readonly status: ShipmentStatus;
  readonly reason: string;
  readonly location: string | null;
} {
  const body = asPlainObject(rawBody);
  const status = body['status'] as ShipmentStatus;
  if (!SHIPMENT_STATUSES.includes(status)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid target shipment status.');
  }
  const reason = typeof body['reason'] === 'string' ? body['reason'].trim().slice(0, 300) : '';
  if (
    (status === 'cancelled' || status === 'delivery_failed' || status === 'returned_to_sender') &&
    reason.length < 3
  ) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      'A descriptive reason (minimum 3 characters) is required for delivery failure, return, or cancellation.',
    );
  }
  const location =
    typeof body['location'] === 'string' && body['location'].trim()
      ? body['location'].trim().slice(0, 160)
      : null;

  return { status, reason, location };
}

export function parseTrackingEventBody(rawBody: unknown): {
  readonly eventCode: ShipmentTrackingEventCode;
  readonly description: string;
  readonly location: string | null;
  readonly occurredAt: Date;
} {
  const body = asPlainObject(rawBody);
  const rawCode =
    typeof body['eventCode'] === 'string' ? body['eventCode'].trim().toLowerCase() : '';
  if (!VALID_TRACKING_CODES.has(rawCode as ShipmentTrackingEventCode)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid shipment tracking event code.');
  }
  const description =
    typeof body['description'] === 'string' ? body['description'].trim().slice(0, 300) : '';
  if (description.length < 2) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Tracking event description is required.');
  }
  const location =
    typeof body['location'] === 'string' && body['location'].trim()
      ? body['location'].trim().slice(0, 160)
      : null;

  let occurredAt = new Date();
  if (typeof body['occurredAt'] === 'string' && body['occurredAt'].trim()) {
    const dt = new Date(body['occurredAt'].trim());
    if (Number.isNaN(dt.getTime())) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid occurredAt timestamp.');
    }
    occurredAt = dt;
  }

  return {
    eventCode: rawCode as ShipmentTrackingEventCode,
    description,
    location,
    occurredAt,
  };
}

export function parseShipmentListQuery(query: Record<string, unknown>) {
  const search = typeof query['search'] === 'string' ? query['search'].trim() : '';
  const rawStatus = typeof query['status'] === 'string' ? query['status'].trim() : 'all';
  const status = (SHIPMENT_STATUSES as readonly string[]).includes(rawStatus)
    ? (rawStatus as ShipmentStatus)
    : ('all' as const);
  const carrierCode =
    typeof query['carrierCode'] === 'string' ? query['carrierCode'].trim().toLowerCase() : '';
  const warehouseId = typeof query['warehouseId'] === 'string' ? query['warehouseId'].trim() : '';
  if (warehouseId) {
    assertValidObjectId(warehouseId, 'warehouseId');
  }
  const orderNumber =
    typeof query['orderNumber'] === 'string' ? query['orderNumber'].trim().toUpperCase() : '';
  const trackingNumber =
    typeof query['trackingNumber'] === 'string' ? query['trackingNumber'].trim() : '';

  const sort = query['sort'] === 'oldest' ? ('oldest' as const) : ('newest' as const);
  const page = Math.max(1, parseIntParam(query['page'], 1));
  const limit = Math.min(100, Math.max(1, parseIntParam(query['limit'], 20)));

  return {
    search,
    status,
    carrierCode,
    warehouseId,
    orderNumber,
    trackingNumber,
    dateFrom: parseDateFilter(query['dateFrom'], false),
    dateTo: parseDateFilter(query['dateTo'], true),
    sort,
    page,
    limit,
  };
}
