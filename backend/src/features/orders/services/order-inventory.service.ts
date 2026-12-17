import mongoose, { type ClientSession } from 'mongoose';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { envConfig } from '../../../config/env.config';
import { ProductModel } from '../../../modules/products/models/product.model';
import { ApiError } from '../../../utils/api-error.util';
import { inventorySyncService } from '../../admin-inventory/services/inventory-sync.service';
import { notificationDispatcherService } from '../../notifications/services/notification-dispatcher.service';
import {
  InventoryMovementModel,
  type InventoryMovementType,
} from '../models/inventory-movement.model';

export interface InventoryItemRequest {
  readonly productId: string;
  readonly productName: string;
  readonly variantId: string | null;
  readonly sku: string;
  readonly quantity: number;
}

export interface AppliedInventoryDeduction {
  readonly productId: string;
  readonly variantId: string | null;
  readonly sku: string;
  readonly warehouseId?: string | null;
  readonly quantity: number;
  readonly previousStock: number;
  readonly newStock: number;
}

export class OrderInventoryService {
  /**
   * Atomically verifies and deducts stock for all order items using conditional MongoDB
   * `$gte` filters so simultaneous checkouts can never oversell. If any later item fails
   * due to insufficient stock, all prior deductions are rolled back cleanly before throwing.
   */
  public async deductStockForOrder(
    items: readonly InventoryItemRequest[],
    session: ClientSession | null = null,
  ): Promise<readonly AppliedInventoryDeduction[]> {
    const applied: AppliedInventoryDeduction[] = [];

    try {
      for (const item of items) {
        const warehouseAllocations = await inventorySyncService.tryAllocateAndDeductWarehouseStock(
          item,
          session,
        );
        if (warehouseAllocations !== null) {
          applied.push(...warehouseAllocations);
          continue;
        }

        if (item.variantId) {
          const normalizedVariantSku = item.variantId.trim().toUpperCase();
          const updated = await ProductModel.findOneAndUpdate(
            {
              _id: new mongoose.Types.ObjectId(item.productId),
              publicationStatus: 'published',
              status: { $nin: ['draft', 'archived', 'out_of_stock'] },
              availability: { $ne: 'out_of_stock' },
              variants: {
                $elemMatch: {
                  variantSku: normalizedVariantSku,
                  isActive: true,
                  stockQuantity: { $gte: item.quantity },
                },
              },
            },
            {
              $inc: {
                'variants.$.stockQuantity': -item.quantity,
                stockCount: -item.quantity,
              },
            },
            {
              returnDocument: 'after',
              session: session ?? undefined,
            },
          ).exec();

          if (!updated) {
            throw new ApiError(
              HTTP_STATUS.CONFLICT,
              `Insufficient stock available for "${item.productName}" (variant ${normalizedVariantSku}). Your order was not confirmed.`,
              [{ field: 'inventory', message: 'INSUFFICIENT_VARIANT_STOCK' }],
            );
          }

          const matchedVariant = updated.variants.find(
            (v) => v.variantSku.trim().toUpperCase() === normalizedVariantSku,
          );
          const newStock = matchedVariant
            ? matchedVariant.stockQuantity
            : Math.max(0, updated.stockCount);
          const previousStock = newStock + item.quantity;

          if (updated.stockCount <= 0) {
            await ProductModel.updateOne(
              { _id: updated._id, stockCount: { $lte: 0 } },
              { $set: { stockCount: 0, availability: 'out_of_stock' } },
              { session: session ?? undefined },
            ).exec();
          }

          applied.push({
            productId: item.productId,
            variantId: normalizedVariantSku,
            sku: item.sku,
            quantity: item.quantity,
            previousStock,
            newStock,
          });
        } else {
          const updated = await ProductModel.findOneAndUpdate(
            {
              _id: new mongoose.Types.ObjectId(item.productId),
              publicationStatus: 'published',
              status: { $nin: ['draft', 'archived', 'out_of_stock'] },
              availability: { $ne: 'out_of_stock' },
              stockCount: { $gte: item.quantity },
            },
            {
              $inc: { stockCount: -item.quantity },
            },
            {
              returnDocument: 'after',
              session: session ?? undefined,
            },
          ).exec();

          if (!updated) {
            throw new ApiError(
              HTTP_STATUS.CONFLICT,
              `Insufficient stock available for "${item.productName}". Your order was not confirmed.`,
              [{ field: 'inventory', message: 'INSUFFICIENT_PRODUCT_STOCK' }],
            );
          }

          const newStock = Math.max(0, updated.stockCount);
          const previousStock = newStock + item.quantity;

          if (updated.stockCount <= 0) {
            await ProductModel.updateOne(
              { _id: updated._id, stockCount: { $lte: 0 } },
              { $set: { stockCount: 0, availability: 'out_of_stock' } },
              { session: session ?? undefined },
            ).exec();
          }

          applied.push({
            productId: item.productId,
            variantId: null,
            sku: item.sku,
            quantity: item.quantity,
            previousStock,
            newStock,
          });
        }
      }

      for (const entry of applied) {
        if (entry.newStock <= envConfig.analyticsLowStockThreshold) {
          const itemName =
            items.find((i) => i.sku === entry.sku || i.productId === entry.productId)
              ?.productName || entry.sku;
          void notificationDispatcherService.publishAdminAlertSafely({
            eventKey: 'inventory.low_stock',
            requiredPermission: 'inventory:read',
            aggregateType: 'product',
            aggregateId: entry.productId,
            idempotencyKey: `inventory.low_stock:${entry.productId}:${entry.variantId ?? 'base'}:${entry.newStock}`,
            vars: {
              productName: itemName,
              sku: entry.sku,
              availableStock: entry.newStock,
              reorderLevel: envConfig.analyticsLowStockThreshold,
            },
            actionUrl: '/admin/inventory',
          });
        }
      }

      return applied;
    } catch (error) {
      // Compensating rollback ensures partial deductions are never leaked even without replica-set transactions
      if (applied.length > 0 && !session) {
        await this.restoreDeductions(applied, null).catch(() => undefined);
      }
      throw error;
    }
  }

  public async restoreDeductions(
    items: ReadonlyArray<{
      readonly productId: string;
      readonly variantId: string | null;
      readonly sku: string;
      readonly warehouseId?: string | null;
      readonly quantity: number;
    }>,
    session: ClientSession | null = null,
    options?: { readonly orderId?: string | null },
  ): Promise<
    ReadonlyArray<{
      readonly productId: string;
      readonly variantId: string | null;
      readonly sku: string;
      readonly warehouseId?: string | null;
      readonly movementType: InventoryMovementType;
      readonly quantityDelta: number;
      readonly previousStock: number;
      readonly newStock: number;
    }>
  > {
    const movements: Array<{
      readonly productId: string;
      readonly variantId: string | null;
      readonly sku: string;
      readonly warehouseId?: string | null;
      readonly movementType: InventoryMovementType;
      readonly quantityDelta: number;
      readonly previousStock: number;
      readonly newStock: number;
    }> = [];

    if (options?.orderId) {
      const orderObjectId = new mongoose.Types.ObjectId(options.orderId);
      const alreadyRestored = await InventoryMovementModel.exists({
        order: orderObjectId,
        movementType: 'cancellation_restoration',
      })
        .session(session)
        .exec();
      if (alreadyRestored) {
        return [];
      }

      const warehouseDeductions = await InventoryMovementModel.find({
        order: orderObjectId,
        movementType: 'order_deduction',
        warehouse: { $ne: null },
      })
        .session(session)
        .lean();

      if (warehouseDeductions.length > 0) {
        const restoredWh = await inventorySyncService.restoreWarehouseStock(
          warehouseDeductions.map((d) => ({
            productId: String(d.product),
            variantId: d.variantId,
            sku: d.sku,
            warehouseId: d.warehouse ? String(d.warehouse) : null,
            quantity: Math.abs(d.quantityDelta),
          })),
          options.orderId,
          session,
        );
        movements.push(...restoredWh);
        if (restoredWh.length === warehouseDeductions.length) {
          return movements;
        }
      }
    }

    for (const item of items) {
      if (item.warehouseId) {
        const restoredSingle = await inventorySyncService.restoreWarehouseStock(
          [
            {
              productId: item.productId,
              variantId: item.variantId,
              sku: item.sku,
              warehouseId: item.warehouseId,
              quantity: item.quantity,
            },
          ],
          options?.orderId ?? null,
          session,
        );
        movements.push(...restoredSingle);
        continue;
      }

      if (item.variantId) {
        const normalizedVariantSku = item.variantId.trim().toUpperCase();
        const updated = await ProductModel.findOneAndUpdate(
          {
            _id: new mongoose.Types.ObjectId(item.productId),
            'variants.variantSku': normalizedVariantSku,
          },
          {
            $inc: {
              'variants.$.stockQuantity': item.quantity,
              stockCount: item.quantity,
            },
          },
          {
            returnDocument: 'after',
            session: session ?? undefined,
          },
        ).exec();

        if (updated) {
          if (updated.availability === 'out_of_stock' && updated.stockCount > 0) {
            await ProductModel.updateOne(
              { _id: updated._id, availability: 'out_of_stock' },
              { $set: { availability: 'in_stock' } },
              { session: session ?? undefined },
            ).exec();
          }

          const matched = updated.variants.find(
            (v) => v.variantSku.trim().toUpperCase() === normalizedVariantSku,
          );
          const newStock = matched ? matched.stockQuantity : updated.stockCount;
          movements.push({
            productId: item.productId,
            variantId: normalizedVariantSku,
            sku: item.sku,
            movementType: 'cancellation_restoration',
            quantityDelta: item.quantity,
            previousStock: Math.max(0, newStock - item.quantity),
            newStock,
          });
        }
      } else {
        const updated = await ProductModel.findOneAndUpdate(
          { _id: new mongoose.Types.ObjectId(item.productId) },
          {
            $inc: { stockCount: item.quantity },
          },
          {
            returnDocument: 'after',
            session: session ?? undefined,
          },
        ).exec();

        if (updated) {
          if (updated.availability === 'out_of_stock' && updated.stockCount > 0) {
            await ProductModel.updateOne(
              { _id: updated._id, availability: 'out_of_stock' },
              { $set: { availability: 'in_stock' } },
              { session: session ?? undefined },
            ).exec();
          }

          movements.push({
            productId: item.productId,
            variantId: null,
            sku: item.sku,
            movementType: 'cancellation_restoration',
            quantityDelta: item.quantity,
            previousStock: Math.max(0, updated.stockCount - item.quantity),
            newStock: updated.stockCount,
          });
        }
      }
    }

    return movements;
  }

  /**
   * Idempotently restores sellable stock from approved partial order cancellations
   * using per-(cancellationRequest, sku, warehouse) idempotency keys so stock can never be double-added.
   */
  public async restorePartialCancellationStock(
    input: {
      readonly orderId: string;
      readonly orderNumber: string;
      readonly cancellationRequestId: string;
      readonly actorId: string | null;
      readonly items: ReadonlyArray<{
        readonly productId: string;
        readonly variantId: string | null;
        readonly sku: string;
        readonly quantity: number;
      }>;
    },
    session: ClientSession | null = null,
  ): Promise<
    ReadonlyArray<{ readonly movementId: string; readonly sku: string; readonly quantity: number }>
  > {
    const orderObjId = new mongoose.Types.ObjectId(input.orderId);
    const createdMovements: Array<{ movementId: string; sku: string; quantity: number }> = [];

    const existingOrderRestored = await InventoryMovementModel.exists({
      order: orderObjId,
      movementType: 'cancellation_restoration',
      referenceType: 'order',
      referenceId: null,
    })
      .session(session)
      .exec();
    if (existingOrderRestored) {
      return [];
    }

    const deductions = await InventoryMovementModel.find({
      order: orderObjId,
      movementType: 'order_deduction',
    })
      .session(session)
      .lean();

    for (const item of input.items) {
      if (item.quantity <= 0) {
        continue;
      }
      const matchedWh = deductions.find(
        (d) => d.warehouse && d.sku.toUpperCase() === item.sku.trim().toUpperCase(),
      );
      const warehouseId = matchedWh?.warehouse ? matchedWh.warehouse.toString() : null;
      const idempotencyKey = `partial-cancel-restore:${input.cancellationRequestId}:${item.sku.toUpperCase()}:${warehouseId ?? 'direct'}`;

      const alreadyRecorded = await InventoryMovementModel.exists({ idempotencyKey })
        .session(session)
        .exec();
      if (alreadyRecorded) {
        continue;
      }

      const restored = await this.restoreSingleSkuQuantity(
        {
          productId: item.productId,
          variantId: item.variantId,
          sku: item.sku,
          warehouseId,
          quantity: item.quantity,
        },
        session,
      );

      if (restored) {
        const doc = await InventoryMovementModel.create(
          [
            {
              product: new mongoose.Types.ObjectId(item.productId),
              variantId: item.variantId ? item.variantId.trim().toUpperCase() : null,
              sku: item.sku.trim().toUpperCase(),
              warehouse: warehouseId ? new mongoose.Types.ObjectId(warehouseId) : null,
              order: orderObjId,
              orderNumber: input.orderNumber,
              movementType: 'cancellation_restoration',
              quantityDelta: item.quantity,
              previousStock: restored.previousStock,
              newStock: restored.newStock,
              reason: `Partial cancellation ${input.cancellationRequestId} approved for order ${input.orderNumber}`,
              referenceType: 'order',
              referenceId: input.cancellationRequestId,
              idempotencyKey,
              createdBy: input.actorId ? new mongoose.Types.ObjectId(input.actorId) : null,
            },
          ],
          { session: session ?? undefined },
        );
        if (doc[0]) {
          createdMovements.push({
            movementId: doc[0]._id.toString(),
            sku: item.sku,
            quantity: item.quantity,
          });
        }
      }
    }

    return createdMovements;
  }

  /**
   * Idempotently restocks return-inspected units when inspection verifies restockable condition,
   * and logs zero-delta `stock_damaged` audit movements for unsellable units without inflating stock.
   */
  public async restoreReturnStock(
    input: {
      readonly orderId: string;
      readonly orderNumber: string;
      readonly returnRequestId: string;
      readonly actorId: string | null;
      readonly items: ReadonlyArray<{
        readonly productId: string;
        readonly variantId: string | null;
        readonly sku: string;
        readonly quantityReceived: number;
        readonly restockQuantity: number;
        readonly restockable: boolean;
        readonly condition: string;
      }>;
    },
    session: ClientSession | null = null,
  ): Promise<ReadonlyArray<{ readonly movementId: string; readonly restocked: boolean }>> {
    const orderObjId = new mongoose.Types.ObjectId(input.orderId);
    const recorded: Array<{ movementId: string; restocked: boolean }> = [];

    const deductions = await InventoryMovementModel.find({
      order: orderObjId,
      movementType: 'order_deduction',
    })
      .session(session)
      .lean();

    for (const item of input.items) {
      if (item.quantityReceived <= 0) {
        continue;
      }
      const matchedWh = deductions.find(
        (d) => d.warehouse && d.sku.toUpperCase() === item.sku.trim().toUpperCase(),
      );
      const warehouseId = matchedWh?.warehouse ? matchedWh.warehouse.toString() : null;

      if (item.restockable && item.restockQuantity > 0) {
        const idempotencyKey = `return-restock:${input.returnRequestId}:${item.sku.toUpperCase()}:${warehouseId ?? 'direct'}`;
        const exists = await InventoryMovementModel.exists({ idempotencyKey })
          .session(session)
          .exec();
        if (!exists) {
          const restored = await this.restoreSingleSkuQuantity(
            {
              productId: item.productId,
              variantId: item.variantId,
              sku: item.sku,
              warehouseId,
              quantity: item.restockQuantity,
            },
            session,
          );
          if (restored) {
            const doc = await InventoryMovementModel.create(
              [
                {
                  product: new mongoose.Types.ObjectId(item.productId),
                  variantId: item.variantId ? item.variantId.trim().toUpperCase() : null,
                  sku: item.sku.trim().toUpperCase(),
                  warehouse: warehouseId ? new mongoose.Types.ObjectId(warehouseId) : null,
                  order: orderObjId,
                  orderNumber: input.orderNumber,
                  movementType: 'stock_returned',
                  quantityDelta: item.restockQuantity,
                  previousStock: restored.previousStock,
                  newStock: restored.newStock,
                  reason: `Return ${input.returnRequestId} passed inspection (${item.condition})`,
                  referenceType: 'return',
                  referenceId: input.returnRequestId,
                  idempotencyKey,
                  createdBy: input.actorId ? new mongoose.Types.ObjectId(input.actorId) : null,
                },
              ],
              { session: session ?? undefined },
            );
            if (doc[0]) {
              recorded.push({ movementId: doc[0]._id.toString(), restocked: true });
            }
          }
        }
      }

      const unsellableQty = item.quantityReceived - (item.restockable ? item.restockQuantity : 0);
      if (unsellableQty > 0) {
        const dmgKey = `return-damaged:${input.returnRequestId}:${item.sku.toUpperCase()}`;
        const dmgExists = await InventoryMovementModel.exists({ idempotencyKey: dmgKey })
          .session(session)
          .exec();
        if (!dmgExists) {
          const productDoc = await ProductModel.findById(item.productId)
            .session(session)
            .select('stockCount')
            .lean();
          const currentStock = productDoc?.stockCount ?? 0;
          const doc = await InventoryMovementModel.create(
            [
              {
                product: new mongoose.Types.ObjectId(item.productId),
                variantId: item.variantId ? item.variantId.trim().toUpperCase() : null,
                sku: item.sku.trim().toUpperCase(),
                warehouse: warehouseId ? new mongoose.Types.ObjectId(warehouseId) : null,
                order: orderObjId,
                orderNumber: input.orderNumber,
                movementType: 'stock_damaged',
                quantityDelta: 0,
                previousStock: currentStock,
                newStock: currentStock,
                reason: `Return ${input.returnRequestId}: ${unsellableQty} unit(s) non-restockable (${item.condition})`,
                referenceType: 'return',
                referenceId: input.returnRequestId,
                idempotencyKey: dmgKey,
                createdBy: input.actorId ? new mongoose.Types.ObjectId(input.actorId) : null,
              },
            ],
            { session: session ?? undefined },
          );
          if (doc[0]) {
            recorded.push({ movementId: doc[0]._id.toString(), restocked: false });
          }
        }
      }
    }

    return recorded;
  }

  private async restoreSingleSkuQuantity(
    item: {
      readonly productId: string;
      readonly variantId: string | null;
      readonly sku: string;
      readonly warehouseId: string | null;
      readonly quantity: number;
    },
    session: ClientSession | null = null,
  ): Promise<{ readonly previousStock: number; readonly newStock: number } | null> {
    if (item.warehouseId) {
      const productObjectId = new mongoose.Types.ObjectId(item.productId);
      const warehouseObjectId = new mongoose.Types.ObjectId(item.warehouseId);
      const normalizedVariantSku = item.variantId ? item.variantId.trim().toUpperCase() : null;
      const { InventoryItemModel } =
        await import('../../admin-inventory/models/inventory-item.model');
      const updatedWh = await InventoryItemModel.findOneAndUpdate(
        {
          product: productObjectId,
          variantSku: normalizedVariantSku,
          warehouse: warehouseObjectId,
        },
        { $inc: { physicalStock: item.quantity } },
        { returnDocument: 'after', session: session ?? undefined },
      ).exec();
      if (updatedWh) {
        await inventorySyncService.syncProductStockFromWarehouses(
          productObjectId,
          normalizedVariantSku,
          session,
        );
        return {
          previousStock: Math.max(0, updatedWh.physicalStock - item.quantity),
          newStock: updatedWh.physicalStock,
        };
      }
    }

    if (item.variantId) {
      const normalizedVariantSku = item.variantId.trim().toUpperCase();
      const updated = await ProductModel.findOneAndUpdate(
        {
          _id: new mongoose.Types.ObjectId(item.productId),
          'variants.variantSku': normalizedVariantSku,
        },
        {
          $inc: {
            'variants.$.stockQuantity': item.quantity,
            stockCount: item.quantity,
          },
        },
        { returnDocument: 'after', session: session ?? undefined },
      ).exec();
      if (!updated) {
        return null;
      }
      if (updated.availability === 'out_of_stock' && updated.stockCount > 0) {
        await ProductModel.updateOne(
          { _id: updated._id, availability: 'out_of_stock' },
          { $set: { availability: 'in_stock' } },
          { session: session ?? undefined },
        ).exec();
      }
      const matched = updated.variants.find(
        (v) => v.variantSku.trim().toUpperCase() === normalizedVariantSku,
      );
      const newStock = matched ? matched.stockQuantity : updated.stockCount;
      return { previousStock: Math.max(0, newStock - item.quantity), newStock };
    }

    const updated = await ProductModel.findOneAndUpdate(
      { _id: new mongoose.Types.ObjectId(item.productId) },
      { $inc: { stockCount: item.quantity } },
      { returnDocument: 'after', session: session ?? undefined },
    ).exec();
    if (!updated) {
      return null;
    }
    if (updated.availability === 'out_of_stock' && updated.stockCount > 0) {
      await ProductModel.updateOne(
        { _id: updated._id, availability: 'out_of_stock' },
        { $set: { availability: 'in_stock' } },
        { session: session ?? undefined },
      ).exec();
    }
    return {
      previousStock: Math.max(0, updated.stockCount - item.quantity),
      newStock: updated.stockCount,
    };
  }
}

export const orderInventoryService = new OrderInventoryService();
