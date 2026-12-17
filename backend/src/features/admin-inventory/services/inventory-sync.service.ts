import mongoose, { type ClientSession, type Types } from 'mongoose';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ProductModel } from '../../../modules/products/models/product.model';
import { ApiError } from '../../../utils/api-error.util';
import { assertValidObjectId } from '../../../utils/object-id.util';
import { analyticsCache } from '../../admin-analytics/utils/analytics-cache.util';
import { publicCatalogCache } from '../../seo/services/public-catalog-cache.service';
import {
  InventoryMovementModel,
  type InventoryMovementType,
} from '../../orders/models/inventory-movement.model';
import { computeAvailableToSell, InventoryItemModel } from '../models/inventory-item.model';
import { WarehouseModel } from '../models/warehouse.model';

export interface ResolvedProductSku {
  readonly productObjectId: Types.ObjectId;
  readonly productId: string;
  readonly productName: string;
  readonly sku: string;
  readonly variantSku: string | null;
  readonly lowStockThreshold: number;
  readonly currentCostPrice: number | null;
}

export interface WarehouseStockAllocation {
  readonly productId: string;
  readonly variantId: string | null;
  readonly sku: string;
  readonly warehouseId: string | null;
  readonly quantity: number;
  readonly previousStock: number;
  readonly newStock: number;
}

export class InventorySyncService {
  public async resolveProductSku(
    rawProductId: string,
    rawVariantSku: string | null,
    session: ClientSession | null = null,
  ): Promise<ResolvedProductSku> {
    const productObjectId = assertValidObjectId(rawProductId, 'productId');
    const product = await ProductModel.findById(productObjectId)
      .session(session)
      .select('name sku variants lowStockThreshold pricing')
      .lean();

    if (!product) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Product not found.');
    }

    const normalizedVariantSku = rawVariantSku ? rawVariantSku.trim().toUpperCase() : null;
    if (normalizedVariantSku) {
      const matched = (product.variants ?? []).find(
        (v) => v.variantSku.trim().toUpperCase() === normalizedVariantSku,
      );
      if (!matched) {
        throw new ApiError(
          HTTP_STATUS.BAD_REQUEST,
          `Variant SKU "${normalizedVariantSku}" does not belong to "${product.name}".`,
        );
      }
      return {
        productObjectId,
        productId: String(product._id),
        productName: product.name,
        sku: matched.variantSku.trim().toUpperCase(),
        variantSku: matched.variantSku.trim().toUpperCase(),
        lowStockThreshold: product.lowStockThreshold ?? 10,
        currentCostPrice: product.pricing?.costPrice ?? null,
      };
    }

    return {
      productObjectId,
      productId: String(product._id),
      productName: product.name,
      sku: product.sku.trim().toUpperCase(),
      variantSku: null,
      lowStockThreshold: product.lowStockThreshold ?? 10,
      currentCostPrice: product.pricing?.costPrice ?? null,
    };
  }

  /**
   * Authoritatively reconciles Product.stockCount / Product.variants[].stockQuantity and
   * Product.availability from active warehouses' InventoryItem balances.
   */
  public async syncProductStockFromWarehouses(
    rawProductId: string | Types.ObjectId,
    variantSku: string | null,
    session: ClientSession | null = null,
  ): Promise<number> {
    const productObjectId =
      typeof rawProductId === 'string' ? new mongoose.Types.ObjectId(rawProductId) : rawProductId;

    const normalizedVariantSku = variantSku ? variantSku.trim().toUpperCase() : null;

    const activeWarehouses = await WarehouseModel.find({ status: 'active' })
      .session(session)
      .select('_id')
      .lean();
    const activeWarehouseIds = activeWarehouses.map((w) => w._id);

    const hasAnyWarehouseItem = await InventoryItemModel.exists({
      product: productObjectId,
      variantSku: normalizedVariantSku,
    }).session(session);

    if (!hasAnyWarehouseItem) {
      const productDoc = await ProductModel.findById(productObjectId)
        .session(session)
        .select('stockCount variants')
        .lean();
      if (!productDoc) {
        return 0;
      }
      if (normalizedVariantSku) {
        const matched = (productDoc.variants ?? []).find(
          (v) => v.variantSku.trim().toUpperCase() === normalizedVariantSku,
        );
        return matched?.stockQuantity ?? 0;
      }
      return productDoc.stockCount ?? 0;
    }

    const items =
      activeWarehouseIds.length > 0
        ? await InventoryItemModel.find({
            product: productObjectId,
            variantSku: normalizedVariantSku,
            warehouse: { $in: activeWarehouseIds },
          })
            .session(session)
            .lean()
        : [];

    const totalAvailableForSku = items.reduce(
      (sum, row) => sum + computeAvailableToSell(row.physicalStock, row.reservedStock),
      0,
    );

    const product = await ProductModel.findById(productObjectId).session(session).exec();
    if (!product) {
      return totalAvailableForSku;
    }

    const threshold = Math.max(0, product.lowStockThreshold ?? 10);

    if (normalizedVariantSku) {
      product.variants = product.variants.map((variant) =>
        variant.variantSku.trim().toUpperCase() === normalizedVariantSku
          ? { ...variant, stockQuantity: totalAvailableForSku }
          : variant,
      );
      product.stockCount = product.variants
        .filter((v) => v.isActive)
        .reduce((sum, v) => sum + Math.max(0, v.stockQuantity), 0);
    } else {
      product.stockCount = totalAvailableForSku;
    }

    if (product.stockCount <= 0) {
      product.stockCount = 0;
      product.availability = 'out_of_stock';
      if (product.status === 'active') {
        product.status = 'out_of_stock';
      }
    } else if (product.stockCount <= threshold) {
      product.availability = 'limited_stock';
      if (product.status === 'out_of_stock') {
        product.status = 'active';
      }
    } else {
      product.availability = 'in_stock';
      if (product.status === 'out_of_stock') {
        product.status = 'active';
      }
    }

    await product.save({ session: session ?? undefined });
    analyticsCache.clear();
    publicCatalogCache.invalidateProducts();
    return totalAvailableForSku;
  }

  /**
   * Allocates & deducts stock across active warehouses atomically when InventoryItem records exist;
   * cleanly delegates back to false so OrderInventoryService uses ProductModel atomic fallback when
   * no warehouse records exist for a product yet.
   */
  public async tryAllocateAndDeductWarehouseStock(
    input: {
      readonly productId: string;
      readonly productName: string;
      readonly variantId: string | null;
      readonly sku: string;
      readonly quantity: number;
    },
    session: ClientSession | null = null,
  ): Promise<readonly WarehouseStockAllocation[] | null> {
    const productObjectId = new mongoose.Types.ObjectId(input.productId);
    const normalizedVariantSku = input.variantId ? input.variantId.trim().toUpperCase() : null;

    const trackedCount = await InventoryItemModel.countDocuments({
      product: productObjectId,
      variantSku: normalizedVariantSku,
    })
      .session(session)
      .exec();

    if (trackedCount === 0) {
      return null;
    }

    const activeWarehouses = await WarehouseModel.find({ status: 'active' })
      .session(session)
      .sort({ isPrimary: -1, name: 1 })
      .select('_id isPrimary')
      .lean();

    if (activeWarehouses.length === 0) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        `Insufficient stock available for "${input.productName}".`,
        [{ field: 'inventory', message: 'INSUFFICIENT_PRODUCT_STOCK' }],
      );
    }

    const warehouseOrder = new Map<string, number>();
    activeWarehouses.forEach((w, idx) => warehouseOrder.set(String(w._id), idx));

    const candidates = await InventoryItemModel.find({
      product: productObjectId,
      variantSku: normalizedVariantSku,
      warehouse: { $in: activeWarehouses.map((w) => w._id) },
    })
      .session(session)
      .lean();

    candidates.sort((a, b) => {
      const aAvail = computeAvailableToSell(a.physicalStock, a.reservedStock);
      const bAvail = computeAvailableToSell(b.physicalStock, b.reservedStock);
      const aRank = warehouseOrder.get(String(a.warehouse)) ?? 9999;
      const bRank = warehouseOrder.get(String(b.warehouse)) ?? 9999;
      if (aRank === 0 && aAvail >= input.quantity) {
        return -1;
      }
      if (bRank === 0 && bAvail >= input.quantity) {
        return 1;
      }
      if (bAvail !== aAvail) {
        return bAvail - aAvail;
      }
      return aRank - bRank;
    });

    const totalAvailable = candidates.reduce(
      (sum, c) => sum + computeAvailableToSell(c.physicalStock, c.reservedStock),
      0,
    );

    if (totalAvailable < input.quantity) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        `Insufficient stock available for "${input.productName}". Your order was not confirmed.`,
        [{ field: 'inventory', message: 'INSUFFICIENT_PRODUCT_STOCK' }],
      );
    }

    let remaining = input.quantity;
    const allocations: WarehouseStockAllocation[] = [];

    try {
      for (const candidate of candidates) {
        if (remaining <= 0) {
          break;
        }
        const avail = computeAvailableToSell(candidate.physicalStock, candidate.reservedStock);
        if (avail <= 0) {
          continue;
        }
        const take = Math.min(remaining, avail);

        const updated = await InventoryItemModel.findOneAndUpdate(
          {
            _id: candidate._id,
            $expr: {
              $gte: [{ $subtract: ['$physicalStock', '$reservedStock'] }, take],
            },
          },
          {
            $inc: { physicalStock: -take },
          },
          {
            returnDocument: 'after',
            session: session ?? undefined,
          },
        ).exec();

        if (!updated) {
          throw new ApiError(
            HTTP_STATUS.CONFLICT,
            `Concurrent stock depletion prevented fulfillment for "${input.productName}".`,
            [{ field: 'inventory', message: 'INSUFFICIENT_PRODUCT_STOCK' }],
          );
        }

        allocations.push({
          productId: input.productId,
          variantId: normalizedVariantSku,
          sku: updated.sku,
          warehouseId: String(updated.warehouse),
          quantity: take,
          previousStock: updated.physicalStock + take,
          newStock: updated.physicalStock,
        });
        remaining -= take;
      }

      if (remaining > 0) {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          `Insufficient stock available for "${input.productName}".`,
          [{ field: 'inventory', message: 'INSUFFICIENT_PRODUCT_STOCK' }],
        );
      }

      await this.syncProductStockFromWarehouses(productObjectId, normalizedVariantSku, session);
      return allocations;
    } catch (err) {
      if (!session && allocations.length > 0) {
        for (const alloc of allocations) {
          if (alloc.warehouseId) {
            await InventoryItemModel.updateOne(
              {
                product: productObjectId,
                variantSku: normalizedVariantSku,
                warehouse: new mongoose.Types.ObjectId(alloc.warehouseId),
              },
              { $inc: { physicalStock: alloc.quantity } },
            )
              .exec()
              .catch(() => undefined);
          }
        }
        await this.syncProductStockFromWarehouses(
          productObjectId,
          normalizedVariantSku,
          null,
        ).catch(() => undefined);
      }
      throw err;
    }
  }

  public async restoreWarehouseStock(
    allocations: ReadonlyArray<{
      readonly productId: string;
      readonly variantId: string | null;
      readonly sku: string;
      readonly warehouseId: string | null;
      readonly quantity: number;
    }>,
    orderId: string | null,
    session: ClientSession | null = null,
  ): Promise<
    ReadonlyArray<{
      readonly productId: string;
      readonly variantId: string | null;
      readonly sku: string;
      readonly warehouseId: string;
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
      readonly warehouseId: string;
      readonly movementType: InventoryMovementType;
      readonly quantityDelta: number;
      readonly previousStock: number;
      readonly newStock: number;
    }> = [];

    for (const item of allocations) {
      if (!item.warehouseId) {
        continue;
      }
      if (orderId) {
        const restoreKey = `order-restore:${orderId}:${item.sku}:${item.warehouseId}`;
        const already = await InventoryMovementModel.findOne({ idempotencyKey: restoreKey })
          .session(session)
          .select('_id')
          .lean();
        if (already) {
          continue;
        }
      }

      const productObjectId = new mongoose.Types.ObjectId(item.productId);
      const warehouseObjectId = new mongoose.Types.ObjectId(item.warehouseId);
      const normalizedVariantSku = item.variantId ? item.variantId.trim().toUpperCase() : null;

      const updated = await InventoryItemModel.findOneAndUpdate(
        {
          product: productObjectId,
          variantSku: normalizedVariantSku,
          warehouse: warehouseObjectId,
        },
        { $inc: { physicalStock: item.quantity } },
        { returnDocument: 'after', session: session ?? undefined },
      ).exec();

      if (updated) {
        await this.syncProductStockFromWarehouses(productObjectId, normalizedVariantSku, session);
        movements.push({
          productId: item.productId,
          variantId: normalizedVariantSku,
          sku: item.sku,
          warehouseId: item.warehouseId,
          movementType: 'cancellation_restoration',
          quantityDelta: item.quantity,
          previousStock: Math.max(0, updated.physicalStock - item.quantity),
          newStock: updated.physicalStock,
        });
      }
    }

    return movements;
  }
}

export const inventorySyncService = new InventorySyncService();
