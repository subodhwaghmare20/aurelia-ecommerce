import type { Request } from 'express';
import mongoose, { type Types } from 'mongoose';
import type { AuthorizedSubject } from '../../../authorization/types/authorization.types';
import { recordSecurityAuditEvent } from '../../../authorization/utils/authorization.utils';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import { assertValidObjectId } from '../../../utils/object-id.util';
import { InventoryMovementModel } from '../../orders/models/inventory-movement.model';
import { computeAvailableToSell, InventoryItemModel } from '../models/inventory-item.model';
import { StockTransferModel } from '../models/stock-transfer.model';
import { WarehouseModel, type IWarehouseDocument } from '../models/warehouse.model';
import type { WarehouseDto, WarehouseWriteInput } from '../types/admin-inventory.types';
import { inventorySyncService } from './inventory-sync.service';

export class AdminWarehouseService {
  public async listWarehouses(
    statusFilter: 'all' | 'active' | 'inactive' = 'all',
  ): Promise<readonly WarehouseDto[]> {
    const query: Record<string, unknown> = {};
    if (statusFilter !== 'all') {
      query['status'] = statusFilter;
    }

    const [warehouses, itemStats] = await Promise.all([
      WarehouseModel.find(query).sort({ isPrimary: -1, status: 1, name: 1 }).lean(),
      InventoryItemModel.aggregate<{
        _id: Types.ObjectId;
        skuCount: number;
        totalPhysical: number;
        totalReserved: number;
      }>([
        {
          $group: {
            _id: '$warehouse',
            skuCount: { $sum: 1 },
            totalPhysical: { $sum: '$physicalStock' },
            totalReserved: { $sum: '$reservedStock' },
          },
        },
      ]),
    ]);

    const statsMap = new Map<
      string,
      { skuCount: number; totalPhysical: number; totalReserved: number }
    >();
    for (const row of itemStats) {
      if (row._id) {
        statsMap.set(String(row._id), {
          skuCount: row.skuCount,
          totalPhysical: row.totalPhysical,
          totalReserved: row.totalReserved,
        });
      }
    }

    return warehouses.map((w) => this.mapDto(w, statsMap.get(String(w._id))));
  }

  public async getWarehouseById(rawId: string): Promise<WarehouseDto> {
    const id = assertValidObjectId(rawId, 'warehouseId');
    const [doc, agg] = await Promise.all([
      WarehouseModel.findById(id).lean(),
      InventoryItemModel.aggregate<{
        _id: Types.ObjectId;
        skuCount: number;
        totalPhysical: number;
        totalReserved: number;
      }>([
        { $match: { warehouse: id } },
        {
          $group: {
            _id: '$warehouse',
            skuCount: { $sum: 1 },
            totalPhysical: { $sum: '$physicalStock' },
            totalReserved: { $sum: '$reservedStock' },
          },
        },
      ]),
    ]);

    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Warehouse not found.');
    }

    return this.mapDto(doc, agg[0]);
  }

  public async createWarehouse(
    input: WarehouseWriteInput,
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<WarehouseDto> {
    const existingCode = await WarehouseModel.findOne({ code: input.code }).select('_id').lean();
    if (existingCode) {
      throw new ApiError(HTTP_STATUS.CONFLICT, `Warehouse code "${input.code}" already exists.`);
    }

    if (input.isPrimary) {
      await WarehouseModel.updateMany({ isPrimary: true }, { $set: { isPrimary: false } }).exec();
    }

    const created = await WarehouseModel.create({
      name: input.name!,
      code: input.code!,
      addressLine1: input.addressLine1!,
      addressLine2: input.addressLine2 ?? '',
      city: input.city!,
      state: input.state!,
      postalCode: input.postalCode!,
      country: input.country || 'India',
      contactName: input.contactName ?? '',
      contactPhone: input.contactPhone ?? '',
      contactEmail: input.contactEmail ?? '',
      isPrimary: Boolean(input.isPrimary),
      status: input.status ?? 'active',
      notes: input.notes ?? '',
      createdBy: new mongoose.Types.ObjectId(actor.id),
      updatedBy: new mongoose.Types.ObjectId(actor.id),
    });

    await recordSecurityAuditEvent(req, {
      eventType: 'warehouse_created',
      actorUserId: actor.id,
      action: 'admin_create_warehouse',
      targetResource: `warehouse:${created._id.toString()}`,
      outcome: 'success',
      reason: `Created warehouse "${created.name}" (${created.code})`,
    });

    return this.mapDto(created.toObject());
  }

  public async updateWarehouse(
    rawId: string,
    input: WarehouseWriteInput,
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<WarehouseDto> {
    const id = assertValidObjectId(rawId, 'warehouseId');
    const doc = await WarehouseModel.findById(id).exec();
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Warehouse not found.');
    }

    if (input.code && input.code !== doc.code) {
      const conflict = await WarehouseModel.findOne({ code: input.code, _id: { $ne: id } })
        .select('_id')
        .lean();
      if (conflict) {
        throw new ApiError(HTTP_STATUS.CONFLICT, `Warehouse code "${input.code}" already exists.`);
      }
      doc.code = input.code;
    }

    const previousStatus = doc.status;

    if (input.name !== undefined) doc.name = input.name;
    if (input.addressLine1 !== undefined) doc.addressLine1 = input.addressLine1;
    if (input.addressLine2 !== undefined) doc.addressLine2 = input.addressLine2;
    if (input.city !== undefined) doc.city = input.city;
    if (input.state !== undefined) doc.state = input.state;
    if (input.postalCode !== undefined) doc.postalCode = input.postalCode;
    if (input.country !== undefined) doc.country = input.country;
    if (input.contactName !== undefined) doc.contactName = input.contactName;
    if (input.contactPhone !== undefined) doc.contactPhone = input.contactPhone;
    if (input.contactEmail !== undefined) doc.contactEmail = input.contactEmail;
    if (input.notes !== undefined) doc.notes = input.notes;

    if (input.status !== undefined) {
      if (input.status === 'inactive') {
        const activeCount = await WarehouseModel.countDocuments({
          status: 'active',
          _id: { $ne: id },
        }).exec();
        const itemCount = await InventoryItemModel.countDocuments({
          warehouse: id,
          reservedStock: { $gt: 0 },
        }).exec();
        if (itemCount > 0) {
          throw new ApiError(
            HTTP_STATUS.CONFLICT,
            'Cannot deactivate warehouse while stock transfers or allocations hold reserved inventory.',
          );
        }
        if (doc.isPrimary && activeCount > 0) {
          throw new ApiError(
            HTTP_STATUS.CONFLICT,
            'Assign another active warehouse as primary before deactivating the primary warehouse.',
          );
        }
      }
      doc.status = input.status;
    }

    if (input.isPrimary !== undefined) {
      if (input.isPrimary && doc.status !== 'active') {
        throw new ApiError(
          HTTP_STATUS.BAD_REQUEST,
          'Only an active warehouse can be set as primary.',
        );
      }
      if (input.isPrimary) {
        await WarehouseModel.updateMany(
          { isPrimary: true, _id: { $ne: id } },
          { $set: { isPrimary: false } },
        ).exec();
      }
      doc.isPrimary = input.isPrimary;
    }

    doc.updatedBy = new mongoose.Types.ObjectId(actor.id);
    await doc.save();

    if (previousStatus !== doc.status) {
      await this.resyncAffectedProducts(id);
    }

    await recordSecurityAuditEvent(req, {
      eventType: doc.status === 'inactive' ? 'warehouse_deactivated' : 'warehouse_updated',
      actorUserId: actor.id,
      action: 'admin_update_warehouse',
      targetResource: `warehouse:${doc._id.toString()}`,
      outcome: 'success',
      reason: `Updated warehouse "${doc.name}"`,
    });

    return this.getWarehouseById(id.toString());
  }

  public async deactivateOrDeleteWarehouse(
    rawId: string,
    mode: 'deactivate' | 'delete',
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<{ readonly warehouseId: string; readonly mode: 'deactivate' | 'delete' }> {
    const id = assertValidObjectId(rawId, 'warehouseId');
    const doc = await WarehouseModel.findById(id).exec();
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Warehouse not found.');
    }

    if (mode === 'deactivate') {
      await this.updateWarehouse(rawId, { status: 'inactive' }, actor, req);
      return { warehouseId: id.toString(), mode: 'deactivate' };
    }

    const [itemCount, movementCount, transferCount] = await Promise.all([
      InventoryItemModel.countDocuments({ warehouse: id }).exec(),
      InventoryMovementModel.countDocuments({ warehouse: id }).exec(),
      StockTransferModel.countDocuments({
        $or: [{ sourceWarehouse: id }, { destinationWarehouse: id }],
      }).exec(),
    ]);

    if (itemCount > 0 || movementCount > 0 || transferCount > 0) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        `Cannot permanently delete warehouse "${doc.name}" because it has ${itemCount} inventory record(s), ${movementCount} historical movement(s), or ${transferCount} transfer(s). Deactivate it instead.`,
        [{ field: 'warehouse', message: 'WAREHOUSE_IN_USE' }],
      );
    }

    await WarehouseModel.deleteOne({ _id: id }).exec();

    await recordSecurityAuditEvent(req, {
      eventType: 'warehouse_deactivated',
      actorUserId: actor.id,
      action: 'admin_delete_warehouse',
      targetResource: `warehouse:${id.toString()}`,
      outcome: 'success',
      reason: `Deleted empty warehouse "${doc.name}"`,
    });

    return { warehouseId: id.toString(), mode: 'delete' };
  }

  private async resyncAffectedProducts(warehouseId: Types.ObjectId): Promise<void> {
    const items = await InventoryItemModel.find({ warehouse: warehouseId })
      .select('product variantSku')
      .lean();
    for (const item of items) {
      await inventorySyncService.syncProductStockFromWarehouses(item.product, item.variantSku);
    }
  }

  private mapDto(
    doc: Pick<
      IWarehouseDocument,
      | '_id'
      | 'name'
      | 'code'
      | 'addressLine1'
      | 'addressLine2'
      | 'city'
      | 'state'
      | 'postalCode'
      | 'country'
      | 'contactName'
      | 'contactPhone'
      | 'contactEmail'
      | 'isPrimary'
      | 'status'
      | 'notes'
      | 'createdAt'
      | 'updatedAt'
    >,
    stats?: { skuCount: number; totalPhysical: number; totalReserved: number },
  ): WarehouseDto {
    const physical = stats?.totalPhysical ?? 0;
    const reserved = stats?.totalReserved ?? 0;
    return {
      id: String(doc._id),
      name: doc.name,
      code: doc.code,
      addressLine1: doc.addressLine1,
      addressLine2: doc.addressLine2 ?? '',
      city: doc.city,
      state: doc.state,
      postalCode: doc.postalCode,
      country: doc.country ?? 'India',
      contactName: doc.contactName ?? '',
      contactPhone: doc.contactPhone ?? '',
      contactEmail: doc.contactEmail ?? '',
      isPrimary: Boolean(doc.isPrimary),
      status: doc.status,
      notes: doc.notes ?? '',
      skuCount: stats?.skuCount ?? 0,
      totalPhysicalStock: physical,
      totalReservedStock: reserved,
      totalAvailableStock: computeAvailableToSell(physical, reserved),
      createdAt: (doc.createdAt ?? new Date()).toISOString(),
      updatedAt: (doc.updatedAt ?? new Date()).toISOString(),
    };
  }
}

export const adminWarehouseService = new AdminWarehouseService();
