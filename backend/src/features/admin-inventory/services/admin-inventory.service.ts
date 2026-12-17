import type { Request } from 'express';
import mongoose, { type Types } from 'mongoose';
import type { AuthorizedSubject } from '../../../authorization/types/authorization.types';
import { recordSecurityAuditEvent } from '../../../authorization/utils/authorization.utils';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ProductModel } from '../../../modules/products/models/product.model';
import { ApiError } from '../../../utils/api-error.util';
import { assertValidObjectId } from '../../../utils/object-id.util';
import { buildCsvDocument } from '../../admin-analytics/utils/csv-export.util';
import {
  InventoryMovementModel,
  type InventoryMovementType,
} from '../../orders/models/inventory-movement.model';
import { executeWithOptionalTransaction } from '../../orders/utils/transaction.util';
import { computeAvailableToSell, InventoryItemModel } from '../models/inventory-item.model';
import { StockTransferModel } from '../models/stock-transfer.model';
import { WarehouseModel } from '../models/warehouse.model';
import type {
  InventoryItemDto,
  InventoryListQuery,
  InventoryMovementDto,
  InventorySummaryDto,
  MovementListQuery,
  StockAdjustmentInput,
  StockHealthStatus,
  StockReceiveInput,
  ThresholdUpdateInput,
} from '../types/admin-inventory.types';
import { inventorySyncService } from './inventory-sync.service';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function classifyHealth(available: number, reorderLevel: number): StockHealthStatus {
  if (available <= 0) {
    return 'out_of_stock';
  }
  if (available <= reorderLevel) {
    return 'low_stock';
  }
  return 'healthy';
}

export class AdminInventoryService {
  public async getSummary(): Promise<InventorySummaryDto> {
    const [itemAgg, activeWarehousesCount, pendingTransfersCount] = await Promise.all([
      InventoryItemModel.aggregate<{
        totalSkus: number;
        totalPhysical: number;
        totalReserved: number;
        totalAvailable: number;
        lowStockCount: number;
        outOfStockCount: number;
      }>([
        {
          $project: {
            physicalStock: 1,
            reservedStock: 1,
            reorderLevel: 1,
            available: {
              $max: [0, { $subtract: ['$physicalStock', '$reservedStock'] }],
            },
          },
        },
        {
          $group: {
            _id: null,
            totalSkus: { $sum: 1 },
            totalPhysical: { $sum: '$physicalStock' },
            totalReserved: { $sum: '$reservedStock' },
            totalAvailable: { $sum: '$available' },
            outOfStockCount: {
              $sum: { $cond: [{ $lte: ['$available', 0] }, 1, 0] },
            },
            lowStockCount: {
              $sum: {
                $cond: [
                  {
                    $and: [{ $gt: ['$available', 0] }, { $lte: ['$available', '$reorderLevel'] }],
                  },
                  1,
                  0,
                ],
              },
            },
          },
        },
      ]),
      WarehouseModel.countDocuments({ status: 'active' }).exec(),
      StockTransferModel.countDocuments({
        status: { $in: ['draft', 'initiated', 'in_transit'] },
      }).exec(),
    ]);

    const row = itemAgg[0];
    return {
      totalSkus: row?.totalSkus ?? 0,
      totalUnitsPhysical: row?.totalPhysical ?? 0,
      totalUnitsReserved: row?.totalReserved ?? 0,
      totalUnitsAvailable: row?.totalAvailable ?? 0,
      lowStockCount: row?.lowStockCount ?? 0,
      outOfStockCount: row?.outOfStockCount ?? 0,
      activeWarehousesCount,
      pendingTransfersCount,
    };
  }

  public async listInventory(
    query: InventoryListQuery,
    canViewCost: boolean,
  ): Promise<{
    readonly items: readonly InventoryItemDto[];
    readonly pagination: {
      readonly page: number;
      readonly limit: number;
      readonly totalItems: number;
      readonly totalPages: number;
    };
  }> {
    const match: Record<string, unknown> = {};
    if (query.warehouseId) {
      match['warehouse'] = new mongoose.Types.ObjectId(query.warehouseId);
    }

    if (query.search) {
      const rx = new RegExp(escapeRegex(query.search), 'i');
      const matchedProducts = await ProductModel.find({
        $or: [{ name: rx }, { sku: rx }, { 'variants.variantSku': rx }],
      })
        .select('_id')
        .lean();
      const prodIds = matchedProducts.map((p) => p._id);
      match['$or'] = [
        { sku: rx },
        { variantSku: rx },
        ...(prodIds.length > 0 ? [{ product: { $in: prodIds } }] : []),
      ];
    }

    if (query.stockStatus === 'out_of_stock') {
      match['$expr'] = { $lte: [{ $subtract: ['$physicalStock', '$reservedStock'] }, 0] };
    } else if (query.stockStatus === 'low_stock') {
      match['$expr'] = {
        $and: [
          { $gt: [{ $subtract: ['$physicalStock', '$reservedStock'] }, 0] },
          { $lte: [{ $subtract: ['$physicalStock', '$reservedStock'] }, '$reorderLevel'] },
        ],
      };
    } else if (query.stockStatus === 'healthy') {
      match['$expr'] = {
        $gt: [{ $subtract: ['$physicalStock', '$reservedStock'] }, '$reorderLevel'],
      };
    }

    const skip = (query.page - 1) * query.limit;
    const [docs, totalItems] = await Promise.all([
      InventoryItemModel.find(match)
        .populate('product', 'name slug status')
        .populate('warehouse', 'name code status')
        .sort({ physicalStock: 1, updatedAt: -1 })
        .skip(skip)
        .limit(query.limit)
        .lean(),
      InventoryItemModel.countDocuments(match).exec(),
    ]);

    return {
      items: docs.map((doc) => this.mapInventoryItem(doc, canViewCost)),
      pagination: {
        page: query.page,
        limit: query.limit,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / query.limit)),
      },
    };
  }

  public async listLowStock(
    query: Pick<InventoryListQuery, 'warehouseId' | 'search' | 'page' | 'limit'>,
    canViewCost: boolean,
  ): Promise<{
    readonly items: readonly InventoryItemDto[];
    readonly pagination: {
      readonly page: number;
      readonly limit: number;
      readonly totalItems: number;
      readonly totalPages: number;
    };
  }> {
    const match: Record<string, unknown> = {
      $expr: {
        $lte: [{ $subtract: ['$physicalStock', '$reservedStock'] }, '$reorderLevel'],
      },
    };
    if (query.warehouseId) {
      match['warehouse'] = new mongoose.Types.ObjectId(query.warehouseId);
    }
    if (query.search) {
      const rx = new RegExp(escapeRegex(query.search), 'i');
      const matchedProducts = await ProductModel.find({
        $or: [{ name: rx }, { sku: rx }],
      })
        .select('_id')
        .lean();
      const prodIds = matchedProducts.map((p) => p._id);
      match['$or'] = [
        { sku: rx },
        { variantSku: rx },
        ...(prodIds.length > 0 ? [{ product: { $in: prodIds } }] : []),
      ];
    }

    const skip = (query.page - 1) * query.limit;
    const [docs, totalItems] = await Promise.all([
      InventoryItemModel.find(match)
        .populate('product', 'name slug status')
        .populate('warehouse', 'name code status')
        .sort({ physicalStock: 1, reservedStock: -1, updatedAt: -1 })
        .skip(skip)
        .limit(query.limit)
        .lean(),
      InventoryItemModel.countDocuments(match).exec(),
    ]);

    return {
      items: docs.map((doc) => this.mapInventoryItem(doc, canViewCost)),
      pagination: {
        page: query.page,
        limit: query.limit,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / query.limit)),
      },
    };
  }

  public async receiveStock(
    input: StockReceiveInput,
    actor: AuthorizedSubject,
    canViewCost: boolean,
    req: Request,
  ): Promise<{ readonly item: InventoryItemDto; readonly idempotentReplay: boolean }> {
    if (input.unitCost !== null && !canViewCost) {
      throw new ApiError(
        HTTP_STATUS.FORBIDDEN,
        'Permission inventory:view_cost is required to record or overwrite cost prices.',
      );
    }

    if (input.idempotencyKey) {
      const existingMovement = await InventoryMovementModel.findOne({
        idempotencyKey: input.idempotencyKey,
      }).lean();
      if (existingMovement) {
        const existingItem = await InventoryItemModel.findOne({
          product: existingMovement.product,
          variantSku: existingMovement.variantId,
          warehouse: existingMovement.warehouse,
        })
          .populate('product', 'name slug status')
          .populate('warehouse', 'name code status')
          .lean();
        if (existingItem) {
          return {
            item: this.mapInventoryItem(existingItem, canViewCost),
            idempotentReplay: true,
          };
        }
      }
    }

    const warehouseObjectId = assertValidObjectId(input.warehouseId, 'warehouseId');
    const warehouse = await WarehouseModel.findById(warehouseObjectId).select('status name').lean();
    if (!warehouse) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Target warehouse not found.');
    }
    if (warehouse.status !== 'active') {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        'Cannot receive stock into an inactive warehouse.',
      );
    }

    const resolved = await inventorySyncService.resolveProductSku(
      input.productId,
      input.variantSku,
    );

    const itemId = await executeWithOptionalTransaction(async (session) => {
      const existingItem = await InventoryItemModel.findOne({
        product: resolved.productObjectId,
        variantSku: resolved.variantSku,
        warehouse: warehouseObjectId,
      })
        .session(session)
        .exec();

      let previousStock = 0;
      let newStock = input.quantity;
      let movementType: InventoryMovementType = 'stock_received';
      let savedItemId: Types.ObjectId;

      if (!existingItem) {
        movementType = 'opening_stock';
        const created = await InventoryItemModel.create(
          [
            {
              product: resolved.productObjectId,
              variantSku: resolved.variantSku,
              sku: resolved.sku,
              warehouse: warehouseObjectId,
              physicalStock: input.quantity,
              reservedStock: 0,
              reorderLevel: input.reorderLevel ?? resolved.lowStockThreshold,
              maxStockLevel: input.maxStockLevel ?? null,
              lastCostPrice: canViewCost ? (input.unitCost ?? resolved.currentCostPrice) : null,
              lastReceivedAt: new Date(),
            },
          ],
          { session: session ?? undefined },
        );
        savedItemId = created[0]!._id;
      } else {
        previousStock = existingItem.physicalStock;
        const setFields: Record<string, unknown> = {
          sku: resolved.sku,
          lastReceivedAt: new Date(),
        };
        if (input.reorderLevel !== undefined) {
          setFields['reorderLevel'] = input.reorderLevel;
        }
        if (input.maxStockLevel !== undefined) {
          setFields['maxStockLevel'] = input.maxStockLevel;
        }
        if (canViewCost && input.unitCost !== null) {
          setFields['lastCostPrice'] = input.unitCost;
        }

        const updated = await InventoryItemModel.findOneAndUpdate(
          { _id: existingItem._id },
          {
            $inc: { physicalStock: input.quantity },
            $set: setFields,
          },
          { returnDocument: 'after', session: session ?? undefined },
        ).exec();

        if (!updated) {
          throw new ApiError(
            HTTP_STATUS.INTERNAL_SERVER_ERROR,
            'Failed updating warehouse inventory.',
          );
        }
        newStock = updated.physicalStock;
        savedItemId = updated._id;
      }

      if (canViewCost && input.unitCost !== null) {
        await ProductModel.updateOne(
          { _id: resolved.productObjectId },
          { $set: { 'pricing.costPrice': input.unitCost } },
          { session: session ?? undefined },
        ).exec();
      }

      await InventoryMovementModel.create(
        [
          {
            product: resolved.productObjectId,
            variantId: resolved.variantSku,
            sku: resolved.sku,
            warehouse: warehouseObjectId,
            order: null,
            orderNumber: null,
            movementType,
            quantityDelta: input.quantity,
            previousStock,
            newStock,
            reason: input.reason,
            referenceType: 'receive',
            referenceId: input.purchaseReference || null,
            idempotencyKey: input.idempotencyKey,
            supplierReference: input.supplierReference,
            purchaseReference: input.purchaseReference,
            unitCost: canViewCost ? input.unitCost : null,
            createdBy: new mongoose.Types.ObjectId(actor.id),
          },
        ],
        { session: session ?? undefined },
      );

      await inventorySyncService.syncProductStockFromWarehouses(
        resolved.productObjectId,
        resolved.variantSku,
        session,
      );

      return savedItemId;
    });

    await recordSecurityAuditEvent(req, {
      eventType: 'inventory_received',
      actorUserId: actor.id,
      action: 'admin_receive_inventory',
      targetResource: `inventory:${itemId.toString()}`,
      outcome: 'success',
      reason: `Received ${input.quantity} of ${resolved.sku} at warehouse "${warehouse.name}"`,
    });

    const populated = await InventoryItemModel.findById(itemId)
      .populate('product', 'name slug status')
      .populate('warehouse', 'name code status')
      .lean();

    if (!populated) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Updated inventory item could not be reloaded.');
    }

    return {
      item: this.mapInventoryItem(populated, canViewCost),
      idempotentReplay: false,
    };
  }

  public async adjustStock(
    input: StockAdjustmentInput,
    actor: AuthorizedSubject,
    canViewCost: boolean,
    req: Request,
  ): Promise<{ readonly item: InventoryItemDto; readonly idempotentReplay: boolean }> {
    if (input.idempotencyKey) {
      const existingMovement = await InventoryMovementModel.findOne({
        idempotencyKey: input.idempotencyKey,
      }).lean();
      if (existingMovement) {
        const existingItem = await InventoryItemModel.findOne({
          product: existingMovement.product,
          variantSku: existingMovement.variantId,
          warehouse: existingMovement.warehouse,
        })
          .populate('product', 'name slug status')
          .populate('warehouse', 'name code status')
          .lean();
        if (existingItem) {
          return {
            item: this.mapInventoryItem(existingItem, canViewCost),
            idempotentReplay: true,
          };
        }
      }
    }

    const warehouseObjectId = assertValidObjectId(input.warehouseId, 'warehouseId');
    const warehouse = await WarehouseModel.findById(warehouseObjectId).select('status name').lean();
    if (!warehouse) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Warehouse not found.');
    }

    const resolved = await inventorySyncService.resolveProductSku(
      input.productId,
      input.variantSku,
    );

    const itemId = await executeWithOptionalTransaction(async (session) => {
      let existingItem = await InventoryItemModel.findOne({
        product: resolved.productObjectId,
        variantSku: resolved.variantSku,
        warehouse: warehouseObjectId,
      })
        .session(session)
        .exec();

      if (!existingItem) {
        if (
          input.adjustmentType === 'decrease' ||
          input.adjustmentType === 'damaged' ||
          input.adjustmentType === 'expired' ||
          input.adjustmentType === 'lost'
        ) {
          throw new ApiError(
            HTTP_STATUS.CONFLICT,
            `Cannot reduce stock for ${resolved.sku} because no inventory record exists in warehouse "${warehouse.name}".`,
          );
        }
        const created = await InventoryItemModel.create(
          [
            {
              product: resolved.productObjectId,
              variantSku: resolved.variantSku,
              sku: resolved.sku,
              warehouse: warehouseObjectId,
              physicalStock: 0,
              reservedStock: 0,
              reorderLevel: resolved.lowStockThreshold,
              maxStockLevel: null,
              lastCostPrice: null,
            },
          ],
          { session: session ?? undefined },
        );
        existingItem = created[0]!;
      }

      const previousStock = existingItem.physicalStock;
      let delta = 0;
      let movementType: InventoryMovementType = 'stock_adjustment';

      switch (input.adjustmentType) {
        case 'opening_stock':
          delta = input.quantity;
          movementType = 'opening_stock';
          break;
        case 'increase':
        case 'found':
          delta = input.quantity;
          movementType = 'stock_adjustment';
          break;
        case 'returned':
          delta = input.quantity;
          movementType = 'stock_returned';
          break;
        case 'damaged':
        case 'expired':
          delta = -input.quantity;
          movementType = 'stock_damaged';
          break;
        case 'decrease':
        case 'lost':
          delta = -input.quantity;
          movementType = 'stock_adjustment';
          break;
        case 'set_count':
          delta = input.quantity - previousStock;
          movementType = 'stock_adjustment';
          break;
      }

      if (delta === 0) {
        throw new ApiError(
          HTTP_STATUS.BAD_REQUEST,
          'Stock count already matches the current physical quantity (no change to record).',
        );
      }

      const filter: Record<string, unknown> = { _id: existingItem._id };
      if (delta < 0) {
        const requiredMinimum = Math.abs(delta);
        filter['$expr'] = {
          $gte: [{ $subtract: ['$physicalStock', '$reservedStock'] }, requiredMinimum],
        };
      }

      const updated = await InventoryItemModel.findOneAndUpdate(
        filter,
        {
          $inc: { physicalStock: delta },
          $set: { lastAdjustedAt: new Date() },
        },
        { returnDocument: 'after', session: session ?? undefined },
      ).exec();

      if (!updated) {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          `Insufficient available physical stock for "${resolved.sku}". Physical stock cannot fall below reserved stock (${existingItem.reservedStock}).`,
          [{ field: 'quantity', message: 'NEGATIVE_AVAILABLE_STOCK_REJECTED' }],
        );
      }

      await InventoryMovementModel.create(
        [
          {
            product: resolved.productObjectId,
            variantId: resolved.variantSku,
            sku: resolved.sku,
            warehouse: warehouseObjectId,
            order: null,
            orderNumber: null,
            movementType,
            quantityDelta: delta,
            previousStock,
            newStock: updated.physicalStock,
            reason: input.reason,
            referenceType: input.referenceType ?? 'adjustment',
            referenceId: input.referenceId ?? null,
            idempotencyKey: input.idempotencyKey,
            supplierReference: '',
            purchaseReference: '',
            unitCost: null,
            createdBy: new mongoose.Types.ObjectId(actor.id),
          },
        ],
        { session: session ?? undefined },
      );

      await inventorySyncService.syncProductStockFromWarehouses(
        resolved.productObjectId,
        resolved.variantSku,
        session,
      );

      return updated._id;
    });

    await recordSecurityAuditEvent(req, {
      eventType: 'inventory_adjusted',
      actorUserId: actor.id,
      action: 'admin_adjust_inventory',
      targetResource: `inventory:${itemId.toString()}`,
      outcome: 'success',
      reason: `Adjusted stock for ${resolved.sku} (${input.adjustmentType}: ${input.quantity}) - ${input.reason}`,
    });

    const populated = await InventoryItemModel.findById(itemId)
      .populate('product', 'name slug status')
      .populate('warehouse', 'name code status')
      .lean();

    if (!populated) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Adjusted inventory item could not be reloaded.');
    }

    return {
      item: this.mapInventoryItem(populated, canViewCost),
      idempotentReplay: false,
    };
  }

  public async updateThresholds(
    rawItemId: string,
    input: ThresholdUpdateInput,
    actor: AuthorizedSubject,
    canViewCost: boolean,
    req: Request,
  ): Promise<InventoryItemDto> {
    const id = assertValidObjectId(rawItemId, 'inventoryItemId');
    const updated = await InventoryItemModel.findByIdAndUpdate(
      id,
      {
        $set: {
          reorderLevel: input.reorderLevel,
          maxStockLevel: input.maxStockLevel,
        },
      },
      { returnDocument: 'after' },
    )
      .populate('product', 'name slug status')
      .populate('warehouse', 'name code status')
      .lean();

    if (!updated) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Inventory item not found.');
    }

    const prodId =
      updated.product && typeof updated.product === 'object' && '_id' in updated.product
        ? updated.product._id
        : updated.product;

    await ProductModel.updateOne(
      { _id: prodId },
      { $set: { lowStockThreshold: input.reorderLevel } },
    ).exec();
    await inventorySyncService.syncProductStockFromWarehouses(prodId, updated.variantSku);

    await recordSecurityAuditEvent(req, {
      eventType: 'inventory_threshold_updated',
      actorUserId: actor.id,
      action: 'admin_update_inventory_thresholds',
      targetResource: `inventory:${id.toString()}`,
      outcome: 'success',
      reason: `Updated reorderLevel=${input.reorderLevel}, maxStockLevel=${String(input.maxStockLevel)}`,
    });

    return this.mapInventoryItem(updated, canViewCost);
  }

  public async listMovements(
    query: MovementListQuery,
    canViewCost: boolean,
  ): Promise<{
    readonly movements: readonly InventoryMovementDto[];
    readonly pagination: {
      readonly page: number;
      readonly limit: number;
      readonly totalItems: number;
      readonly totalPages: number;
    };
  }> {
    const filter = this.buildMovementFilter(query);
    const skip = (query.page - 1) * query.limit;

    const [docs, totalItems] = await Promise.all([
      InventoryMovementModel.find(filter)
        .populate('product', 'name')
        .populate('warehouse', 'name code')
        .populate('createdBy', 'fullName email')
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(query.limit)
        .lean(),
      InventoryMovementModel.countDocuments(filter).exec(),
    ]);

    return {
      movements: docs.map((d) => this.mapMovementDto(d, canViewCost)),
      pagination: {
        page: query.page,
        limit: query.limit,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / query.limit)),
      },
    };
  }

  public async exportMovementsCsv(
    query: MovementListQuery,
    canViewCost: boolean,
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<{ readonly csv: string; readonly filename: string }> {
    const filter = this.buildMovementFilter(query);
    const docs = await InventoryMovementModel.find(filter)
      .populate('product', 'name')
      .populate('warehouse', 'name code')
      .populate('createdBy', 'fullName email')
      .sort({ createdAt: -1 })
      .limit(5000)
      .lean();

    const mapped = docs.map((d) => this.mapMovementDto(d, canViewCost));

    const columns = [
      { key: 'createdAt', label: 'Timestamp', format: 'date' as const },
      { key: 'sku', label: 'SKU', format: 'text' as const },
      { key: 'productName', label: 'Product', format: 'text' as const },
      { key: 'warehouseCode', label: 'Warehouse Code', format: 'text' as const },
      { key: 'warehouseName', label: 'Warehouse', format: 'text' as const },
      { key: 'movementType', label: 'Movement Type', format: 'text' as const },
      { key: 'quantityDelta', label: 'Delta', format: 'number' as const },
      { key: 'previousStock', label: 'Previous Stock', format: 'number' as const },
      { key: 'newStock', label: 'New Stock', format: 'number' as const },
      { key: 'referenceType', label: 'Reference Type', format: 'text' as const },
      { key: 'orderNumber', label: 'Order / Reference', format: 'text' as const },
      { key: 'reason', label: 'Reason', format: 'text' as const },
      ...(canViewCost
        ? [{ key: 'unitCost', label: 'Unit Cost', format: 'currency' as const }]
        : []),
      { key: 'createdByName', label: 'Actor', format: 'text' as const },
    ];

    const rows = mapped.map((m) => ({
      createdAt: m.createdAt,
      sku: m.sku,
      productName: m.productName,
      warehouseCode: m.warehouseCode ?? '',
      warehouseName: m.warehouseName ?? 'Storefront Legacy',
      movementType: m.movementType,
      quantityDelta: m.quantityDelta,
      previousStock: m.previousStock,
      newStock: m.newStock,
      referenceType: m.referenceType,
      orderNumber: m.orderNumber ?? m.referenceId ?? '',
      reason: m.reason,
      ...(canViewCost ? { unitCost: m.unitCost ?? '' } : {}),
      createdByName: m.createdByName ?? 'System',
    }));

    const csv = buildCsvDocument(columns, rows);
    const filename = `inventory-movements-${new Date().toISOString().slice(0, 10)}.csv`;

    await recordSecurityAuditEvent(req, {
      eventType: 'report_exported',
      actorUserId: actor.id,
      action: 'admin_export_inventory_movements',
      targetResource: 'inventory_movements:csv',
      outcome: 'success',
      reason: `Exported ${rows.length} inventory movement rows`,
    });

    return { csv, filename };
  }

  private buildMovementFilter(query: MovementListQuery): Record<string, unknown> {
    const filter: Record<string, unknown> = {};
    if (query.warehouseId) {
      filter['warehouse'] = new mongoose.Types.ObjectId(query.warehouseId);
    }
    if (query.productId) {
      filter['product'] = new mongoose.Types.ObjectId(query.productId);
    }
    if (query.movementType !== 'all') {
      filter['movementType'] = query.movementType;
    }
    if (query.search) {
      const rx = new RegExp(escapeRegex(query.search), 'i');
      filter['$or'] = [
        { sku: rx },
        { orderNumber: rx },
        { referenceId: rx },
        { reason: rx },
        { supplierReference: rx },
        { purchaseReference: rx },
      ];
    }
    if (query.dateFrom || query.dateTo) {
      const dateCond: Record<string, Date> = {};
      if (query.dateFrom) {
        dateCond['$gte'] = query.dateFrom;
      }
      if (query.dateTo) {
        dateCond['$lte'] = query.dateTo;
      }
      filter['createdAt'] = dateCond;
    }
    return filter;
  }

  private str(value: unknown, fallback = ''): string {
    if (typeof value === 'string') {
      return value;
    }
    if (value instanceof mongoose.Types.ObjectId) {
      return value.toString();
    }
    return fallback;
  }

  private mapInventoryItem(doc: unknown, canViewCost: boolean): InventoryItemDto {
    const raw = doc as Record<string, unknown>;
    const prod = (raw['product'] ?? {}) as {
      _id?: Types.ObjectId;
      name?: string;
      slug?: string;
      status?: string;
    };
    const wh = (raw['warehouse'] ?? {}) as {
      _id?: Types.ObjectId;
      name?: string;
      code?: string;
      status?: 'active' | 'inactive';
    };
    const physicalStock = Number(raw['physicalStock'] ?? 0);
    const reservedStock = Number(raw['reservedStock'] ?? 0);
    const reorderLevel = Number(raw['reorderLevel'] ?? 10);
    const availableToSell = computeAvailableToSell(physicalStock, reservedStock);

    return {
      id: this.str(raw['_id']),
      productId: prod._id ? String(prod._id) : this.str(raw['product']),
      productName: prod.name ?? 'Product',
      productSlug: prod.slug ?? '',
      productStatus: prod.status ?? 'active',
      variantSku: typeof raw['variantSku'] === 'string' ? raw['variantSku'] : null,
      sku: this.str(raw['sku']),
      warehouseId: wh._id ? String(wh._id) : this.str(raw['warehouse']),
      warehouseName: wh.name ?? 'Warehouse',
      warehouseCode: wh.code ?? '',
      warehouseStatus: wh.status ?? 'active',
      physicalStock,
      reservedStock,
      availableToSell,
      reorderLevel,
      maxStockLevel: typeof raw['maxStockLevel'] === 'number' ? raw['maxStockLevel'] : null,
      lowStockStatus: classifyHealth(availableToSell, reorderLevel),
      lastCostPrice:
        canViewCost && typeof raw['lastCostPrice'] === 'number' ? raw['lastCostPrice'] : null,
      lastReceivedAt:
        raw['lastReceivedAt'] instanceof Date ? raw['lastReceivedAt'].toISOString() : null,
      lastAdjustedAt:
        raw['lastAdjustedAt'] instanceof Date ? raw['lastAdjustedAt'].toISOString() : null,
      updatedAt:
        raw['updatedAt'] instanceof Date
          ? raw['updatedAt'].toISOString()
          : new Date().toISOString(),
    };
  }

  private mapMovementDto(doc: unknown, canViewCost: boolean): InventoryMovementDto {
    const raw = doc as Record<string, unknown>;
    const prod = (raw['product'] ?? {}) as { _id?: Types.ObjectId; name?: string };
    const wh = raw['warehouse'] as { _id?: Types.ObjectId; name?: string; code?: string } | null;
    const actor = raw['createdBy'] as { fullName?: string; email?: string } | null;
    const warehouseIdStr = this.str(raw['warehouse']);
    const orderIdStr = this.str(raw['order']);

    return {
      id: this.str(raw['_id']),
      productId: prod._id ? String(prod._id) : this.str(raw['product']),
      productName: prod.name ?? 'Product',
      variantId: typeof raw['variantId'] === 'string' ? raw['variantId'] : null,
      sku: this.str(raw['sku']),
      warehouseId: wh && wh._id ? String(wh._id) : warehouseIdStr || null,
      warehouseName: wh?.name ?? null,
      warehouseCode: wh?.code ?? null,
      orderId: orderIdStr || null,
      orderNumber: typeof raw['orderNumber'] === 'string' ? raw['orderNumber'] : null,
      movementType: raw['movementType'] as InventoryMovementType,
      quantityDelta: Number(raw['quantityDelta'] ?? 0),
      previousStock: Number(raw['previousStock'] ?? 0),
      newStock: Number(raw['newStock'] ?? 0),
      reason: this.str(raw['reason']),
      referenceType: (raw['referenceType'] as InventoryMovementDto['referenceType']) ?? 'order',
      referenceId: typeof raw['referenceId'] === 'string' ? raw['referenceId'] : null,
      supplierReference: this.str(raw['supplierReference']),
      purchaseReference: this.str(raw['purchaseReference']),
      unitCost: canViewCost && typeof raw['unitCost'] === 'number' ? raw['unitCost'] : null,
      createdByName: actor?.fullName ?? actor?.email ?? null,
      createdAt:
        raw['createdAt'] instanceof Date
          ? raw['createdAt'].toISOString()
          : new Date().toISOString(),
    };
  }
}

export const adminInventoryService = new AdminInventoryService();
