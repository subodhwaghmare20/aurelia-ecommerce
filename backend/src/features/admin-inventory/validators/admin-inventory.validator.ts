import { HTTP_STATUS } from '../../../constants/http-status.constants';
import type { ApiErrorDetail } from '../../../types/api-response.types';
import { ApiError } from '../../../utils/api-error.util';
import { assertValidObjectId } from '../../../utils/object-id.util';
import type { InventoryMovementType } from '../../orders/models/inventory-movement.model';
import type { StockTransferStatus } from '../models/stock-transfer.model';
import type {
  InventoryListQuery,
  MovementListQuery,
  StockAdjustmentInput,
  StockAdjustmentType,
  StockReceiveInput,
  StockTransferCreateInput,
  ThresholdUpdateInput,
  WarehouseWriteInput,
} from '../types/admin-inventory.types';

const WAREHOUSE_CODE_REGEX = /^[A-Z0-9_-]{2,24}$/;
const ADJUSTMENT_TYPES: readonly StockAdjustmentType[] = [
  'increase',
  'decrease',
  'set_count',
  'damaged',
  'expired',
  'returned',
  'lost',
  'found',
  'opening_stock',
];
const MOVEMENT_TYPES: readonly InventoryMovementType[] = [
  'order_deduction',
  'cancellation_restoration',
  'opening_stock',
  'stock_received',
  'stock_adjustment',
  'stock_reserved',
  'stock_released',
  'stock_deducted',
  'stock_returned',
  'stock_damaged',
  'stock_transferred_in',
  'stock_transferred_out',
];

function asPlainRecord(value: unknown, label = 'Request body'): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, `${label} must be a JSON object.`);
  }
  return value as Record<string, unknown>;
}

function parseOptionalString(
  raw: unknown,
  field: string,
  maxLen: number,
  errors: ApiErrorDetail[],
): string | undefined {
  if (raw === undefined) {
    return undefined;
  }
  if (typeof raw !== 'string') {
    errors.push({ field, message: `${field} must be a string.` });
    return undefined;
  }
  const trimmed = raw.trim();
  if (trimmed.length > maxLen) {
    errors.push({ field, message: `${field} must not exceed ${maxLen} characters.` });
    return undefined;
  }
  return trimmed;
}

function parseOptionalIdempotencyKey(
  raw: unknown,
  headerVal: string | string[] | undefined,
  errors: ApiErrorDetail[],
): string | null {
  const candidate =
    typeof raw === 'string' && raw.trim()
      ? raw.trim()
      : typeof headerVal === 'string' && headerVal.trim()
        ? headerVal.trim()
        : null;
  if (!candidate) {
    return null;
  }
  if (candidate.length > 128) {
    errors.push({
      field: 'idempotencyKey',
      message: 'Idempotency key cannot exceed 128 characters.',
    });
    return null;
  }
  return candidate;
}

export function parseWarehouseWritePayload(
  rawBody: unknown,
  isCreate: boolean,
): WarehouseWriteInput {
  const body = asPlainRecord(rawBody);
  const errors: ApiErrorDetail[] = [];

  const name = parseOptionalString(body['name'], 'name', 120, errors);
  const code = parseOptionalString(body['code'], 'code', 24, errors)?.toUpperCase();
  const addressLine1 = parseOptionalString(body['addressLine1'], 'addressLine1', 200, errors);
  const addressLine2 = parseOptionalString(body['addressLine2'], 'addressLine2', 200, errors);
  const city = parseOptionalString(body['city'], 'city', 100, errors);
  const state = parseOptionalString(body['state'], 'state', 100, errors);
  const postalCode = parseOptionalString(body['postalCode'], 'postalCode', 20, errors);
  const country = parseOptionalString(body['country'], 'country', 80, errors);
  const contactName = parseOptionalString(body['contactName'], 'contactName', 120, errors);
  const contactPhone = parseOptionalString(body['contactPhone'], 'contactPhone', 30, errors);
  const contactEmail = parseOptionalString(body['contactEmail'], 'contactEmail', 160, errors);
  const notes = parseOptionalString(body['notes'], 'notes', 500, errors);

  if (isCreate) {
    if (!name || name.length < 2) {
      errors.push({ field: 'name', message: 'Warehouse name is required.' });
    }
    if (!code || !WAREHOUSE_CODE_REGEX.test(code)) {
      errors.push({
        field: 'code',
        message: 'Warehouse code must be 2-24 uppercase alphanumeric/hyphen/underscore characters.',
      });
    }
    if (!addressLine1) {
      errors.push({ field: 'addressLine1', message: 'Warehouse street address is required.' });
    }
    if (!city) {
      errors.push({ field: 'city', message: 'City is required.' });
    }
    if (!state) {
      errors.push({ field: 'state', message: 'State is required.' });
    }
    if (!postalCode) {
      errors.push({ field: 'postalCode', message: 'Postal code is required.' });
    }
  } else if (code !== undefined && !WAREHOUSE_CODE_REGEX.test(code)) {
    errors.push({
      field: 'code',
      message: 'Warehouse code must be 2-24 uppercase alphanumeric/hyphen/underscore characters.',
    });
  }

  let isPrimary: boolean | undefined;
  if (body['isPrimary'] !== undefined) {
    if (typeof body['isPrimary'] === 'boolean') {
      isPrimary = body['isPrimary'];
    } else {
      errors.push({ field: 'isPrimary', message: 'isPrimary must be boolean.' });
    }
  }

  let status: 'active' | 'inactive' | undefined;
  if (body['status'] !== undefined) {
    if (body['status'] === 'active' || body['status'] === 'inactive') {
      status = body['status'];
    } else {
      errors.push({ field: 'status', message: 'Status must be active or inactive.' });
    }
  }

  if (errors.length > 0) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      errors[0]?.message ?? 'Invalid warehouse payload.',
      errors,
    );
  }

  return {
    name,
    code,
    addressLine1,
    addressLine2,
    city,
    state,
    postalCode,
    country,
    contactName,
    contactPhone,
    contactEmail,
    isPrimary,
    status,
    notes,
  };
}

function parsePositiveIntQuery(raw: unknown, fallback: number): number {
  if (typeof raw !== 'string') {
    return fallback;
  }
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function parseInventoryListQuery(query: Record<string, unknown>): InventoryListQuery {
  const search = typeof query['search'] === 'string' ? query['search'].trim() : '';
  const warehouseId = typeof query['warehouseId'] === 'string' ? query['warehouseId'].trim() : '';
  if (warehouseId) {
    assertValidObjectId(warehouseId, 'warehouseId');
  }
  const rawStatus = typeof query['stockStatus'] === 'string' ? query['stockStatus'].trim() : 'all';
  const stockStatus =
    rawStatus === 'healthy' || rawStatus === 'low_stock' || rawStatus === 'out_of_stock'
      ? rawStatus
      : 'all';
  const page = Math.max(1, parsePositiveIntQuery(query['page'], 1));
  const limit = Math.min(100, Math.max(1, parsePositiveIntQuery(query['limit'], 25)));
  return { search, warehouseId, stockStatus, page, limit };
}

export function parseReceiveStockPayload(
  rawBody: unknown,
  idempotencyHeader: string | string[] | undefined,
): StockReceiveInput {
  const body = asPlainRecord(rawBody);
  const errors: ApiErrorDetail[] = [];

  const productId = typeof body['productId'] === 'string' ? body['productId'].trim() : '';
  const warehouseId = typeof body['warehouseId'] === 'string' ? body['warehouseId'].trim() : '';
  assertValidObjectId(productId, 'productId');
  assertValidObjectId(warehouseId, 'warehouseId');

  const variantSku =
    typeof body['variantSku'] === 'string' && body['variantSku'].trim().length > 0
      ? body['variantSku'].trim().toUpperCase()
      : null;

  const quantity = Number(body['quantity']);
  if (!Number.isInteger(quantity) || quantity <= 0 || quantity > 1_000_000) {
    errors.push({
      field: 'quantity',
      message: 'Received quantity must be a positive whole number.',
    });
  }

  const reason = parseOptionalString(body['reason'], 'reason', 300, errors) ?? 'Stock received';
  const supplierReference =
    parseOptionalString(body['supplierReference'], 'supplierReference', 120, errors) ?? '';
  const purchaseReference =
    parseOptionalString(body['purchaseReference'], 'purchaseReference', 120, errors) ?? '';

  let unitCost: number | null = null;
  if (body['unitCost'] !== undefined && body['unitCost'] !== null && body['unitCost'] !== '') {
    const parsedCost = Number(body['unitCost']);
    if (!Number.isFinite(parsedCost) || parsedCost < 0) {
      errors.push({ field: 'unitCost', message: 'unitCost must be a non-negative number.' });
    } else {
      unitCost = Math.round(parsedCost * 100) / 100;
    }
  }

  let reorderLevel: number | undefined;
  if (body['reorderLevel'] !== undefined) {
    const parsed = Number(body['reorderLevel']);
    if (!Number.isInteger(parsed) || parsed < 0) {
      errors.push({
        field: 'reorderLevel',
        message: 'reorderLevel must be a non-negative integer.',
      });
    } else {
      reorderLevel = parsed;
    }
  }

  let maxStockLevel: number | null | undefined;
  if (body['maxStockLevel'] === null || body['maxStockLevel'] === '') {
    maxStockLevel = null;
  } else if (body['maxStockLevel'] !== undefined) {
    const parsed = Number(body['maxStockLevel']);
    if (!Number.isInteger(parsed) || parsed < 0) {
      errors.push({
        field: 'maxStockLevel',
        message: 'maxStockLevel must be a non-negative integer or null.',
      });
    } else {
      maxStockLevel = parsed;
    }
  }

  const idempotencyKey = parseOptionalIdempotencyKey(
    body['idempotencyKey'],
    idempotencyHeader,
    errors,
  );

  if (errors.length > 0) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      errors[0]?.message ?? 'Invalid stock receive payload.',
      errors,
    );
  }

  return {
    productId,
    variantSku,
    warehouseId,
    quantity,
    reason,
    supplierReference,
    purchaseReference,
    unitCost,
    reorderLevel,
    maxStockLevel,
    idempotencyKey,
  };
}

export function parseAdjustStockPayload(
  rawBody: unknown,
  idempotencyHeader: string | string[] | undefined,
): StockAdjustmentInput {
  const body = asPlainRecord(rawBody);
  const errors: ApiErrorDetail[] = [];

  const productId = typeof body['productId'] === 'string' ? body['productId'].trim() : '';
  const warehouseId = typeof body['warehouseId'] === 'string' ? body['warehouseId'].trim() : '';
  assertValidObjectId(productId, 'productId');
  assertValidObjectId(warehouseId, 'warehouseId');

  const variantSku =
    typeof body['variantSku'] === 'string' && body['variantSku'].trim().length > 0
      ? body['variantSku'].trim().toUpperCase()
      : null;

  const adjustmentType = body['adjustmentType'] as StockAdjustmentType;
  if (!ADJUSTMENT_TYPES.includes(adjustmentType)) {
    errors.push({ field: 'adjustmentType', message: 'Invalid stock adjustment type.' });
  }

  const quantity = Number(body['quantity']);
  const minQty = adjustmentType === 'set_count' ? 0 : 1;
  if (!Number.isInteger(quantity) || quantity < minQty || quantity > 1_000_000) {
    errors.push({
      field: 'quantity',
      message:
        adjustmentType === 'set_count'
          ? 'Count must be a non-negative whole number.'
          : 'Adjustment quantity must be a positive whole number.',
    });
  }

  const reason = parseOptionalString(body['reason'], 'reason', 300, errors) ?? '';
  if (reason.length < 3) {
    errors.push({
      field: 'reason',
      message: 'A descriptive adjustment reason (minimum 3 characters) is required.',
    });
  }

  const referenceId = parseOptionalString(body['referenceId'], 'referenceId', 120, errors) ?? null;
  const idempotencyKey = parseOptionalIdempotencyKey(
    body['idempotencyKey'],
    idempotencyHeader,
    errors,
  );

  if (errors.length > 0) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      errors[0]?.message ?? 'Invalid stock adjustment payload.',
      errors,
    );
  }

  return {
    productId,
    variantSku,
    warehouseId,
    adjustmentType,
    quantity,
    reason,
    referenceType: 'adjustment',
    referenceId,
    idempotencyKey,
  };
}

export function parseThresholdUpdatePayload(rawBody: unknown): ThresholdUpdateInput {
  const body = asPlainRecord(rawBody);
  const errors: ApiErrorDetail[] = [];

  const reorderLevel = Number(body['reorderLevel']);
  if (!Number.isInteger(reorderLevel) || reorderLevel < 0 || reorderLevel > 1_000_000) {
    errors.push({
      field: 'reorderLevel',
      message: 'Reorder level must be a non-negative integer.',
    });
  }

  let maxStockLevel: number | null = null;
  if (
    body['maxStockLevel'] !== null &&
    body['maxStockLevel'] !== undefined &&
    body['maxStockLevel'] !== ''
  ) {
    const parsed = Number(body['maxStockLevel']);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 10_000_000) {
      errors.push({
        field: 'maxStockLevel',
        message: 'Max stock level must be a non-negative integer or null.',
      });
    } else if (Number.isInteger(reorderLevel) && parsed < reorderLevel) {
      errors.push({
        field: 'maxStockLevel',
        message: 'Max stock level cannot be lower than reorder level.',
      });
    } else {
      maxStockLevel = parsed;
    }
  }

  if (errors.length > 0) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      errors[0]?.message ?? 'Invalid threshold update payload.',
      errors,
    );
  }

  return { reorderLevel, maxStockLevel };
}

export function parseStockTransferCreatePayload(
  rawBody: unknown,
  idempotencyHeader: string | string[] | undefined,
): StockTransferCreateInput {
  const body = asPlainRecord(rawBody);
  const errors: ApiErrorDetail[] = [];

  const sourceWarehouseId =
    typeof body['sourceWarehouseId'] === 'string' ? body['sourceWarehouseId'].trim() : '';
  const destinationWarehouseId =
    typeof body['destinationWarehouseId'] === 'string' ? body['destinationWarehouseId'].trim() : '';

  assertValidObjectId(sourceWarehouseId, 'sourceWarehouseId');
  assertValidObjectId(destinationWarehouseId, 'destinationWarehouseId');

  if (sourceWarehouseId === destinationWarehouseId) {
    errors.push({
      field: 'destinationWarehouseId',
      message: 'Destination warehouse must differ from source warehouse.',
    });
  }

  const rawItems = body['items'];
  if (!Array.isArray(rawItems) || rawItems.length === 0 || rawItems.length > 50) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Transfer must contain 1 to 50 line items.');
  }

  const items: Array<{ productId: string; variantSku: string | null; quantity: number }> = [];
  const dedup = new Set<string>();

  for (let i = 0; i < rawItems.length; i += 1) {
    const line = asPlainRecord(rawItems[i], `items[${i}]`);
    const productId = typeof line['productId'] === 'string' ? line['productId'].trim() : '';
    assertValidObjectId(productId, `items[${i}].productId`);
    const variantSku =
      typeof line['variantSku'] === 'string' && line['variantSku'].trim()
        ? line['variantSku'].trim().toUpperCase()
        : null;
    const key = `${productId}::${variantSku ?? ''}`;
    if (dedup.has(key)) {
      errors.push({
        field: `items[${i}]`,
        message: 'Duplicate product/variant lines are not allowed in a single transfer.',
      });
    }
    dedup.add(key);

    const quantity = Number(line['quantity']);
    if (!Number.isInteger(quantity) || quantity <= 0 || quantity > 1_000_000) {
      errors.push({
        field: `items[${i}].quantity`,
        message: 'Transfer item quantity must be a positive whole number.',
      });
    }
    items.push({ productId, variantSku, quantity });
  }

  const notes = parseOptionalString(body['notes'], 'notes', 500, errors) ?? '';
  const status = body['status'] === 'draft' ? 'draft' : 'initiated';
  const idempotencyKey = parseOptionalIdempotencyKey(
    body['idempotencyKey'],
    idempotencyHeader,
    errors,
  );

  if (errors.length > 0) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      errors[0]?.message ?? 'Invalid stock transfer payload.',
      errors,
    );
  }

  return {
    sourceWarehouseId,
    destinationWarehouseId,
    items,
    notes,
    status,
    idempotencyKey,
  };
}

export function parseMovementListQuery(query: Record<string, unknown>): MovementListQuery {
  const search = typeof query['search'] === 'string' ? query['search'].trim() : '';
  const warehouseId = typeof query['warehouseId'] === 'string' ? query['warehouseId'].trim() : '';
  const productId = typeof query['productId'] === 'string' ? query['productId'].trim() : '';
  if (warehouseId) {
    assertValidObjectId(warehouseId, 'warehouseId');
  }
  if (productId) {
    assertValidObjectId(productId, 'productId');
  }

  const rawType = typeof query['movementType'] === 'string' ? query['movementType'].trim() : 'all';
  const movementType = (MOVEMENT_TYPES as readonly string[]).includes(rawType)
    ? (rawType as InventoryMovementType)
    : 'all';

  let dateFrom: Date | null = null;
  if (typeof query['dateFrom'] === 'string' && query['dateFrom'].trim()) {
    const parsed = new Date(query['dateFrom'].trim());
    if (!Number.isNaN(parsed.getTime())) {
      dateFrom = parsed;
    }
  }

  let dateTo: Date | null = null;
  if (typeof query['dateTo'] === 'string' && query['dateTo'].trim()) {
    const parsed = new Date(query['dateTo'].trim());
    if (!Number.isNaN(parsed.getTime())) {
      dateTo = parsed;
    }
  }

  const page = Math.max(1, parsePositiveIntQuery(query['page'], 1));
  const limit = Math.min(100, Math.max(1, parsePositiveIntQuery(query['limit'], 25)));

  return { search, warehouseId, productId, movementType, dateFrom, dateTo, page, limit };
}

export function parseTransferListQuery(query: Record<string, unknown>): {
  readonly status: 'all' | StockTransferStatus;
  readonly warehouseId: string;
  readonly page: number;
  readonly limit: number;
} {
  const rawStatus = typeof query['status'] === 'string' ? query['status'].trim() : 'all';
  const validStatuses: readonly StockTransferStatus[] = [
    'draft',
    'initiated',
    'in_transit',
    'completed',
    'cancelled',
  ];
  const status = (validStatuses as readonly string[]).includes(rawStatus)
    ? (rawStatus as StockTransferStatus)
    : 'all';

  const warehouseId = typeof query['warehouseId'] === 'string' ? query['warehouseId'].trim() : '';
  if (warehouseId) {
    assertValidObjectId(warehouseId, 'warehouseId');
  }
  const page = Math.max(1, parsePositiveIntQuery(query['page'], 1));
  const limit = Math.min(100, Math.max(1, parsePositiveIntQuery(query['limit'], 25)));

  return { status, warehouseId, page, limit };
}
