import crypto from 'node:crypto';
import type { Request } from 'express';
import mongoose, { type SortOrder, type Types } from 'mongoose';
import type { AuthorizedSubject } from '../../../authorization/types/authorization.types';
import { recordSecurityAuditEvent } from '../../../authorization/utils/authorization.utils';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import { assertValidObjectId } from '../../../utils/object-id.util';
import { buildPaginationMeta, type PaginationMeta } from '../../../utils/pagination.util';
import { analyticsCache } from '../../admin-analytics/utils/analytics-cache.util';
import { notificationDispatcherService } from '../../notifications/services/notification-dispatcher.service';
import { buildCsvDocument } from '../../admin-analytics/utils/csv-export.util';
import { InventoryItemModel } from '../../admin-inventory/models/inventory-item.model';
import { WarehouseModel } from '../../admin-inventory/models/warehouse.model';
import { paiseToRupees } from '../../cart/config/cart-rules.config';
import { OrderModel, type IOrderDocument } from '../../orders/models/order.model';
import { OrderRepository } from '../../orders/repositories/order.repository';
import type { OrderFulfillmentStatus } from '../../orders/types/order.types';
import { carrierRegistryService } from '../carriers/carrier-registry.service';
import {
  canTransitionShipmentStatus,
  SHIPMENT_STATUS_RANK,
  ShipmentModel,
  type IShipmentDocument,
  type ShipmentStatus,
} from '../models/shipment.model';
import {
  ShipmentTrackingEventModel,
  TRACKING_CODE_TO_SHIPMENT_STATUS,
  type IShipmentTrackingEventDocument,
  type ShipmentTrackingEventCode,
  type TrackingEventSource,
} from '../models/shipment-tracking-event.model';
import type {
  AdminShipmentDto,
  CustomerShipmentDto,
  ShipmentTrackingEventDto,
} from '../types/admin-orders.types';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function generateShipmentNumber(): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randomPart = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `SHP-${datePart}-${randomPart}`;
}

export class ShipmentService {
  constructor(private readonly orderRepository: OrderRepository = new OrderRepository()) {}

  public async listShipments(query: {
    readonly search: string;
    readonly status: 'all' | ShipmentStatus;
    readonly carrierCode: string;
    readonly warehouseId: string;
    readonly orderNumber: string;
    readonly trackingNumber: string;
    readonly dateFrom: Date | null;
    readonly dateTo: Date | null;
    readonly sort: 'newest' | 'oldest';
    readonly page: number;
    readonly limit: number;
  }): Promise<{
    readonly shipments: readonly AdminShipmentDto[];
    readonly pagination: PaginationMeta;
  }> {
    const filter = this.buildShipmentFilter(query);
    const sortSpec: Record<string, SortOrder> =
      query.sort === 'oldest' ? { createdAt: 1, _id: 1 } : { createdAt: -1, _id: -1 };
    const skip = (query.page - 1) * query.limit;

    const [docs, totalItems] = await Promise.all([
      ShipmentModel.find(filter)
        .populate('customer', 'firstName lastName email')
        .populate('warehouse', 'name code')
        .sort(sortSpec)
        .skip(skip)
        .limit(query.limit)
        .lean(),
      ShipmentModel.countDocuments(filter).exec(),
    ]);

    const shipmentIds = docs.map((d) => new mongoose.Types.ObjectId(String(d._id)));
    const events =
      shipmentIds.length > 0
        ? await ShipmentTrackingEventModel.find({})
            .where('shipment')
            .in(shipmentIds)
            .sort({ occurredAt: 1, createdAt: 1 })
            .lean()
        : [];

    const eventsByShipment = new Map<string, ShipmentTrackingEventDto[]>();
    for (const ev of events) {
      const sid = ev.shipment.toString();
      const list = eventsByShipment.get(sid) ?? [];
      list.push(this.mapTrackingEvent(ev));
      eventsByShipment.set(sid, list);
    }

    return {
      shipments: docs.map((d) =>
        this.mapShipmentDto(d, eventsByShipment.get(d._id.toString()) ?? []),
      ),
      pagination: buildPaginationMeta(query.page, query.limit, totalItems),
    };
  }

  public async getShipmentById(rawId: string): Promise<AdminShipmentDto> {
    const doc = await this.findShipmentByIdOrNumber(rawId);
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Shipment not found.');
    }
    const shipmentObjectId = new mongoose.Types.ObjectId(
      doc['_id'] instanceof mongoose.Types.ObjectId
        ? doc['_id'].toString()
        : (doc['_id'] as string),
    );
    const events = await ShipmentTrackingEventModel.find({ shipment: shipmentObjectId })
      .sort({ occurredAt: 1, createdAt: 1 })
      .lean();
    return this.mapShipmentDto(
      doc,
      events.map((e) => this.mapTrackingEvent(e)),
    );
  }

  public async listShipmentsForOrder(orderId: string): Promise<readonly AdminShipmentDto[]> {
    const oid = new mongoose.Types.ObjectId(orderId);
    const docs = await ShipmentModel.find({ order: oid })
      .populate('customer', 'firstName lastName email')
      .populate('warehouse', 'name code')
      .sort({ createdAt: 1 })
      .lean();

    if (docs.length === 0) {
      return [];
    }

    const events = await ShipmentTrackingEventModel.find({ order: oid })
      .sort({ occurredAt: 1, createdAt: 1 })
      .lean();
    const evMap = new Map<string, ShipmentTrackingEventDto[]>();
    for (const ev of events) {
      const sid = ev.shipment.toString();
      const list = evMap.get(sid) ?? [];
      list.push(this.mapTrackingEvent(ev));
      evMap.set(sid, list);
    }

    return docs.map((d) => this.mapShipmentDto(d, evMap.get(d._id.toString()) ?? []));
  }

  public async getCustomerShipmentsForOrder(
    orderId: string,
    customerId: string,
  ): Promise<readonly CustomerShipmentDto[]> {
    const docs = await ShipmentModel.find({
      order: new mongoose.Types.ObjectId(orderId),
      customer: new mongoose.Types.ObjectId(customerId),
    })
      .sort({ createdAt: 1 })
      .lean();

    if (docs.length === 0) {
      return [];
    }

    const shipmentIds = docs.map((d) => new mongoose.Types.ObjectId(String(d._id)));
    const events = await ShipmentTrackingEventModel.find({})
      .where('shipment')
      .in(shipmentIds)
      .sort({ occurredAt: 1, createdAt: 1 })
      .lean();

    const evMap = new Map<string, ShipmentTrackingEventDto[]>();
    for (const ev of events) {
      const sid = ev.shipment.toString();
      const list = evMap.get(sid) ?? [];
      list.push(this.mapTrackingEvent(ev));
      evMap.set(sid, list);
    }

    return docs.map((d) => this.mapCustomerShipmentDto(d, evMap.get(d._id.toString()) ?? []));
  }

  public async getCustomerShipmentById(
    rawShipmentId: string,
    customerId: string,
  ): Promise<CustomerShipmentDto> {
    const doc = await this.findShipmentByIdOrNumber(rawShipmentId);
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Shipment not found.');
    }
    const ownerId =
      doc.customer && typeof doc.customer === 'object' && '_id' in doc.customer
        ? String((doc.customer as { _id: Types.ObjectId })._id)
        : String(doc.customer);
    if (ownerId !== customerId) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Shipment not found.');
    }

    const shipmentObjectId = new mongoose.Types.ObjectId(
      doc['_id'] instanceof mongoose.Types.ObjectId
        ? doc['_id'].toString()
        : (doc['_id'] as string),
    );
    const events = await ShipmentTrackingEventModel.find({ shipment: shipmentObjectId })
      .sort({ occurredAt: 1, createdAt: 1 })
      .lean();

    return this.mapCustomerShipmentDto(
      doc,
      events.map((e) => this.mapTrackingEvent(e)),
    );
  }

  public async createShipment(
    input: {
      readonly orderId: string;
      readonly warehouseId: string;
      readonly carrierCode: string;
      readonly carrierName: string;
      readonly carrierService: string;
      readonly trackingNumber: string | null;
      readonly trackingUrl: string | null;
      readonly items: readonly { readonly orderItemId: string; readonly quantity: number }[];
      readonly packageCount: number;
      readonly packageWeightGrams: number | null;
      readonly dimensions: {
        readonly lengthCm: number | null;
        readonly widthCm: number | null;
        readonly heightCm: number | null;
      };
      readonly shippingCostPaise: number | null;
      readonly shippingReference: string;
      readonly notes: string;
      readonly estimatedDeliveryAt: Date | null;
      readonly initialStatus: 'pending' | 'ready_to_ship' | 'packed' | 'shipped';
      readonly idempotencyKey: string | null;
    },
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<{ readonly shipment: AdminShipmentDto; readonly idempotentReplay: boolean }> {
    if (input.idempotencyKey) {
      const existing = await ShipmentModel.findOne({ idempotencyKey: input.idempotencyKey })
        .select('_id')
        .lean();
      if (existing) {
        return {
          shipment: await this.getShipmentById(existing._id.toString()),
          idempotentReplay: true,
        };
      }
    }

    const order = await OrderModel.findById(assertValidObjectId(input.orderId, 'orderId')).exec();
    if (!order) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Order not found.');
    }

    if (
      order.fulfillmentStatus !== 'confirmed' &&
      order.fulfillmentStatus !== 'processing' &&
      order.fulfillmentStatus !== 'packed' &&
      order.fulfillmentStatus !== 'shipped'
    ) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        `Orders in "${order.fulfillmentStatus}" status cannot be shipped.`,
        [{ field: 'orderId', message: 'ORDER_NOT_ELIGIBLE_FOR_SHIPMENT' }],
      );
    }

    const warehouseId = assertValidObjectId(input.warehouseId, 'warehouseId');
    const warehouse = await WarehouseModel.findById(warehouseId).select('status name code').lean();
    if (!warehouse || warehouse.status !== 'active') {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        'Selected fulfillment warehouse must exist and be active.',
      );
    }

    // Reconcile previously shipped active quantities against order line quantities
    const existingShipments = await ShipmentModel.find({
      order: order._id,
      status: { $ne: 'cancelled' },
    }).lean();

    const alreadyShippedByItem = new Map<string, number>();
    for (const shp of existingShipments) {
      for (const line of shp.items) {
        const oid = line.orderItemId.toString();
        alreadyShippedByItem.set(oid, (alreadyShippedByItem.get(oid) ?? 0) + line.quantity);
      }
    }

    const orderItemById = new Map(order.items.map((item) => [item._id.toString(), item]));
    const resolvedItems: Array<{
      orderItemId: Types.ObjectId;
      product: Types.ObjectId;
      productName: string;
      sku: string;
      variantId: string | null;
      quantity: number;
    }> = [];

    for (const line of input.items) {
      const orderLine = orderItemById.get(line.orderItemId);
      if (!orderLine) {
        throw new ApiError(
          HTTP_STATUS.BAD_REQUEST,
          `Order item "${line.orderItemId}" does not belong to order ${order.orderNumber}.`,
        );
      }
      const alreadyShipped = alreadyShippedByItem.get(line.orderItemId) ?? 0;
      const remaining = orderLine.quantity - alreadyShipped;
      if (line.quantity > remaining) {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          `Cannot ship ${line.quantity} units of ${orderLine.sku}; only ${Math.max(0, remaining)} unshipped units remain.`,
          [{ field: 'items', message: 'EXCEEDS_REMAINING_QUANTITY' }],
        );
      }

      // If warehouse inventory tracking exists for this SKU in this warehouse, verify item record exists
      const trackedWarehouseCount = await InventoryItemModel.countDocuments({
        product: orderLine.product,
        variantSku: orderLine.variantId ? orderLine.variantId.toUpperCase() : null,
      }).exec();
      if (trackedWarehouseCount > 0) {
        const whRow = await InventoryItemModel.findOne({
          product: orderLine.product,
          variantSku: orderLine.variantId ? orderLine.variantId.toUpperCase() : null,
          warehouse: warehouseId,
        })
          .select('_id physicalStock')
          .lean();
        if (!whRow) {
          throw new ApiError(
            HTTP_STATUS.CONFLICT,
            `SKU ${orderLine.sku} has multi-warehouse tracking enabled but no allocation exists in warehouse ${warehouse.code}.`,
          );
        }
      }

      resolvedItems.push({
        orderItemId: orderLine._id,
        product: orderLine.product,
        productName: orderLine.productName,
        sku: orderLine.sku,
        variantId: orderLine.variantId ?? null,
        quantity: line.quantity,
      });
    }

    const provider = carrierRegistryService.getProvider(input.carrierCode);
    const shipmentNumber = generateShipmentNumber();
    const isFirstShipment = existingShipments.length === 0;
    const shippingCostPaise =
      input.shippingCostPaise !== null
        ? input.shippingCostPaise
        : isFirstShipment
          ? order.shippingOptionSnapshot.chargePaise
          : 0;
    const shippingCostSource =
      input.shippingCostPaise !== null ? 'manual_entry' : 'configured_rate';

    const now = new Date();
    const shippedAt = input.initialStatus === 'shipped' ? now : null;

    const created = await ShipmentModel.create({
      shipmentNumber,
      order: order._id,
      orderNumber: order.orderNumber,
      customer: order.user,
      warehouse: warehouseId,
      carrierCode: provider.providerCode,
      carrierName: input.carrierName,
      carrierService: input.carrierService,
      isManualCarrier: !provider.isLiveProvider,
      providerShipmentId: null,
      trackingNumber: input.trackingNumber,
      trackingUrl: input.trackingUrl,
      shippingMethod: order.shippingMethod,
      status: input.initialStatus,
      items: resolvedItems,
      packageCount: input.packageCount,
      packageWeightGrams: input.packageWeightGrams,
      dimensions: input.dimensions,
      shippingCostPaise,
      shippingCostSource,
      shippingReference: input.shippingReference,
      notes: input.notes,
      label: {
        available: false,
        storageKey: null,
        externalUrl: null,
        fileName: null,
        mimeType: null,
      },
      idempotencyKey: input.idempotencyKey,
      shippedAt,
      estimatedDeliveryAt: input.estimatedDeliveryAt,
      createdBy: new mongoose.Types.ObjectId(actor.id),
      updatedBy: new mongoose.Types.ObjectId(actor.id),
    });

    const actorRole = actor.roles[0] ?? 'admin';
    await ShipmentTrackingEventModel.create({
      shipment: created._id,
      shipmentNumber: created.shipmentNumber,
      order: order._id,
      eventCode: 'shipment_created',
      mappedStatus: input.initialStatus,
      description: `Shipment ${created.shipmentNumber} created (${input.carrierName} - ${input.carrierService}).`,
      location: `${warehouse.name} (${warehouse.code})`,
      occurredAt: now,
      eventSource: 'manual_admin',
      isCarrierConfirmed: false,
      actorUserId: new mongoose.Types.ObjectId(actor.id),
      actorRole,
    });

    if (input.initialStatus === 'shipped') {
      await ShipmentTrackingEventModel.create({
        shipment: created._id,
        shipmentNumber: created.shipmentNumber,
        order: order._id,
        eventCode: 'picked_up',
        mappedStatus: 'shipped',
        description: `Dispatched with ${input.carrierName}${input.trackingNumber ? ` (Tracking: ${input.trackingNumber})` : ''}.`,
        location: `${warehouse.name} (${warehouse.code})`,
        occurredAt: new Date(now.getTime() + 10),
        eventSource: 'manual_admin',
        isCarrierConfirmed: false,
        actorUserId: new mongoose.Types.ObjectId(actor.id),
        actorRole,
      });
    }

    await this.reconcileOrderFromShipments(order, {
      actorId: actor.id,
      actorRole,
      eventSource: 'shipment_lifecycle',
      preferredWarehouseId: warehouseId,
      trackingCarrier: input.carrierName,
      trackingNumber: input.trackingNumber,
      trackingUrl: input.trackingUrl,
      estimatedDeliveryAt: input.estimatedDeliveryAt,
      reason: `Shipment ${created.shipmentNumber} created (${input.initialStatus})`,
    });

    await recordSecurityAuditEvent(req, {
      eventType: 'shipment_created',
      actorUserId: actor.id,
      action: 'admin_create_shipment',
      targetResource: `shipment:${created._id.toString()}`,
      outcome: 'success',
      reason: `Created shipment ${created.shipmentNumber} for order ${order.orderNumber}`,
    });

    void notificationDispatcherService.publishUserNotificationSafely({
      eventKey: input.initialStatus === 'shipped' ? 'shipment.shipped' : 'shipment.created',
      userId: order.user.toString(),
      aggregateType: 'shipment',
      aggregateId: created._id.toString(),
      idempotencyKey: `shipment.created:${created._id.toString()}:${input.initialStatus}`,
      vars: {
        shipmentNumber: created.shipmentNumber,
        orderNumber: order.orderNumber,
        carrierName: input.carrierName,
        trackingNumber: input.trackingNumber || 'Pending carrier scan',
      },
      actionUrl: `/account/orders/${order._id.toString()}`,
    });

    return {
      shipment: await this.getShipmentById(created._id.toString()),
      idempotentReplay: false,
    };
  }

  public async updateShipmentDetails(
    rawId: string,
    input: {
      readonly carrierName?: string;
      readonly carrierService?: string;
      readonly trackingNumber?: string | null;
      readonly trackingUrl?: string | null;
      readonly shippingReference?: string;
      readonly notes?: string;
      readonly estimatedDeliveryAt?: Date | null;
      readonly labelExternalUrl?: string | null;
    },
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<AdminShipmentDto> {
    const doc = await ShipmentModel.findById(assertValidObjectId(rawId, 'shipmentId')).exec();
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Shipment not found.');
    }

    if (input.carrierName !== undefined && input.carrierName.length >= 2) {
      doc.carrierName = input.carrierName;
    }
    if (input.carrierService !== undefined && input.carrierService.length >= 2) {
      doc.carrierService = input.carrierService;
    }
    if (input.trackingNumber !== undefined) {
      doc.trackingNumber = input.trackingNumber;
    }
    if (input.trackingUrl !== undefined) {
      doc.trackingUrl = input.trackingUrl;
    }
    if (input.shippingReference !== undefined) {
      doc.shippingReference = input.shippingReference;
    }
    if (input.notes !== undefined) {
      doc.notes = input.notes;
    }
    if (input.estimatedDeliveryAt !== undefined) {
      doc.estimatedDeliveryAt = input.estimatedDeliveryAt;
    }
    if (input.labelExternalUrl !== undefined) {
      doc.label = {
        available: Boolean(input.labelExternalUrl),
        storageKey: null,
        externalUrl: input.labelExternalUrl,
        fileName: input.labelExternalUrl ? `label-${doc.shipmentNumber}.pdf` : null,
        mimeType: input.labelExternalUrl ? 'application/pdf' : null,
      };
    }

    doc.updatedBy = new mongoose.Types.ObjectId(actor.id);
    await doc.save();

    if (doc.trackingNumber || doc.carrierName) {
      await OrderModel.updateOne(
        { _id: doc.order },
        {
          $set: {
            'tracking.carrierName': doc.carrierName,
            'tracking.trackingNumber': doc.trackingNumber,
            'tracking.trackingUrl': doc.trackingUrl,
            'tracking.estimatedDeliveryAt': doc.estimatedDeliveryAt,
          },
        },
      ).exec();
    }

    await recordSecurityAuditEvent(req, {
      eventType: 'shipment_updated',
      actorUserId: actor.id,
      action: 'admin_update_shipment',
      targetResource: `shipment:${doc._id.toString()}`,
      outcome: 'success',
      reason: `Updated shipment ${doc.shipmentNumber}`,
    });

    return this.getShipmentById(doc._id.toString());
  }

  public async updateShipmentStatus(
    rawId: string,
    input: {
      readonly status: ShipmentStatus;
      readonly reason: string;
      readonly location: string | null;
    },
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<AdminShipmentDto> {
    const doc = await ShipmentModel.findById(assertValidObjectId(rawId, 'shipmentId')).exec();
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Shipment not found.');
    }

    if (!canTransitionShipmentStatus(doc.status, input.status)) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        `Invalid shipment status transition from "${doc.status}" to "${input.status}".`,
        [{ field: 'status', message: 'INVALID_SHIPMENT_TRANSITION' }],
      );
    }

    const now = new Date();
    const actorRole = actor.roles[0] ?? 'admin';

    doc.status = input.status;
    if (input.status === 'shipped' && !doc.shippedAt) doc.shippedAt = now;
    if (input.status === 'delivered' && !doc.deliveredAt) doc.deliveredAt = now;
    if (input.status === 'cancelled') {
      doc.cancelledAt = now;
      doc.cancellationReason = input.reason || 'Cancelled by administrator';
    }
    doc.updatedBy = new mongoose.Types.ObjectId(actor.id);
    await doc.save();

    const eventCode = this.mapStatusToTrackingCode(input.status);
    await ShipmentTrackingEventModel.create({
      shipment: doc._id,
      shipmentNumber: doc.shipmentNumber,
      order: doc.order,
      eventCode,
      mappedStatus: input.status,
      description: input.reason
        ? `Shipment updated to ${input.status} (${input.reason}).`
        : `Shipment status changed to ${input.status}.`,
      location: input.location,
      occurredAt: now,
      eventSource: 'manual_admin',
      isCarrierConfirmed: false,
      actorUserId: new mongoose.Types.ObjectId(actor.id),
      actorRole,
    });

    const order = await OrderModel.findById(doc.order).exec();
    if (order) {
      await this.reconcileOrderFromShipments(order, {
        actorId: actor.id,
        actorRole,
        eventSource: 'shipment_lifecycle',
        reason: `Shipment ${doc.shipmentNumber} marked ${input.status}`,
      });
    }

    await recordSecurityAuditEvent(req, {
      eventType: input.status === 'cancelled' ? 'shipment_cancelled' : 'shipment_status_updated',
      actorUserId: actor.id,
      action: 'admin_update_shipment_status',
      targetResource: `shipment:${doc._id.toString()}`,
      outcome: 'success',
      reason: `${doc.shipmentNumber} -> ${input.status}`,
    });

    const isException = input.status === 'delivery_failed' || input.status === 'returned_to_sender';
    const shipmentEventKey =
      input.status === 'shipped'
        ? 'shipment.shipped'
        : input.status === 'delivered'
          ? 'shipment.delivered'
          : isException
            ? 'shipment.exception'
            : 'shipment.tracking_updated';

    void notificationDispatcherService.publishUserNotificationSafely({
      eventKey: shipmentEventKey,
      userId: doc.customer.toString(),
      aggregateType: 'shipment',
      aggregateId: doc._id.toString(),
      idempotencyKey: `shipment.status:${doc._id.toString()}:${input.status}:${now.getTime()}`,
      vars: {
        shipmentNumber: doc.shipmentNumber,
        orderNumber: doc.orderNumber,
        carrierName: doc.carrierName,
        trackingNumber: doc.trackingNumber || 'N/A',
        shipmentStatus: input.status,
        trackingMessage: input.reason || `Shipment status updated to ${input.status}.`,
      },
      actionUrl: `/account/orders/${doc.order.toString()}`,
    });

    if (isException) {
      void notificationDispatcherService.publishAdminAlertSafely({
        eventKey: 'shipment.exception',
        requiredPermission: 'shipments.read',
        aggregateType: 'shipment',
        aggregateId: doc._id.toString(),
        idempotencyKey: `admin.shipment.exception:${doc._id.toString()}:${input.status}:${now.getTime()}`,
        vars: {
          shipmentNumber: doc.shipmentNumber,
          shipmentStatus: input.status,
        },
        actionUrl: `/admin/orders/${doc.order.toString()}`,
      });
    }

    return this.getShipmentById(doc._id.toString());
  }

  public async addManualTrackingEvent(
    rawId: string,
    input: {
      readonly eventCode: ShipmentTrackingEventCode;
      readonly description: string;
      readonly location: string | null;
      readonly occurredAt: Date;
    },
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<AdminShipmentDto> {
    const doc = await ShipmentModel.findById(assertValidObjectId(rawId, 'shipmentId')).exec();
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Shipment not found.');
    }
    if (doc.status === 'cancelled') {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        'Cannot append tracking events to a cancelled shipment.',
      );
    }

    const mappedStatus = TRACKING_CODE_TO_SHIPMENT_STATUS[input.eventCode];
    const actorRole = actor.roles[0] ?? 'admin';

    await ShipmentTrackingEventModel.create({
      shipment: doc._id,
      shipmentNumber: doc.shipmentNumber,
      order: doc.order,
      eventCode: input.eventCode,
      mappedStatus,
      description: input.description,
      location: input.location,
      occurredAt: input.occurredAt,
      eventSource: 'manual_admin',
      isCarrierConfirmed: false,
      actorUserId: new mongoose.Types.ObjectId(actor.id),
      actorRole,
    });

    await this.advanceShipmentIfForward(doc, mappedStatus, input.occurredAt);
    const order = await OrderModel.findById(doc.order).exec();
    if (order) {
      await this.reconcileOrderFromShipments(order, {
        actorId: actor.id,
        actorRole,
        eventSource: 'shipment_lifecycle',
        reason: `Tracking update on ${doc.shipmentNumber}: ${input.description}`,
      });
    }

    await recordSecurityAuditEvent(req, {
      eventType: 'shipment_tracking_added',
      actorUserId: actor.id,
      action: 'admin_add_tracking_event',
      targetResource: `shipment:${doc._id.toString()}`,
      outcome: 'success',
      reason: `${input.eventCode} on ${doc.shipmentNumber}`,
    });

    return this.getShipmentById(doc._id.toString());
  }

  public async processCarrierWebhook(
    providerCode: string,
    rawBody: Buffer,
    signatureHeader: string | undefined,
  ): Promise<{
    readonly processed: boolean;
    readonly deduplicated: boolean;
    readonly shipmentId: string;
  }> {
    const provider = carrierRegistryService.getProvider(providerCode);
    if (!provider.isLiveProvider || !provider.isConfigured()) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `Carrier webhook provider "${providerCode}" is not configured.`,
      );
    }

    const validSignature = provider.verifyWebhookSignature(rawBody, signatureHeader);
    if (!validSignature) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Invalid shipping webhook signature.', [
        { field: 'signature', message: 'INVALID_WEBHOOK_SIGNATURE' },
      ]);
    }

    const parsed = provider.parseWebhookPayload(rawBody);
    const shipment = await ShipmentModel.findOne({ trackingNumber: parsed.trackingNumber }).exec();
    if (!shipment) {
      throw new ApiError(
        HTTP_STATUS.NOT_FOUND,
        `No shipment found with tracking number "${parsed.trackingNumber}".`,
      );
    }

    const rawEventHash = crypto.createHash('sha256').update(rawBody).digest('hex');

    const duplicate = await ShipmentTrackingEventModel.findOne({
      shipment: shipment._id,
      $or: [{ externalEventId: parsed.externalEventId }, { rawEventHash }],
    })
      .select('_id')
      .lean();

    if (duplicate) {
      return {
        processed: true,
        deduplicated: true,
        shipmentId: shipment._id.toString(),
      };
    }

    const mappedStatus = TRACKING_CODE_TO_SHIPMENT_STATUS[parsed.eventCode];

    try {
      await ShipmentTrackingEventModel.create({
        shipment: shipment._id,
        shipmentNumber: shipment.shipmentNumber,
        order: shipment.order,
        eventCode: parsed.eventCode,
        mappedStatus,
        description: parsed.description,
        location: parsed.location,
        occurredAt: parsed.occurredAt,
        eventSource: 'carrier_webhook',
        isCarrierConfirmed: true,
        externalEventId: parsed.externalEventId,
        rawEventHash,
        actorUserId: null,
        actorRole: 'carrier_webhook',
      });
    } catch (err) {
      if ((err as { code?: number }).code === 11000) {
        return {
          processed: true,
          deduplicated: true,
          shipmentId: shipment._id.toString(),
        };
      }
      throw err;
    }

    if (parsed.estimatedDeliveryAt) {
      shipment.estimatedDeliveryAt = parsed.estimatedDeliveryAt;
      await shipment.save();
    }

    // Only advance forward — never regress status when an out-of-order stale timestamp arrives!
    await this.advanceShipmentIfForward(shipment, mappedStatus, parsed.occurredAt);

    const order = await OrderModel.findById(shipment.order).exec();
    if (order) {
      await this.reconcileOrderFromShipments(order, {
        actorId: null,
        actorRole: 'carrier_webhook',
        eventSource: 'carrier_webhook',
        estimatedDeliveryAt: parsed.estimatedDeliveryAt,
        reason: `Carrier webhook (${parsed.eventCode}): ${parsed.description}`,
      });
    }

    return {
      processed: true,
      deduplicated: false,
      shipmentId: shipment._id.toString(),
    };
  }

  public async exportShipmentsCsv(
    query: Parameters<ShipmentService['listShipments']>[0],
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<{ readonly csv: string; readonly filename: string }> {
    const filter = this.buildShipmentFilter(query);
    const docs = await ShipmentModel.find(filter)
      .populate('customer', 'firstName lastName email')
      .populate('warehouse', 'name code')
      .sort({ createdAt: -1 })
      .limit(5000)
      .lean();

    const mapped = docs.map((d) => this.mapShipmentDto(d, []));
    const columns = [
      { key: 'shipmentNumber', label: 'Shipment Number', format: 'text' as const },
      { key: 'orderNumber', label: 'Order Number', format: 'text' as const },
      { key: 'customerName', label: 'Customer', format: 'text' as const },
      { key: 'carrierName', label: 'Carrier', format: 'text' as const },
      { key: 'trackingNumber', label: 'Tracking Number', format: 'text' as const },
      { key: 'status', label: 'Status', format: 'text' as const },
      { key: 'warehouseCode', label: 'Warehouse', format: 'text' as const },
      { key: 'totalUnits', label: 'Units', format: 'number' as const },
      { key: 'shippingCost', label: 'Shipping Cost (INR)', format: 'currency' as const },
      { key: 'createdAt', label: 'Created Date', format: 'date' as const },
    ];

    const rows = mapped.map((s) => ({
      shipmentNumber: s.shipmentNumber,
      orderNumber: s.orderNumber,
      customerName: s.customerName,
      carrierName: `${s.carrierName} (${s.carrierService})`,
      trackingNumber: s.trackingNumber ?? '',
      status: s.status,
      warehouseCode: s.warehouseCode,
      totalUnits: s.totalUnits,
      shippingCost: s.shippingCost,
      createdAt: s.createdAt,
    }));

    const csv = buildCsvDocument(columns, rows);
    const filename = `admin-shipments-${new Date().toISOString().slice(0, 10)}.csv`;

    await recordSecurityAuditEvent(req, {
      eventType: 'orders_exported',
      actorUserId: actor.id,
      action: 'admin_export_shipments',
      targetResource: 'shipments:csv',
      outcome: 'success',
      reason: `Exported ${rows.length} shipment rows`,
    });

    return { csv, filename };
  }

  private async advanceShipmentIfForward(
    shipment: IShipmentDocument,
    mappedStatus: ShipmentStatus | null,
    occurredAt: Date,
  ): Promise<void> {
    if (!mappedStatus || mappedStatus === shipment.status || shipment.status === 'cancelled') {
      return;
    }

    const currentRank = SHIPMENT_STATUS_RANK[shipment.status];
    const nextRank = SHIPMENT_STATUS_RANK[mappedStatus];

    // Prevent stale out-of-order webhooks or earlier events from moving status backwards
    if (nextRank < currentRank) {
      return;
    }
    if (!canTransitionShipmentStatus(shipment.status, mappedStatus)) {
      return;
    }

    shipment.status = mappedStatus;
    if (mappedStatus === 'shipped' && !shipment.shippedAt) {
      shipment.shippedAt = occurredAt;
    }
    if (mappedStatus === 'delivered' && !shipment.deliveredAt) {
      shipment.deliveredAt = occurredAt;
    }
    await shipment.save();
  }

  private async reconcileOrderFromShipments(
    order: IOrderDocument,
    meta: {
      readonly actorId: string | null;
      readonly actorRole: string;
      readonly eventSource: 'shipment_lifecycle' | 'carrier_webhook';
      readonly preferredWarehouseId?: Types.ObjectId;
      readonly trackingCarrier?: string;
      readonly trackingNumber?: string | null;
      readonly trackingUrl?: string | null;
      readonly estimatedDeliveryAt?: Date | null;
      readonly reason: string;
    },
  ): Promise<void> {
    const activeShipments = await ShipmentModel.find({
      order: order._id,
      status: { $ne: 'cancelled' },
    }).lean();

    const orderedUnits = order.items.reduce((s, i) => s + i.quantity, 0);
    const coveredUnits = activeShipments.reduce(
      (s, shp) => s + shp.items.reduce((acc, i) => acc + i.quantity, 0),
      0,
    );

    const anyShippedOrLater = activeShipments.some((s) =>
      ['shipped', 'in_transit', 'out_for_delivery', 'delivered'].includes(s.status),
    );
    const anyOutForDelivery = activeShipments.some((s) => s.status === 'out_for_delivery');
    const allDelivered =
      activeShipments.length > 0 &&
      coveredUnits >= orderedUnits &&
      activeShipments.every((s) => s.status === 'delivered');

    let targetOrderStatus: OrderFulfillmentStatus | null = null;
    if (allDelivered && order.fulfillmentStatus !== 'delivered') {
      targetOrderStatus = 'delivered';
    } else if (anyOutForDelivery && order.fulfillmentStatus === 'shipped') {
      targetOrderStatus = 'out_for_delivery';
    } else if (
      anyShippedOrLater &&
      (order.fulfillmentStatus === 'confirmed' ||
        order.fulfillmentStatus === 'processing' ||
        order.fulfillmentStatus === 'packed')
    ) {
      targetOrderStatus = 'shipped';
    } else if (
      activeShipments.some((s) => s.status === 'packed') &&
      (order.fulfillmentStatus === 'confirmed' || order.fulfillmentStatus === 'processing')
    ) {
      targetOrderStatus = 'packed';
    }

    const previousStatus = order.fulfillmentStatus;
    if (meta.preferredWarehouseId && !order.fulfillmentWarehouse) {
      order.fulfillmentWarehouse = meta.preferredWarehouseId;
    }
    if (meta.trackingCarrier) {
      order.tracking.carrierName = meta.trackingCarrier;
    }
    if (meta.trackingNumber !== undefined && meta.trackingNumber !== null) {
      order.tracking.trackingNumber = meta.trackingNumber;
    }
    if (meta.trackingUrl !== undefined) {
      order.tracking.trackingUrl = meta.trackingUrl;
    }
    if (meta.estimatedDeliveryAt) {
      order.tracking.estimatedDeliveryAt = meta.estimatedDeliveryAt;
    }

    if (targetOrderStatus && targetOrderStatus !== previousStatus) {
      order.fulfillmentStatus = targetOrderStatus;
      if (targetOrderStatus === 'delivered' && !order.deliveredAt) {
        order.deliveredAt = new Date();
      }
      await this.orderRepository.saveOrder(order);
      await this.orderRepository.recordStatusHistory({
        orderId: order._id.toString(),
        orderNumber: order.orderNumber,
        previousStatus,
        newStatus: targetOrderStatus,
        description: meta.reason,
        occurredAt: new Date(),
        updatedBy: meta.actorId,
        actorRole: meta.actorRole,
        eventSource: meta.eventSource,
      });
      analyticsCache.clear();
    } else {
      await this.orderRepository.saveOrder(order);
    }
  }

  private mapStatusToTrackingCode(status: ShipmentStatus): ShipmentTrackingEventCode {
    switch (status) {
      case 'pending':
        return 'shipment_created';
      case 'ready_to_ship':
      case 'packed':
        return 'pickup_scheduled';
      case 'shipped':
        return 'picked_up';
      case 'in_transit':
        return 'in_transit';
      case 'out_for_delivery':
        return 'out_for_delivery';
      case 'delivered':
        return 'delivered';
      case 'delivery_failed':
        return 'delivery_failed';
      case 'returned_to_sender':
        return 'returned_to_sender';
      case 'cancelled':
        return 'cancelled';
    }
  }

  private async findShipmentByIdOrNumber(
    identifier: string,
  ): Promise<Record<string, unknown> | null> {
    const trimmed = identifier.trim();
    const filter = mongoose.isValidObjectId(trimmed)
      ? { _id: new mongoose.Types.ObjectId(trimmed) }
      : { shipmentNumber: trimmed.toUpperCase() };
    return (await ShipmentModel.findOne(filter)
      .populate('customer', 'firstName lastName email')
      .populate('warehouse', 'name code')
      .lean()) as Record<string, unknown> | null;
  }

  private buildShipmentFilter(query: {
    readonly search: string;
    readonly status: 'all' | ShipmentStatus;
    readonly carrierCode: string;
    readonly warehouseId: string;
    readonly orderNumber: string;
    readonly trackingNumber: string;
    readonly dateFrom: Date | null;
    readonly dateTo: Date | null;
  }): Record<string, unknown> {
    const filter: Record<string, unknown> = {};
    if (query.status !== 'all') filter['status'] = query.status;
    if (query.carrierCode) filter['carrierCode'] = query.carrierCode;
    if (query.warehouseId) filter['warehouse'] = new mongoose.Types.ObjectId(query.warehouseId);
    if (query.orderNumber) filter['orderNumber'] = new RegExp(escapeRegex(query.orderNumber), 'i');
    if (query.trackingNumber) {
      filter['trackingNumber'] = new RegExp(escapeRegex(query.trackingNumber), 'i');
    }
    if (query.search) {
      const rx = new RegExp(escapeRegex(query.search), 'i');
      filter['$or'] = [
        { shipmentNumber: rx },
        { orderNumber: rx },
        { trackingNumber: rx },
        { carrierName: rx },
      ];
    }
    if (query.dateFrom || query.dateTo) {
      const cond: Record<string, Date> = {};
      if (query.dateFrom) cond['$gte'] = query.dateFrom;
      if (query.dateTo) cond['$lte'] = query.dateTo;
      filter['createdAt'] = cond;
    }
    return filter;
  }

  private mapTrackingEvent(
    doc: IShipmentTrackingEventDocument | Record<string, unknown>,
  ): ShipmentTrackingEventDto {
    const raw = doc as Record<string, unknown>;
    const str = (v: unknown) =>
      typeof v === 'string' ? v : v instanceof mongoose.Types.ObjectId ? v.toString() : '';

    return {
      id: str(raw['_id']),
      shipmentId: str(raw['shipment']),
      shipmentNumber: str(raw['shipmentNumber']),
      eventCode: raw['eventCode'] as ShipmentTrackingEventCode,
      mappedStatus: (raw['mappedStatus'] as ShipmentStatus | null) ?? null,
      description: str(raw['description']),
      location: typeof raw['location'] === 'string' ? raw['location'] : null,
      occurredAt:
        raw['occurredAt'] instanceof Date
          ? raw['occurredAt'].toISOString()
          : new Date().toISOString(),
      eventSource: raw['eventSource'] as TrackingEventSource,
      isCarrierConfirmed: Boolean(raw['isCarrierConfirmed']),
      externalEventId: typeof raw['externalEventId'] === 'string' ? raw['externalEventId'] : null,
      actorRole: str(raw['actorRole']) || 'system',
      createdAt:
        raw['createdAt'] instanceof Date
          ? raw['createdAt'].toISOString()
          : new Date().toISOString(),
    };
  }

  private mapShipmentDto(
    doc: unknown,
    trackingEvents: readonly ShipmentTrackingEventDto[],
  ): AdminShipmentDto {
    const raw = doc as Record<string, unknown>;
    const str = (v: unknown) =>
      typeof v === 'string' ? v : v instanceof mongoose.Types.ObjectId ? v.toString() : '';
    const cust = raw['customer'] as {
      _id?: Types.ObjectId;
      firstName?: string;
      lastName?: string;
      email?: string;
    } | null;
    const wh = raw['warehouse'] as { _id?: Types.ObjectId; name?: string; code?: string } | null;
    const dims = (raw['dimensions'] ?? {}) as {
      lengthCm?: number | null;
      widthCm?: number | null;
      heightCm?: number | null;
    };
    const label = (raw['label'] ?? {}) as {
      available?: boolean;
      externalUrl?: string | null;
      fileName?: string | null;
      mimeType?: string | null;
    };
    const rawItems = ((raw['items'] as Array<Record<string, unknown>>) ?? []).map((item) => ({
      orderItemId: str(item['orderItemId']),
      productId: str(item['product']),
      productName: str(item['productName']),
      sku: str(item['sku']),
      variantId: typeof item['variantId'] === 'string' ? item['variantId'] : null,
      quantity: Number(item['quantity'] ?? 0),
    }));
    const shippingCostPaise = Number(raw['shippingCostPaise'] ?? 0);

    return {
      id: str(raw['_id']),
      shipmentNumber: str(raw['shipmentNumber']),
      orderId: str(raw['order']),
      orderNumber: str(raw['orderNumber']),
      customerId: cust?._id ? cust._id.toString() : str(raw['customer']),
      customerName:
        cust?.firstName || cust?.lastName
          ? `${cust.firstName ?? ''} ${cust.lastName ?? ''}`.trim()
          : 'Customer',
      customerEmail: cust?.email ?? '',
      warehouseId: wh?._id ? wh._id.toString() : str(raw['warehouse']),
      warehouseName: wh?.name ?? 'Warehouse',
      warehouseCode: wh?.code ?? '',
      carrierCode: str(raw['carrierCode']),
      carrierName: str(raw['carrierName']),
      carrierService: str(raw['carrierService']),
      isManualCarrier: Boolean(raw['isManualCarrier']),
      providerShipmentId:
        typeof raw['providerShipmentId'] === 'string' ? raw['providerShipmentId'] : null,
      trackingNumber: typeof raw['trackingNumber'] === 'string' ? raw['trackingNumber'] : null,
      trackingUrl: typeof raw['trackingUrl'] === 'string' ? raw['trackingUrl'] : null,
      shippingMethod: (raw['shippingMethod'] as 'standard' | 'express') ?? 'standard',
      status: raw['status'] as ShipmentStatus,
      items: rawItems,
      totalUnits: rawItems.reduce((s, i) => s + i.quantity, 0),
      packageCount: Number(raw['packageCount'] ?? 1),
      packageWeightGrams:
        typeof raw['packageWeightGrams'] === 'number' ? raw['packageWeightGrams'] : null,
      dimensions: {
        lengthCm: typeof dims.lengthCm === 'number' ? dims.lengthCm : null,
        widthCm: typeof dims.widthCm === 'number' ? dims.widthCm : null,
        heightCm: typeof dims.heightCm === 'number' ? dims.heightCm : null,
      },
      shippingCostPaise,
      shippingCost: paiseToRupees(shippingCostPaise),
      shippingCostSource:
        (raw['shippingCostSource'] as AdminShipmentDto['shippingCostSource']) ?? 'configured_rate',
      shippingReference: str(raw['shippingReference']),
      notes: str(raw['notes']),
      label: {
        available: Boolean(label.available),
        externalUrl: label.externalUrl ?? null,
        fileName: label.fileName ?? null,
        mimeType: label.mimeType ?? null,
      },
      shippedAt: raw['shippedAt'] instanceof Date ? raw['shippedAt'].toISOString() : null,
      estimatedDeliveryAt:
        raw['estimatedDeliveryAt'] instanceof Date
          ? raw['estimatedDeliveryAt'].toISOString()
          : null,
      deliveredAt: raw['deliveredAt'] instanceof Date ? raw['deliveredAt'].toISOString() : null,
      cancelledAt: raw['cancelledAt'] instanceof Date ? raw['cancelledAt'].toISOString() : null,
      cancellationReason: str(raw['cancellationReason']),
      trackingEvents,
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

  private mapCustomerShipmentDto(
    doc: unknown,
    trackingEvents: readonly ShipmentTrackingEventDto[],
  ): CustomerShipmentDto {
    const full = this.mapShipmentDto(doc, trackingEvents);
    return {
      id: full.id,
      shipmentNumber: full.shipmentNumber,
      orderId: full.orderId,
      orderNumber: full.orderNumber,
      carrierName: full.carrierName,
      carrierService: full.carrierService,
      isManualCarrier: full.isManualCarrier,
      trackingNumber: full.trackingNumber,
      trackingUrl: full.trackingUrl,
      status: full.status,
      items: full.items,
      packageCount: full.packageCount,
      shippedAt: full.shippedAt,
      estimatedDeliveryAt: full.estimatedDeliveryAt,
      deliveredAt: full.deliveredAt,
      trackingEvents: full.trackingEvents,
    };
  }
}

export const shipmentService = new ShipmentService();
