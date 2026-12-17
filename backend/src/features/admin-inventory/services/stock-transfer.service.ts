import crypto from 'node:crypto';
import type { Request } from 'express';
import mongoose, { type ClientSession, type Types } from 'mongoose';
import type { AuthorizedSubject } from '../../../authorization/types/authorization.types';
import { recordSecurityAuditEvent } from '../../../authorization/utils/authorization.utils';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import { assertValidObjectId } from '../../../utils/object-id.util';
import { InventoryMovementModel } from '../../orders/models/inventory-movement.model';
import { executeWithOptionalTransaction } from '../../orders/utils/transaction.util';
import { InventoryItemModel } from '../models/inventory-item.model';
import {
  StockTransferModel,
  type IStockTransferDocument,
  type StockTransferStatus,
} from '../models/stock-transfer.model';
import { WarehouseModel } from '../models/warehouse.model';
import type { StockTransferCreateInput, StockTransferDto } from '../types/admin-inventory.types';
import { inventorySyncService } from './inventory-sync.service';

function generateTransferNumber(): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randomPart = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `TRF-${datePart}-${randomPart}`;
}

export class StockTransferService {
  public async listTransfers(query: {
    readonly status: 'all' | StockTransferStatus;
    readonly warehouseId: string;
    readonly page: number;
    readonly limit: number;
  }): Promise<{
    readonly transfers: readonly StockTransferDto[];
    readonly pagination: {
      readonly page: number;
      readonly limit: number;
      readonly totalItems: number;
      readonly totalPages: number;
    };
  }> {
    const filter: Record<string, unknown> = {};
    if (query.status !== 'all') {
      filter['status'] = query.status;
    }
    if (query.warehouseId) {
      const whId = new mongoose.Types.ObjectId(query.warehouseId);
      filter['$or'] = [{ sourceWarehouse: whId }, { destinationWarehouse: whId }];
    }

    const skip = (query.page - 1) * query.limit;
    const [docs, totalItems] = await Promise.all([
      StockTransferModel.find(filter)
        .populate('sourceWarehouse', 'name code')
        .populate('destinationWarehouse', 'name code')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(query.limit)
        .lean(),
      StockTransferModel.countDocuments(filter).exec(),
    ]);

    return {
      transfers: docs.map((d) => this.mapDto(d)),
      pagination: {
        page: query.page,
        limit: query.limit,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / query.limit)),
      },
    };
  }

  public async getTransferById(rawId: string): Promise<StockTransferDto> {
    const id = assertValidObjectId(rawId, 'transferId');
    const doc = await StockTransferModel.findById(id)
      .populate('sourceWarehouse', 'name code')
      .populate('destinationWarehouse', 'name code')
      .lean();
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Stock transfer not found.');
    }
    return this.mapDto(doc);
  }

  public async createTransfer(
    input: StockTransferCreateInput,
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<StockTransferDto> {
    if (input.idempotencyKey) {
      const existing = await StockTransferModel.findOne({ idempotencyKey: input.idempotencyKey })
        .populate('sourceWarehouse', 'name code')
        .populate('destinationWarehouse', 'name code')
        .lean();
      if (existing) {
        return this.mapDto(existing);
      }
    }

    const sourceId = assertValidObjectId(input.sourceWarehouseId, 'sourceWarehouseId');
    const destId = assertValidObjectId(input.destinationWarehouseId, 'destinationWarehouseId');

    const [sourceWh, destWh] = await Promise.all([
      WarehouseModel.findById(sourceId).select('status name code').lean(),
      WarehouseModel.findById(destId).select('status name code').lean(),
    ]);

    if (!sourceWh || sourceWh.status !== 'active') {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Source warehouse must exist and be active.');
    }
    if (!destWh || destWh.status !== 'active') {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        'Destination warehouse must exist and be active.',
      );
    }

    const resolvedLines = await Promise.all(
      input.items.map(async (line) => {
        const resolved = await inventorySyncService.resolveProductSku(
          line.productId,
          line.variantSku,
        );
        return {
          product: resolved.productObjectId,
          variantSku: resolved.variantSku,
          sku: resolved.sku,
          productName: resolved.productName,
          quantity: line.quantity,
          lowStockThreshold: resolved.lowStockThreshold,
        };
      }),
    );

    const createdId = await executeWithOptionalTransaction(async (session) => {
      const now = new Date();
      const createdArr = await StockTransferModel.create(
        [
          {
            transferNumber: generateTransferNumber(),
            sourceWarehouse: sourceId,
            destinationWarehouse: destId,
            status: input.status,
            items: resolvedLines.map((l) => ({
              product: l.product,
              variantSku: l.variantSku,
              sku: l.sku,
              productName: l.productName,
              quantity: l.quantity,
            })),
            notes: input.notes,
            idempotencyKey: input.idempotencyKey,
            createdBy: new mongoose.Types.ObjectId(actor.id),
            initiatedAt: input.status === 'initiated' ? now : null,
          },
        ],
        { session: session ?? undefined },
      );
      const transfer = createdArr[0]!;

      if (input.status === 'initiated') {
        await this.reserveSourceStockForTransfer(transfer, actor.id, session);
      }

      return transfer._id;
    });

    await recordSecurityAuditEvent(req, {
      eventType: 'stock_transfer_created',
      actorUserId: actor.id,
      action: 'admin_create_stock_transfer',
      targetResource: `stock_transfer:${createdId.toString()}`,
      outcome: 'success',
      reason: `Created transfer from ${sourceWh.code} to ${destWh.code} (${input.status})`,
    });

    return this.getTransferById(createdId.toString());
  }

  public async transitionTransfer(
    rawTransferId: string,
    action: 'initiate' | 'dispatch' | 'complete' | 'cancel',
    cancellationReason: string,
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<StockTransferDto> {
    const id = assertValidObjectId(rawTransferId, 'transferId');

    await executeWithOptionalTransaction(async (session) => {
      const transfer = await StockTransferModel.findById(id).session(session).exec();
      if (!transfer) {
        throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Stock transfer not found.');
      }

      const now = new Date();
      const actorObjectId = new mongoose.Types.ObjectId(actor.id);

      if (action === 'initiate') {
        if (transfer.status !== 'draft') {
          throw new ApiError(
            HTTP_STATUS.CONFLICT,
            `Only draft transfers can be initiated (current: ${transfer.status}).`,
          );
        }
        const locked = await StockTransferModel.findOneAndUpdate(
          { _id: transfer._id, status: 'draft' },
          { $set: { status: 'initiated', initiatedAt: now } },
          { returnDocument: 'after', session: session ?? undefined },
        ).exec();
        if (!locked) {
          throw new ApiError(HTTP_STATUS.CONFLICT, 'Transfer state changed concurrently.');
        }
        await this.reserveSourceStockForTransfer(locked, actor.id, session);
        return;
      }

      if (action === 'dispatch') {
        const locked = await StockTransferModel.findOneAndUpdate(
          { _id: transfer._id, status: 'initiated' },
          { $set: { status: 'in_transit', inTransitAt: now, dispatchedBy: actorObjectId } },
          { returnDocument: 'after', session: session ?? undefined },
        ).exec();
        if (!locked) {
          throw new ApiError(
            HTTP_STATUS.CONFLICT,
            'Only initiated transfers can be marked in_transit.',
          );
        }
        return;
      }

      if (action === 'complete') {
        const locked = await StockTransferModel.findOneAndUpdate(
          { _id: transfer._id, status: { $in: ['initiated', 'in_transit'] } },
          { $set: { status: 'completed', completedAt: now, completedBy: actorObjectId } },
          { returnDocument: 'after', session: session ?? undefined },
        ).exec();
        if (!locked) {
          throw new ApiError(
            HTTP_STATUS.CONFLICT,
            'Transfer must be initiated or in_transit before completion (duplicate completion prevented).',
          );
        }

        const completedLines: Array<{
          product: Types.ObjectId;
          variantSku: string | null;
          sku: string;
          quantity: number;
        }> = [];

        try {
          for (const line of locked.items) {
            const sourceUpdated = await InventoryItemModel.findOneAndUpdate(
              {
                product: line.product,
                variantSku: line.variantSku,
                warehouse: locked.sourceWarehouse,
                physicalStock: { $gte: line.quantity },
                reservedStock: { $gte: line.quantity },
              },
              {
                $inc: {
                  physicalStock: -line.quantity,
                  reservedStock: -line.quantity,
                },
              },
              { returnDocument: 'after', session: session ?? undefined },
            ).exec();

            if (!sourceUpdated) {
              throw new ApiError(
                HTTP_STATUS.CONFLICT,
                `Source warehouse stock reservation mismatch for ${line.sku}.`,
              );
            }

            const destExisting = await InventoryItemModel.findOne({
              product: line.product,
              variantSku: line.variantSku,
              warehouse: locked.destinationWarehouse,
            })
              .session(session)
              .exec();

            let destPrevious = 0;
            let destNew = line.quantity;

            if (!destExisting) {
              await InventoryItemModel.create(
                [
                  {
                    product: line.product,
                    variantSku: line.variantSku,
                    sku: line.sku,
                    warehouse: locked.destinationWarehouse,
                    physicalStock: line.quantity,
                    reservedStock: 0,
                    reorderLevel: sourceUpdated.reorderLevel ?? 10,
                    maxStockLevel: sourceUpdated.maxStockLevel ?? null,
                    lastCostPrice: sourceUpdated.lastCostPrice ?? null,
                    lastReceivedAt: now,
                  },
                ],
                { session: session ?? undefined },
              );
            } else {
              destPrevious = destExisting.physicalStock;
              const destUpdated = await InventoryItemModel.findOneAndUpdate(
                { _id: destExisting._id },
                {
                  $inc: { physicalStock: line.quantity },
                  $set: { lastReceivedAt: now },
                },
                { returnDocument: 'after', session: session ?? undefined },
              ).exec();
              destNew = destUpdated?.physicalStock ?? destPrevious + line.quantity;
            }

            completedLines.push({
              product: line.product,
              variantSku: line.variantSku,
              sku: line.sku,
              quantity: line.quantity,
            });

            await InventoryMovementModel.insertMany(
              [
                {
                  product: line.product,
                  variantId: line.variantSku,
                  sku: line.sku,
                  warehouse: locked.sourceWarehouse,
                  order: null,
                  orderNumber: null,
                  movementType: 'stock_transferred_out',
                  quantityDelta: -line.quantity,
                  previousStock: sourceUpdated.physicalStock + line.quantity,
                  newStock: sourceUpdated.physicalStock,
                  reason: `Transfer ${locked.transferNumber} completed (outbound)`,
                  referenceType: 'transfer',
                  referenceId: locked._id.toString(),
                  idempotencyKey: `transfer-out:${locked._id.toString()}:${line.sku}`,
                  createdBy: actorObjectId,
                },
                {
                  product: line.product,
                  variantId: line.variantSku,
                  sku: line.sku,
                  warehouse: locked.destinationWarehouse,
                  order: null,
                  orderNumber: null,
                  movementType: 'stock_transferred_in',
                  quantityDelta: line.quantity,
                  previousStock: destPrevious,
                  newStock: destNew,
                  reason: `Transfer ${locked.transferNumber} completed (inbound)`,
                  referenceType: 'transfer',
                  referenceId: locked._id.toString(),
                  idempotencyKey: `transfer-in:${locked._id.toString()}:${line.sku}`,
                  createdBy: actorObjectId,
                },
              ],
              { session: session ?? undefined },
            );

            await inventorySyncService.syncProductStockFromWarehouses(
              line.product,
              line.variantSku,
              session,
            );
          }
        } catch (err) {
          if (!session && completedLines.length > 0) {
            await StockTransferModel.updateOne(
              { _id: locked._id },
              { $set: { status: 'in_transit', completedAt: null, completedBy: null } },
            )
              .exec()
              .catch(() => undefined);
          }
          throw err;
        }
        return;
      }

      if (action === 'cancel') {
        const previous = await StockTransferModel.findOneAndUpdate(
          { _id: transfer._id, status: { $in: ['draft', 'initiated', 'in_transit'] } },
          {
            $set: {
              status: 'cancelled',
              cancelledAt: now,
              cancelledBy: actorObjectId,
              cancellationReason: cancellationReason.trim() || 'Transfer cancelled by admin',
            },
          },
          { returnDocument: 'before', session: session ?? undefined },
        ).exec();

        if (!previous) {
          throw new ApiError(
            HTTP_STATUS.CONFLICT,
            'Completed or already cancelled transfers cannot be cancelled.',
          );
        }

        if (previous.status === 'initiated' || previous.status === 'in_transit') {
          for (const line of previous.items) {
            const released = await InventoryItemModel.findOneAndUpdate(
              {
                product: line.product,
                variantSku: line.variantSku,
                warehouse: previous.sourceWarehouse,
                reservedStock: { $gte: line.quantity },
              },
              { $inc: { reservedStock: -line.quantity } },
              { returnDocument: 'after', session: session ?? undefined },
            ).exec();

            if (released) {
              await InventoryMovementModel.create(
                [
                  {
                    product: line.product,
                    variantId: line.variantSku,
                    sku: line.sku,
                    warehouse: previous.sourceWarehouse,
                    order: null,
                    orderNumber: null,
                    movementType: 'stock_released',
                    quantityDelta: 0,
                    previousStock: released.physicalStock,
                    newStock: released.physicalStock,
                    reason: `Transfer ${previous.transferNumber} cancelled — reservation released (+${line.quantity} available)`,
                    referenceType: 'transfer',
                    referenceId: previous._id.toString(),
                    idempotencyKey: `transfer-release:${previous._id.toString()}:${line.sku}`,
                    createdBy: actorObjectId,
                  },
                ],
                { session: session ?? undefined },
              );
              await inventorySyncService.syncProductStockFromWarehouses(
                line.product,
                line.variantSku,
                session,
              );
            }
          }
        }
      }
    });

    const eventType =
      action === 'complete'
        ? 'stock_transfer_completed'
        : action === 'cancel'
          ? 'stock_transfer_cancelled'
          : 'stock_transfer_updated';

    await recordSecurityAuditEvent(req, {
      eventType,
      actorUserId: actor.id,
      action: `admin_transfer_${action}`,
      targetResource: `stock_transfer:${id.toString()}`,
      outcome: 'success',
      reason: `Executed transfer action "${action}"`,
    });

    return this.getTransferById(id.toString());
  }

  private async reserveSourceStockForTransfer(
    transfer: IStockTransferDocument,
    actorId: string,
    session: ClientSession | null,
  ): Promise<void> {
    const reserved: Array<{
      product: Types.ObjectId;
      variantSku: string | null;
      quantity: number;
    }> = [];

    try {
      for (const line of transfer.items) {
        const updated = await InventoryItemModel.findOneAndUpdate(
          {
            product: line.product,
            variantSku: line.variantSku,
            warehouse: transfer.sourceWarehouse,
            $expr: {
              $gte: [{ $subtract: ['$physicalStock', '$reservedStock'] }, line.quantity],
            },
          },
          { $inc: { reservedStock: line.quantity } },
          { returnDocument: 'after', session: session ?? undefined },
        ).exec();

        if (!updated) {
          throw new ApiError(
            HTTP_STATUS.CONFLICT,
            `Insufficient available stock in source warehouse for SKU "${line.sku}".`,
            [{ field: 'items', message: 'INSUFFICIENT_SOURCE_WAREHOUSE_STOCK' }],
          );
        }

        reserved.push({
          product: line.product,
          variantSku: line.variantSku,
          quantity: line.quantity,
        });

        await InventoryMovementModel.create(
          [
            {
              product: line.product,
              variantId: line.variantSku,
              sku: line.sku,
              warehouse: transfer.sourceWarehouse,
              order: null,
              orderNumber: null,
              movementType: 'stock_reserved',
              quantityDelta: 0,
              previousStock: updated.physicalStock,
              newStock: updated.physicalStock,
              reason: `Reserved ${line.quantity} unit(s) for transfer ${transfer.transferNumber}`,
              referenceType: 'transfer',
              referenceId: transfer._id.toString(),
              idempotencyKey: `transfer-reserve:${transfer._id.toString()}:${line.sku}`,
              createdBy: new mongoose.Types.ObjectId(actorId),
            },
          ],
          { session: session ?? undefined },
        );

        await inventorySyncService.syncProductStockFromWarehouses(
          line.product,
          line.variantSku,
          session,
        );
      }
    } catch (err) {
      if (!session && reserved.length > 0) {
        for (const r of reserved) {
          await InventoryItemModel.updateOne(
            {
              product: r.product,
              variantSku: r.variantSku,
              warehouse: transfer.sourceWarehouse,
            },
            { $inc: { reservedStock: -r.quantity } },
          )
            .exec()
            .catch(() => undefined);
          await inventorySyncService
            .syncProductStockFromWarehouses(r.product, r.variantSku, null)
            .catch(() => undefined);
        }
      }
      throw err;
    }
  }

  private str(value: unknown): string {
    if (typeof value === 'string') {
      return value;
    }
    if (value instanceof mongoose.Types.ObjectId) {
      return value.toString();
    }
    return '';
  }

  private mapDto(doc: unknown): StockTransferDto {
    const raw = doc as Record<string, unknown>;
    const src = (raw['sourceWarehouse'] ?? {}) as {
      _id?: Types.ObjectId;
      name?: string;
      code?: string;
    };
    const dst = (raw['destinationWarehouse'] ?? {}) as {
      _id?: Types.ObjectId;
      name?: string;
      code?: string;
    };
    const items = ((raw['items'] as Array<Record<string, unknown>>) ?? []).map((i) => ({
      productId: this.str(i['product']),
      variantSku: typeof i['variantSku'] === 'string' ? i['variantSku'] : null,
      sku: this.str(i['sku']),
      productName: this.str(i['productName']),
      quantity: Number(i['quantity'] ?? 0),
    }));

    return {
      id: this.str(raw['_id']),
      transferNumber: this.str(raw['transferNumber']),
      sourceWarehouseId: src._id ? String(src._id) : this.str(raw['sourceWarehouse']),
      sourceWarehouseName: src.name ?? '',
      sourceWarehouseCode: src.code ?? '',
      destinationWarehouseId: dst._id ? String(dst._id) : this.str(raw['destinationWarehouse']),
      destinationWarehouseName: dst.name ?? '',
      destinationWarehouseCode: dst.code ?? '',
      status: raw['status'] as StockTransferStatus,
      items,
      totalQuantity: items.reduce((s, i) => s + i.quantity, 0),
      notes: this.str(raw['notes']),
      cancellationReason: this.str(raw['cancellationReason']),
      initiatedAt: raw['initiatedAt'] instanceof Date ? raw['initiatedAt'].toISOString() : null,
      inTransitAt: raw['inTransitAt'] instanceof Date ? raw['inTransitAt'].toISOString() : null,
      completedAt: raw['completedAt'] instanceof Date ? raw['completedAt'].toISOString() : null,
      cancelledAt: raw['cancelledAt'] instanceof Date ? raw['cancelledAt'].toISOString() : null,
      createdAt:
        raw['createdAt'] instanceof Date
          ? raw['createdAt'].toISOString()
          : new Date().toISOString(),
      updatedAt:
        raw['updatedAt'] instanceof Date
          ? raw['updatedAt'].toISOString()
          : new Date().toISOString(),
    };
  }
}

export const stockTransferService = new StockTransferService();
