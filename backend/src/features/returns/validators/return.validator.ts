import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import {
  RETURN_ITEM_CONDITIONS,
  RETURN_REQUESTED_RESOLUTIONS,
  RETURN_STATUSES,
  type ReturnItemCondition,
  type ReturnRequestedResolution,
  type ReturnShippingPayer,
  type ReturnStatus,
} from '../types/return.types';

function readString(value: unknown, field: string, min: number, max: number): string {
  if (typeof value !== 'string') {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, `${field} is required`);
  }
  const trimmed = value.trim();
  if (trimmed.length < min || trimmed.length > max) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `${field} must be between ${min} and ${max} characters`,
    );
  }
  return trimmed;
}

export function validateCreateReturnPayload(body: Record<string, unknown>): {
  readonly orderIdentifier: string;
  readonly items: ReadonlyArray<{ readonly orderItemId: string; readonly quantity: number }>;
  readonly reasonCode: string;
  readonly detailedExplanation: string;
  readonly productCondition: ReturnItemCondition;
  readonly requestedResolution: ReturnRequestedResolution;
} {
  const orderIdentifier = readString(body['orderId'] ?? body['orderNumber'], 'orderId', 1, 64);
  const reasonCode = readString(body['reasonCode'], 'reasonCode', 2, 64);
  const detailedExplanation = readString(
    body['detailedExplanation'] ?? body['explanation'],
    'detailedExplanation',
    5,
    3000,
  );

  const rawCondition =
    typeof body['productCondition'] === 'string' ? body['productCondition'].trim() : '';
  if (!RETURN_ITEM_CONDITIONS.includes(rawCondition as ReturnItemCondition)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid productCondition value');
  }

  let requestedResolution: ReturnRequestedResolution = 'refund';
  if (body['requestedResolution'] !== undefined && body['requestedResolution'] !== '') {
    const rawRes =
      typeof body['requestedResolution'] === 'string' ? body['requestedResolution'].trim() : '';
    if (!RETURN_REQUESTED_RESOLUTIONS.includes(rawRes as ReturnRequestedResolution)) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid requestedResolution value');
    }
    requestedResolution = rawRes as ReturnRequestedResolution;
  }

  // Handle multipart JSON-encoded items array or direct array
  let rawItems = body['items'];
  if (typeof rawItems === 'string') {
    try {
      rawItems = JSON.parse(rawItems);
    } catch {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid items JSON payload');
    }
  }
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'At least one return item must be selected');
  }

  const items = rawItems.map((entry, idx) => {
    if (!entry || typeof entry !== 'object') {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, `Return item at index ${idx} is invalid`);
    }
    const obj = entry as Record<string, unknown>;
    const orderItemId = readString(obj['orderItemId'], `items[${idx}].orderItemId`, 1, 64);
    const qty = Number(obj['quantity']);
    if (!Number.isInteger(qty) || qty < 1 || qty > 100) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `items[${idx}].quantity must be a whole number >= 1`,
      );
    }
    return { orderItemId, quantity: qty };
  });

  return {
    orderIdentifier,
    items,
    reasonCode,
    detailedExplanation,
    productCondition: rawCondition as ReturnItemCondition,
    requestedResolution,
  };
}

export function validateAdminApproveReturnPayload(body: Record<string, unknown>): {
  readonly notes: string | null;
} {
  const notes =
    typeof body['notes'] === 'string' ? body['notes'].trim().slice(0, 1000) || null : null;
  return { notes };
}

export function validateAdminRejectReturnPayload(body: Record<string, unknown>): {
  readonly rejectionReason: string;
  readonly notes: string | null;
} {
  const rejectionReason = readString(
    body['rejectionReason'] ?? body['reason'],
    'Rejection reason',
    5,
    1000,
  );
  const notes =
    typeof body['notes'] === 'string' ? body['notes'].trim().slice(0, 1000) || null : null;
  return { rejectionReason, notes };
}

export function validateAdminUpdateReturnStatusPayload(body: Record<string, unknown>): {
  readonly status: ReturnStatus;
  readonly reason: string;
  readonly note: string | null;
  readonly pickupCarrierName: string | null;
  readonly pickupTrackingNumber: string | null;
  readonly pickupScheduledAt: Date | null;
  readonly returnShipmentReference: string | null;
} {
  const rawStatus = typeof body['status'] === 'string' ? body['status'].trim() : '';
  if (!RETURN_STATUSES.includes(rawStatus as ReturnStatus)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid return status');
  }
  const reason =
    typeof body['reason'] === 'string' && body['reason'].trim()
      ? body['reason'].trim().slice(0, 500)
      : `Return transitioned to ${rawStatus}`;
  const note = typeof body['note'] === 'string' ? body['note'].trim().slice(0, 1000) || null : null;

  let pickupScheduledAt: Date | null = null;
  if (typeof body['pickupScheduledAt'] === 'string' && body['pickupScheduledAt'].trim()) {
    const d = new Date(body['pickupScheduledAt']);
    if (Number.isNaN(d.getTime())) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid pickupScheduledAt timestamp');
    }
    pickupScheduledAt = d;
  }

  return {
    status: rawStatus as ReturnStatus,
    reason,
    note,
    pickupCarrierName:
      typeof body['pickupCarrierName'] === 'string'
        ? body['pickupCarrierName'].trim().slice(0, 120) || null
        : null,
    pickupTrackingNumber:
      typeof body['pickupTrackingNumber'] === 'string'
        ? body['pickupTrackingNumber'].trim().slice(0, 120) || null
        : null,
    pickupScheduledAt,
    returnShipmentReference:
      typeof body['returnShipmentReference'] === 'string'
        ? body['returnShipmentReference'].trim().slice(0, 120) || null
        : null,
  };
}

export function validateReturnInspectionPayload(body: Record<string, unknown>): {
  readonly overallResult: 'passed' | 'failed' | 'partial';
  readonly notes: string;
  readonly itemResults: ReadonlyArray<{
    readonly orderItemId: string;
    readonly quantityReceived: number;
    readonly condition: string;
    readonly passed: boolean;
    readonly restockable: boolean;
    readonly restockQuantity: number;
    readonly notes: string;
  }>;
} {
  const rawOverall = typeof body['overallResult'] === 'string' ? body['overallResult'].trim() : '';
  if (rawOverall !== 'passed' && rawOverall !== 'failed' && rawOverall !== 'partial') {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      'overallResult must be one of passed, failed, or partial',
    );
  }
  const notes = typeof body['notes'] === 'string' ? body['notes'].trim().slice(0, 2000) : '';

  let rawResults = body['itemResults'];
  if (typeof rawResults === 'string') {
    try {
      rawResults = JSON.parse(rawResults);
    } catch {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid itemResults JSON payload');
    }
  }
  if (!Array.isArray(rawResults) || rawResults.length === 0) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'At least one item inspection result is required');
  }

  const itemResults = rawResults.map((entry, idx) => {
    if (!entry || typeof entry !== 'object') {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, `itemResults[${idx}] is invalid`);
    }
    const obj = entry as Record<string, unknown>;
    const orderItemId = readString(obj['orderItemId'], `itemResults[${idx}].orderItemId`, 1, 64);
    const quantityReceived = Number(obj['quantityReceived']);
    if (!Number.isInteger(quantityReceived) || quantityReceived < 0) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `itemResults[${idx}].quantityReceived must be >= 0`,
      );
    }
    const condition = readString(
      obj['condition'] ?? 'inspected',
      `itemResults[${idx}].condition`,
      2,
      80,
    );
    const passed = Boolean(obj['passed']);
    const restockable = Boolean(obj['restockable']);
    const restockQuantityRaw =
      obj['restockQuantity'] !== undefined
        ? Number(obj['restockQuantity'])
        : restockable && passed
          ? quantityReceived
          : 0;
    if (
      !Number.isInteger(restockQuantityRaw) ||
      restockQuantityRaw < 0 ||
      restockQuantityRaw > quantityReceived
    ) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `itemResults[${idx}].restockQuantity must be between 0 and quantityReceived`,
      );
    }
    const itemNotes = typeof obj['notes'] === 'string' ? obj['notes'].trim().slice(0, 500) : '';

    return {
      orderItemId,
      quantityReceived,
      condition,
      passed,
      restockable,
      restockQuantity: restockable ? restockQuantityRaw : 0,
      notes: itemNotes,
    };
  });

  return { overallResult: rawOverall, notes, itemResults };
}

export function validateReturnPolicyPayload(body: Record<string, unknown>): {
  readonly name: string;
  readonly isDefault: boolean;
  readonly isActive: boolean;
  readonly priority: number;
  readonly returnWindowDays: number;
  readonly eligibleCategoryIds: readonly string[];
  readonly eligibleProductIds: readonly string[];
  readonly nonReturnableProductIds: readonly string[];
  readonly allowedReasons: ReadonlyArray<{
    readonly code: string;
    readonly label: string;
    readonly requiresEvidence: boolean;
    readonly sellerPaidShippingEligible: boolean;
  }>;
  readonly conditionRequirements: readonly string[];
  readonly allowOpenedProducts: boolean;
  readonly allowPartialReturns: boolean;
  readonly returnShippingPayer: ReturnShippingPayer;
  readonly refundMethodRules: {
    readonly allowOriginalPaymentRefund: boolean;
    readonly shippingRefundableOnSellerPaid: boolean;
    readonly restockingFeePercentage: number;
  };
  readonly restoreCouponOnFullPreShipCancel: boolean;
} {
  const name = readString(body['name'], 'Policy name', 3, 140);
  const returnWindowDays = Number(body['returnWindowDays']);
  if (!Number.isInteger(returnWindowDays) || returnWindowDays < 0 || returnWindowDays > 365) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      'returnWindowDays must be an integer between 0 and 365',
    );
  }
  const priority = body['priority'] !== undefined ? Number(body['priority']) : 10;
  const payerRaw =
    typeof body['returnShippingPayer'] === 'string'
      ? body['returnShippingPayer'].trim()
      : 'conditional_seller_on_defect';
  if (
    payerRaw !== 'customer_paid' &&
    payerRaw !== 'seller_paid' &&
    payerRaw !== 'conditional_seller_on_defect'
  ) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid returnShippingPayer value');
  }

  const toStringArray = (val: unknown): string[] =>
    Array.isArray(val)
      ? val
          .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
          .map((v) => v.trim())
      : [];

  const rawReasons = Array.isArray(body['allowedReasons']) ? body['allowedReasons'] : [];
  const allowedReasons = rawReasons
    .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
    .map((r) => ({
      code: (typeof r['code'] === 'string' ? r['code'] : '').trim().slice(0, 60),
      label: (typeof r['label'] === 'string' ? r['label'] : '').trim().slice(0, 140),
      requiresEvidence: Boolean(r['requiresEvidence']),
      sellerPaidShippingEligible: Boolean(r['sellerPaidShippingEligible']),
    }))
    .filter((r) => r.code.length > 0 && r.label.length > 0);

  const rulesRaw =
    body['refundMethodRules'] && typeof body['refundMethodRules'] === 'object'
      ? (body['refundMethodRules'] as Record<string, unknown>)
      : {};
  const restockingFeePercentage = Number(rulesRaw['restockingFeePercentage'] ?? 0);
  if (
    !Number.isFinite(restockingFeePercentage) ||
    restockingFeePercentage < 0 ||
    restockingFeePercentage > 100
  ) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      'restockingFeePercentage must be between 0 and 100',
    );
  }

  return {
    name,
    isDefault: Boolean(body['isDefault']),
    isActive: body['isActive'] !== false,
    priority: Number.isFinite(priority) ? Math.trunc(priority) : 10,
    returnWindowDays,
    eligibleCategoryIds: toStringArray(body['eligibleCategoryIds']),
    eligibleProductIds: toStringArray(body['eligibleProductIds']),
    nonReturnableProductIds: toStringArray(body['nonReturnableProductIds']),
    allowedReasons,
    conditionRequirements: toStringArray(body['conditionRequirements']),
    allowOpenedProducts: body['allowOpenedProducts'] !== false,
    allowPartialReturns: body['allowPartialReturns'] !== false,
    returnShippingPayer: payerRaw,
    refundMethodRules: {
      allowOriginalPaymentRefund: rulesRaw['allowOriginalPaymentRefund'] !== false,
      shippingRefundableOnSellerPaid: rulesRaw['shippingRefundableOnSellerPaid'] !== false,
      restockingFeePercentage,
    },
    restoreCouponOnFullPreShipCancel: Boolean(body['restoreCouponOnFullPreShipCancel']),
  };
}

export function validateReturnListQuery(query: Record<string, unknown>) {
  const pageRaw = typeof query['page'] === 'string' ? Number.parseInt(query['page'], 10) : 1;
  const limitRaw = typeof query['limit'] === 'string' ? Number.parseInt(query['limit'], 10) : 15;
  const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? pageRaw : 1;
  const limit = Number.isFinite(limitRaw) && limitRaw >= 1 && limitRaw <= 50 ? limitRaw : 15;
  const status =
    typeof query['status'] === 'string' &&
    RETURN_STATUSES.includes(query['status'].trim() as ReturnStatus)
      ? (query['status'].trim() as ReturnStatus)
      : undefined;
  const search =
    typeof query['search'] === 'string' ? query['search'].trim().slice(0, 80) : undefined;
  return { page, limit, status, search: search || undefined };
}
