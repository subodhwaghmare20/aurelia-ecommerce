import crypto from 'node:crypto';
import type { Request } from 'express';
import mongoose from 'mongoose';
import type { AuthorizedSubject } from '../../../authorization/types/authorization.types';
import { recordSecurityAuditEvent } from '../../../authorization/utils/authorization.utils';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { UserModel } from '../../../modules/users/models/user.model';
import {
  INSPECTION_MAX_EVIDENCE_IMAGES,
  RETURN_MAX_EVIDENCE_IMAGES,
  validatePrivateAttachmentBuffer,
} from '../../../storage/image-upload.util';
import { localStorageProvider } from '../../../storage/local-storage.provider';
import { ApiError } from '../../../utils/api-error.util';
import { buildPaginationMeta } from '../../../utils/pagination.util';
import { notificationService } from '../../notifications/services/notification.service';
import { notificationDispatcherService } from '../../notifications/services/notification-dispatcher.service';
import { OrderModel } from '../../orders/models/order.model';
import { orderInventoryService } from '../../orders/services/order-inventory.service';
import { executeWithOptionalTransaction } from '../../orders/utils/transaction.util';
import type { UploadedAttachmentInput } from '../../support/services/support.service';
import {
  mapReturnRequestToAdminDto,
  mapReturnRequestToCustomerDto,
  ReturnRequestModel,
  type IReturnAttachmentSubdoc,
  type IReturnRequestDocument,
} from '../models/return-request.model';
import {
  canTransitionReturnStatus,
  RETURN_ACTIVE_QUOTA_STATUSES,
  type AdminReturnsListResponseDto,
  type CustomerReturnsListResponseDto,
  type ReturnItemCondition,
  type ReturnRequestAdminDto,
  type ReturnRequestCustomerDto,
  type ReturnRequestedResolution,
  type ReturnStatus,
} from '../types/return.types';
import {
  computeOrderItemNetPaidPaise,
  computeProportionalRefundForItemUnits,
  returnEligibilityService,
} from './return-eligibility.service';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function generateReturnNumber(): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randomPart = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `RET-${datePart}-${randomPart}`;
}

export class ReturnService {
  private async saveEvidenceImages(
    files: readonly UploadedAttachmentInput[],
    bucket: 'returns' | 'inspections',
    maxFiles: number,
    uploaderId: string,
  ): Promise<IReturnAttachmentSubdoc[]> {
    if (files.length === 0) {
      return [];
    }
    if (files.length > maxFiles) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `At most ${maxFiles} evidence images are permitted per request.`,
      );
    }

    const storedKeys: string[] = [];
    const subdocs: IReturnAttachmentSubdoc[] = [];
    try {
      for (const file of files) {
        const validated = validatePrivateAttachmentBuffer({
          originalName: file.originalname,
          declaredMimeType: file.mimetype,
          buffer: file.buffer,
          allowPdf: false,
          label: bucket === 'returns' ? 'Return evidence image' : 'Inspection evidence image',
        });
        const stored = await localStorageProvider.savePrivateAttachment({
          bucket,
          buffer: validated.buffer,
          extension: validated.extension,
          mimeType: validated.mimeType,
        });
        storedKeys.push(stored.storageKey);
        subdocs.push({
          _id: new mongoose.Types.ObjectId(),
          fileName: (file.originalname || `evidence${validated.extension}`).slice(0, 180),
          storageKey: stored.storageKey,
          mimeType: stored.mimeType,
          sizeBytes: stored.sizeBytes,
          uploadedBy: new mongoose.Types.ObjectId(uploaderId),
          createdAt: new Date(),
        });
      }
      return subdocs;
    } catch (err) {
      for (const key of storedKeys) {
        await localStorageProvider.deletePrivateAttachment(key).catch(() => undefined);
      }
      throw err;
    }
  }

  private async findReturnByIdentifier(identifier: string): Promise<IReturnRequestDocument | null> {
    const trimmed = identifier.trim();
    if (!trimmed) {
      return null;
    }
    if (mongoose.isValidObjectId(trimmed)) {
      return ReturnRequestModel.findById(trimmed).exec();
    }
    return ReturnRequestModel.findOne({ returnNumber: trimmed.toUpperCase() }).exec();
  }

  private async hydrateAdminReturn(doc: IReturnRequestDocument): Promise<ReturnRequestAdminDto> {
    const customerDoc = await UserModel.findById(doc.customer)
      .select('firstName lastName email')
      .lean();
    const customerName = customerDoc
      ? `${customerDoc.firstName} ${customerDoc.lastName}`.trim() || customerDoc.email
      : 'Customer';
    return mapReturnRequestToAdminDto({
      doc,
      customerName,
      customerEmail: customerDoc?.email ?? '',
    });
  }

  public async createCustomerReturn(
    actor: AuthorizedSubject,
    input: {
      readonly orderIdentifier: string;
      readonly items: ReadonlyArray<{ readonly orderItemId: string; readonly quantity: number }>;
      readonly reasonCode: string;
      readonly detailedExplanation: string;
      readonly productCondition: ReturnItemCondition;
      readonly requestedResolution: ReturnRequestedResolution;
      readonly files: readonly UploadedAttachmentInput[];
    },
    req: Request,
  ): Promise<ReturnRequestCustomerDto> {
    const trimmedOrderIdent = input.orderIdentifier.trim();
    const orderLookupFilter = mongoose.isValidObjectId(trimmedOrderIdent)
      ? {
          _id: new mongoose.Types.ObjectId(trimmedOrderIdent),
          user: new mongoose.Types.ObjectId(actor.id),
        }
      : {
          orderNumber: trimmedOrderIdent.toUpperCase(),
          user: new mongoose.Types.ObjectId(actor.id),
        };
    const orderStub = await OrderModel.findOne(orderLookupFilter).select('_id orderNumber').lean();
    if (!orderStub) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Order not found for your account');
    }

    // Acquire atomic per-order lease to serialize concurrent return creation on standalone MongoDB
    let acquiredLock = false;
    for (let attempt = 0; attempt < 25; attempt += 1) {
      const staleThreshold = new Date(Date.now() - 15_000);
      const locked = await OrderModel.findOneAndUpdate(
        {
          _id: orderStub._id,
          $or: [
            { returnLockAt: null },
            { returnLockAt: { $exists: false } },
            { returnLockAt: { $lte: staleThreshold } },
          ],
        },
        { $set: { returnLockAt: new Date() } },
        { returnDocument: 'after' },
      )
        .select('_id')
        .lean();
      if (locked) {
        acquiredLock = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    if (!acquiredLock) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        'Another return request for this order is currently being processed. Please retry.',
      );
    }

    let created: IReturnRequestDocument;
    try {
      const eligibility = await returnEligibilityService.evaluateOrderEligibility(
        actor.id,
        orderStub._id.toString(),
      );

      if (!eligibility.eligible) {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          eligibility.blockingReason ?? 'This order is not eligible for return.',
        );
      }

      const order = await OrderModel.findById(eligibility.orderId).exec();
      if (!order) {
        throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Order not found');
      }

      // Deduplicate requested items by orderItemId
      const qtyByOrderItemId = new Map<string, number>();
      for (const reqItem of input.items) {
        qtyByOrderItemId.set(
          reqItem.orderItemId,
          (qtyByOrderItemId.get(reqItem.orderItemId) ?? 0) + reqItem.quantity,
        );
      }

      const policy = eligibility.policy;
      const isPartialOrderReturn =
        qtyByOrderItemId.size < order.items.length ||
        order.items.some((oi) => (qtyByOrderItemId.get(oi._id.toString()) ?? 0) < oi.quantity);

      if (isPartialOrderReturn && !policy.allowPartialReturns) {
        throw new ApiError(
          HTTP_STATUS.BAD_REQUEST,
          'Partial item returns are not permitted under the applicable return policy.',
        );
      }

      const matchedReason = eligibility.allowedReasons.find((r) => r.code === input.reasonCode);
      const reasonLabel = matchedReason ? matchedReason.label : input.reasonCode;
      if (matchedReason?.requiresEvidence && input.files.length === 0) {
        throw new ApiError(
          HTTP_STATUS.BAD_REQUEST,
          `Supporting evidence image(s) are required for reason "${matchedReason.label}".`,
        );
      }

      let primaryPolicySnapshot = policy;
      const builtItems: IReturnRequestDocument['items'] = [];
      let totalEstimatedRefundPaise = 0;

      for (const [orderItemId, requestedQty] of qtyByOrderItemId.entries()) {
        const eligItem = eligibility.items.find((i) => i.orderItemId === orderItemId);
        const orderItem = order.items.find((i) => i._id.toString() === orderItemId);
        if (!eligItem || !orderItem) {
          throw new ApiError(
            HTTP_STATUS.BAD_REQUEST,
            `Order item "${orderItemId}" does not belong to order ${order.orderNumber}.`,
          );
        }
        if (!eligItem.eligible) {
          throw new ApiError(
            HTTP_STATUS.CONFLICT,
            eligItem.ineligibilityReason ??
              `Item "${orderItem.productName}" is not eligible for return.`,
          );
        }
        if (
          input.productCondition === 'opened_unused' &&
          !eligItem.applicablePolicy.allowOpenedProducts
        ) {
          throw new ApiError(
            HTTP_STATUS.BAD_REQUEST,
            `Opened items cannot be returned for "${orderItem.productName}" under the applicable return policy.`,
          );
        }
        if (requestedQty > eligItem.remainingEligibleQuantity) {
          throw new ApiError(
            HTTP_STATUS.CONFLICT,
            `Requested quantity (${requestedQty}) exceeds remaining eligible quantity (${eligItem.remainingEligibleQuantity}) for "${orderItem.productName}".`,
          );
        }

        primaryPolicySnapshot = eligItem.applicablePolicy;
        const lineNetPaidPaise = computeOrderItemNetPaidPaise(order, orderItemId);
        const itemRefundPaise = computeProportionalRefundForItemUnits({
          lineNetPaidPaise,
          orderedQuantity: orderItem.quantity,
          alreadyClaimedQuantity: eligItem.alreadyRequestedOrReturnedQuantity,
          targetQuantity: requestedQty,
          restockingFeePercentage:
            eligItem.applicablePolicy.refundMethodRules.restockingFeePercentage,
        });

        totalEstimatedRefundPaise += itemRefundPaise;
        builtItems.push({
          orderItemId: orderItem._id,
          product: orderItem.product,
          productName: orderItem.productName,
          productSlug: orderItem.productSlug,
          sku: orderItem.sku,
          variantId: orderItem.variantId ?? null,
          productImage: orderItem.productImage ?? '',
          selectedVariant: { ...(orderItem.selectedVariant ?? {}) },
          orderedQuantity: orderItem.quantity,
          requestedQuantity: requestedQty,
          refundableAmountPaise: itemRefundPaise,
        });
      }

      const evidenceAttachments = await this.saveEvidenceImages(
        input.files,
        'returns',
        RETURN_MAX_EVIDENCE_IMAGES,
        actor.id,
      );

      created = await executeWithOptionalTransaction(async (txSession) => {
        const returnDoc = await new ReturnRequestModel({
          returnNumber: generateReturnNumber(),
          customer: new mongoose.Types.ObjectId(actor.id),
          order: order._id,
          orderNumber: order.orderNumber,
          items: builtItems,
          reasonCode: input.reasonCode,
          reasonLabel,
          detailedExplanation: input.detailedExplanation,
          productCondition: input.productCondition,
          requestedResolution: input.requestedResolution,
          evidenceAttachments,
          status: 'requested',
          policySnapshot: primaryPolicySnapshot,
          estimatedRefundPaise: totalEstimatedRefundPaise,
          statusHistory: [
            {
              previousStatus: null,
              newStatus: 'requested',
              changedBy: new mongoose.Types.ObjectId(actor.id),
              changedByRole: 'customer',
              reason: `Return requested (${reasonLabel})`,
              note: input.detailedExplanation.slice(0, 500),
              occurredAt: new Date(),
            },
          ],
        }).save({ session: txSession ?? undefined });

        // Post-insert concurrent quota verification against sum of all active returns for this order
        const allActiveReturns = await ReturnRequestModel.find({
          order: order._id,
          status: { $in: [...RETURN_ACTIVE_QUOTA_STATUSES] },
        })
          .session(txSession ?? null)
          .select('items')
          .lean();

        const summedQtyByItem = new Map<string, number>();
        for (const ret of allActiveReturns) {
          for (const rItem of ret.items ?? []) {
            const key = rItem.orderItemId.toString();
            summedQtyByItem.set(key, (summedQtyByItem.get(key) ?? 0) + rItem.requestedQuantity);
          }
        }

        for (const item of builtItems) {
          const key = item.orderItemId.toString();
          const totalClaimed = summedQtyByItem.get(key) ?? 0;
          if (totalClaimed > item.orderedQuantity) {
            if (!txSession) {
              await ReturnRequestModel.deleteOne({ _id: returnDoc._id })
                .exec()
                .catch(() => undefined);
            }
            throw new ApiError(
              HTTP_STATUS.CONFLICT,
              `Concurrent return request exceeded returnable quantity for SKU ${item.sku}.`,
            );
          }
        }

        if (order.fulfillmentStatus === 'delivered') {
          await OrderModel.updateOne(
            { _id: order._id, fulfillmentStatus: 'delivered' },
            { $set: { fulfillmentStatus: 'return_requested' } },
            { session: txSession ?? undefined },
          ).exec();
        }

        return returnDoc;
      });
    } finally {
      await OrderModel.updateOne({ _id: orderStub._id }, { $set: { returnLockAt: null } })
        .exec()
        .catch(() => undefined);
    }

    await Promise.all([
      notificationService.emitInAppNotification({
        userId: actor.id,
        eventType: 'return_request_submitted',
        title: `Return request ${created.returnNumber} submitted`,
        message: `Your return request for order ${orderStub.orderNumber} is pending review.`,
        entityType: 'return_request',
        entityId: created._id.toString(),
        actionUrl: `/account/returns/${created._id.toString()}`,
      }),
      notificationDispatcherService.publishUserNotificationSafely({
        eventKey: 'return.requested',
        userId: actor.id,
        aggregateType: 'return_request',
        aggregateId: created._id.toString(),
        idempotencyKey: `return.requested:${created._id.toString()}`,
        vars: { returnNumber: created.returnNumber },
        actionUrl: `/account/returns/${created._id.toString()}`,
        skipInApp: true,
      }),
      notificationDispatcherService.publishAdminAlertSafely({
        eventKey: 'return.requested',
        requiredPermission: 'returns:review',
        aggregateType: 'return_request',
        aggregateId: created._id.toString(),
        idempotencyKey: `admin.return.requested:${created._id.toString()}`,
        vars: { returnNumber: created.returnNumber },
        title: `New return request ${created.returnNumber}`,
        message: `Customer submitted return ${created.returnNumber} for order ${orderStub.orderNumber}.`,
        actionUrl: `/admin/returns/${created._id.toString()}`,
      }),
      recordSecurityAuditEvent(req, {
        eventType: 'return_request_created',
        actorUserId: actor.id,
        action: 'customer_create_return_request',
        targetResource: `return:${created._id.toString()}`,
        outcome: 'success',
        reason: `Created ${created.returnNumber} for order ${orderStub.orderNumber}`,
      }),
    ]);

    return mapReturnRequestToCustomerDto(created);
  }

  public async listCustomerReturns(
    customerId: string,
    query: {
      readonly page: number;
      readonly limit: number;
      readonly status?: ReturnStatus;
      readonly search?: string;
    },
  ): Promise<CustomerReturnsListResponseDto> {
    const filter: Record<string, unknown> = {
      customer: new mongoose.Types.ObjectId(customerId),
    };
    if (query.status) filter['status'] = query.status;
    if (query.search) {
      const rx = new RegExp(escapeRegex(query.search), 'i');
      filter['$or'] = [{ returnNumber: rx }, { orderNumber: rx }];
    }

    const skip = (query.page - 1) * query.limit;
    const [docs, totalItems] = await Promise.all([
      ReturnRequestModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(query.limit).exec(),
      ReturnRequestModel.countDocuments(filter).exec(),
    ]);

    return {
      returns: docs.map(mapReturnRequestToCustomerDto),
      pagination: buildPaginationMeta(query.page, query.limit, totalItems),
    };
  }

  public async getCustomerReturnDetail(
    actor: AuthorizedSubject,
    returnIdentifier: string,
  ): Promise<ReturnRequestCustomerDto> {
    const doc = await this.findReturnByIdentifier(returnIdentifier);
    if (!doc || doc.customer.toString() !== actor.id) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Return request not found');
    }
    return mapReturnRequestToCustomerDto(doc);
  }

  public async cancelCustomerReturn(
    actor: AuthorizedSubject,
    returnIdentifier: string,
    reason: string,
    req: Request,
  ): Promise<ReturnRequestCustomerDto> {
    const doc = await this.findReturnByIdentifier(returnIdentifier);
    if (!doc || doc.customer.toString() !== actor.id) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Return request not found');
    }
    if (!canTransitionReturnStatus(doc.status, 'cancelled')) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        `Return request in "${doc.status}" status can no longer be cancelled.`,
      );
    }

    const prev = doc.status;
    doc.status = 'cancelled';
    doc.statusHistory.push({
      previousStatus: prev,
      newStatus: 'cancelled',
      changedBy: new mongoose.Types.ObjectId(actor.id),
      changedByRole: 'customer',
      reason: reason.trim() || 'Cancelled by customer',
      note: null,
      occurredAt: new Date(),
    });
    await doc.save();

    await recordSecurityAuditEvent(req, {
      eventType: 'return_request_cancelled',
      actorUserId: actor.id,
      action: 'customer_cancel_return_request',
      targetResource: `return:${doc._id.toString()}`,
      outcome: 'success',
      reason: `Customer cancelled ${doc.returnNumber}`,
    });

    return mapReturnRequestToCustomerDto(doc);
  }

  // Admin & Support Operations
  public async listAdminReturns(query: {
    readonly page: number;
    readonly limit: number;
    readonly status?: ReturnStatus;
    readonly search?: string;
  }): Promise<AdminReturnsListResponseDto> {
    const filter: Record<string, unknown> = {};
    if (query.status) filter['status'] = query.status;
    if (query.search) {
      const rx = new RegExp(escapeRegex(query.search), 'i');
      const matchingUsers = await UserModel.find({
        $or: [{ email: rx }, { firstName: rx }, { lastName: rx }],
      })
        .select('_id')
        .limit(50)
        .lean();
      filter['$or'] = [
        { returnNumber: rx },
        { orderNumber: rx },
        ...(matchingUsers.length > 0
          ? [{ customer: { $in: matchingUsers.map((u) => u._id) } }]
          : []),
      ];
    }

    const skip = (query.page - 1) * query.limit;
    const [
      docs,
      totalItems,
      totalReturns,
      requestedCount,
      underReviewCount,
      approvedCount,
      awaitingReceiptCount,
      inspectionPendingCount,
      refundProcessingCount,
      completedCount,
    ] = await Promise.all([
      ReturnRequestModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(query.limit).exec(),
      ReturnRequestModel.countDocuments(filter).exec(),
      ReturnRequestModel.countDocuments({}).exec(),
      ReturnRequestModel.countDocuments({ status: 'requested' }).exec(),
      ReturnRequestModel.countDocuments({ status: 'under_review' }).exec(),
      ReturnRequestModel.countDocuments({ status: 'approved' }).exec(),
      ReturnRequestModel.countDocuments({
        status: { $in: ['pickup_scheduled', 'in_transit'] },
      }).exec(),
      ReturnRequestModel.countDocuments({
        status: { $in: ['received', 'inspection_pending'] },
      }).exec(),
      ReturnRequestModel.countDocuments({ status: 'refund_processing' }).exec(),
      ReturnRequestModel.countDocuments({ status: { $in: ['refunded', 'completed'] } }).exec(),
    ]);

    const returns = await Promise.all(docs.map((d) => this.hydrateAdminReturn(d)));
    return {
      returns,
      pagination: buildPaginationMeta(query.page, query.limit, totalItems),
      summary: {
        totalReturns,
        requestedCount,
        underReviewCount,
        approvedCount,
        awaitingReceiptCount,
        inspectionPendingCount,
        refundProcessingCount,
        completedCount,
      },
    };
  }

  public async getAdminReturnDetail(returnIdentifier: string): Promise<ReturnRequestAdminDto> {
    const doc = await this.findReturnByIdentifier(returnIdentifier);
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Return request not found');
    }
    return this.hydrateAdminReturn(doc);
  }

  public async approveReturn(
    returnIdentifier: string,
    notes: string | null,
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<ReturnRequestAdminDto> {
    const doc = await this.findReturnByIdentifier(returnIdentifier);
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Return request not found');
    }
    if (!canTransitionReturnStatus(doc.status, 'approved')) {
      throw new ApiError(HTTP_STATUS.CONFLICT, `Cannot approve return in "${doc.status}" status.`);
    }

    const prev = doc.status;
    doc.status = 'approved';
    doc.adminDecision = {
      decision: 'approved',
      decidedBy: new mongoose.Types.ObjectId(actor.id),
      decidedAt: new Date(),
      rejectionReason: null,
      notes,
    };
    doc.statusHistory.push({
      previousStatus: prev,
      newStatus: 'approved',
      changedBy: new mongoose.Types.ObjectId(actor.id),
      changedByRole: actor.roles[0] ?? 'admin',
      reason: 'Return request approved',
      note: notes,
      occurredAt: new Date(),
    });
    await doc.save();

    await Promise.all([
      notificationService.emitInAppNotification({
        userId: doc.customer.toString(),
        eventType: 'return_approved',
        title: `Return ${doc.returnNumber} approved`,
        message: `Your return request for order ${doc.orderNumber} has been approved.`,
        entityType: 'return_request',
        entityId: doc._id.toString(),
        actionUrl: `/account/returns/${doc._id.toString()}`,
      }),
      notificationDispatcherService.publishUserNotificationSafely({
        eventKey: 'return.approved',
        userId: doc.customer.toString(),
        aggregateType: 'return_request',
        aggregateId: doc._id.toString(),
        idempotencyKey: `return.approved:${doc._id.toString()}`,
        vars: { returnNumber: doc.returnNumber },
        actionUrl: `/account/returns/${doc._id.toString()}`,
        skipInApp: true,
      }),
      recordSecurityAuditEvent(req, {
        eventType: 'return_request_approved',
        actorUserId: actor.id,
        action: 'admin_approve_return',
        targetResource: `return:${doc._id.toString()}`,
        outcome: 'success',
        reason: `Approved ${doc.returnNumber}`,
      }),
    ]);

    return this.hydrateAdminReturn(doc);
  }

  public async rejectReturn(
    returnIdentifier: string,
    input: { readonly rejectionReason: string; readonly notes: string | null },
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<ReturnRequestAdminDto> {
    const doc = await this.findReturnByIdentifier(returnIdentifier);
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Return request not found');
    }
    if (!canTransitionReturnStatus(doc.status, 'rejected')) {
      throw new ApiError(HTTP_STATUS.CONFLICT, `Cannot reject return in "${doc.status}" status.`);
    }

    const prev = doc.status;
    doc.status = 'rejected';
    doc.adminDecision = {
      decision: 'rejected',
      decidedBy: new mongoose.Types.ObjectId(actor.id),
      decidedAt: new Date(),
      rejectionReason: input.rejectionReason,
      notes: input.notes,
    };
    doc.statusHistory.push({
      previousStatus: prev,
      newStatus: 'rejected',
      changedBy: new mongoose.Types.ObjectId(actor.id),
      changedByRole: actor.roles[0] ?? 'admin',
      reason: `Rejected: ${input.rejectionReason}`,
      note: input.notes,
      occurredAt: new Date(),
    });
    await doc.save();

    await Promise.all([
      notificationService.emitInAppNotification({
        userId: doc.customer.toString(),
        eventType: 'return_rejected',
        title: `Return ${doc.returnNumber} declined`,
        message: input.rejectionReason,
        entityType: 'return_request',
        entityId: doc._id.toString(),
        actionUrl: `/account/returns/${doc._id.toString()}`,
      }),
      notificationDispatcherService.publishUserNotificationSafely({
        eventKey: 'return.rejected',
        userId: doc.customer.toString(),
        aggregateType: 'return_request',
        aggregateId: doc._id.toString(),
        idempotencyKey: `return.rejected:${doc._id.toString()}`,
        vars: { returnNumber: doc.returnNumber, reason: input.rejectionReason },
        actionUrl: `/account/returns/${doc._id.toString()}`,
        skipInApp: true,
      }),
      recordSecurityAuditEvent(req, {
        eventType: 'return_request_rejected',
        actorUserId: actor.id,
        action: 'admin_reject_return',
        targetResource: `return:${doc._id.toString()}`,
        outcome: 'success',
        reason: `Rejected ${doc.returnNumber}: ${input.rejectionReason}`,
      }),
    ]);

    return this.hydrateAdminReturn(doc);
  }

  public async updateReturnStatus(
    returnIdentifier: string,
    input: {
      readonly status: ReturnStatus;
      readonly reason: string;
      readonly note: string | null;
      readonly pickupCarrierName: string | null;
      readonly pickupTrackingNumber: string | null;
      readonly pickupScheduledAt: Date | null;
      readonly returnShipmentReference: string | null;
    },
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<ReturnRequestAdminDto> {
    const doc = await this.findReturnByIdentifier(returnIdentifier);
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Return request not found');
    }
    if (!canTransitionReturnStatus(doc.status, input.status)) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        `Invalid return status transition from "${doc.status}" to "${input.status}".`,
      );
    }

    const prev = doc.status;
    doc.status = input.status;
    if (
      input.pickupCarrierName ||
      input.pickupTrackingNumber ||
      input.pickupScheduledAt ||
      input.returnShipmentReference
    ) {
      doc.pickupDetails = {
        carrierName: input.pickupCarrierName ?? doc.pickupDetails?.carrierName ?? null,
        trackingNumber: input.pickupTrackingNumber ?? doc.pickupDetails?.trackingNumber ?? null,
        scheduledAt: input.pickupScheduledAt ?? doc.pickupDetails?.scheduledAt ?? null,
        note: input.note ?? doc.pickupDetails?.note ?? null,
      };
      if (input.returnShipmentReference) {
        doc.returnShipmentReference = input.returnShipmentReference;
      }
    }

    doc.statusHistory.push({
      previousStatus: prev,
      newStatus: input.status,
      changedBy: new mongoose.Types.ObjectId(actor.id),
      changedByRole: actor.roles[0] ?? 'admin',
      reason: input.reason,
      note: input.note,
      occurredAt: new Date(),
    });
    await doc.save();

    await recordSecurityAuditEvent(req, {
      eventType: 'return_request_status_updated',
      actorUserId: actor.id,
      action: 'admin_update_return_status',
      targetResource: `return:${doc._id.toString()}`,
      outcome: 'success',
      reason: `${doc.returnNumber}: ${prev} -> ${input.status}`,
    });

    return this.hydrateAdminReturn(doc);
  }

  public async recordInspection(
    returnIdentifier: string,
    input: {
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
      readonly files: readonly UploadedAttachmentInput[];
    },
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<ReturnRequestAdminDto> {
    const doc = await this.findReturnByIdentifier(returnIdentifier);
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Return request not found');
    }

    const targetStatus: ReturnStatus =
      input.overallResult === 'failed' ? 'inspection_failed' : 'inspection_passed';
    if (!canTransitionReturnStatus(doc.status, targetStatus)) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        `Return in "${doc.status}" status must be received or inspection_pending before recording inspection.`,
      );
    }

    const inspectorUser = await UserModel.findById(actor.id)
      .select('firstName lastName email')
      .lean();
    const inspectorName = inspectorUser
      ? `${inspectorUser.firstName} ${inspectorUser.lastName}`.trim() || inspectorUser.email
      : 'Inspection Staff';

    const evidenceAttachments = await this.saveEvidenceImages(
      input.files,
      'inspections',
      INSPECTION_MAX_EVIDENCE_IMAGES,
      actor.id,
    );

    const validatedItemResults = input.itemResults.map((res) => {
      const retItem = doc.items.find((i) => i.orderItemId.toString() === res.orderItemId);
      if (!retItem) {
        throw new ApiError(
          HTTP_STATUS.BAD_REQUEST,
          `Order item "${res.orderItemId}" is not part of return ${doc.returnNumber}.`,
        );
      }
      if (res.quantityReceived > retItem.requestedQuantity) {
        throw new ApiError(
          HTTP_STATUS.BAD_REQUEST,
          `Received quantity (${res.quantityReceived}) cannot exceed requested return quantity (${retItem.requestedQuantity}) for SKU ${retItem.sku}.`,
        );
      }
      return {
        orderItemId: retItem.orderItemId,
        productId: retItem.product.toString(),
        variantId: retItem.variantId ?? null,
        sku: retItem.sku,
        quantityReceived: res.quantityReceived,
        condition: res.condition,
        passed: res.passed,
        restockable: res.restockable,
        restockQuantity: res.restockQuantity,
        notes: res.notes,
      };
    });

    await executeWithOptionalTransaction(async (txSession) => {
      const movements = await orderInventoryService.restoreReturnStock(
        {
          orderId: doc.order.toString(),
          orderNumber: doc.orderNumber,
          returnRequestId: doc._id.toString(),
          actorId: actor.id,
          items: validatedItemResults.map((v) => ({
            productId: v.productId,
            variantId: v.variantId,
            sku: v.sku,
            quantityReceived: v.quantityReceived,
            restockQuantity: v.restockQuantity,
            restockable: v.restockable,
            condition: v.condition,
          })),
        },
        txSession,
      );

      // Recalculate estimatedRefundPaise strictly based on passed quantities received
      if (input.overallResult === 'partial') {
        const order = await OrderModel.findById(doc.order)
          .session(txSession ?? null)
          .exec();
        if (order) {
          let recalculatedPaise = 0;
          for (const itemResult of validatedItemResults) {
            if (!itemResult.passed || itemResult.quantityReceived <= 0) continue;
            const retItem = doc.items.find(
              (i) => i.orderItemId.toString() === itemResult.orderItemId.toString(),
            );
            if (!retItem) continue;
            const lineNet = computeOrderItemNetPaidPaise(order, itemResult.orderItemId.toString());
            const slice = computeProportionalRefundForItemUnits({
              lineNetPaidPaise: lineNet,
              orderedQuantity: retItem.orderedQuantity,
              alreadyClaimedQuantity: 0,
              targetQuantity: itemResult.quantityReceived,
              restockingFeePercentage: doc.policySnapshot.refundMethodRules.restockingFeePercentage,
            });
            retItem.refundableAmountPaise = slice;
            recalculatedPaise += slice;
          }
          doc.estimatedRefundPaise = recalculatedPaise;
        }
      } else if (input.overallResult === 'failed') {
        doc.estimatedRefundPaise = 0;
      }

      const prev = doc.status;
      doc.status = targetStatus;
      doc.inspection = {
        inspectedBy: new mongoose.Types.ObjectId(actor.id),
        inspectedByName: inspectorName,
        inspectedAt: new Date(),
        overallResult: input.overallResult,
        notes: input.notes,
        itemResults: validatedItemResults.map((v) => ({
          orderItemId: v.orderItemId,
          sku: v.sku,
          quantityReceived: v.quantityReceived,
          condition: v.condition,
          passed: v.passed,
          restockable: v.restockable,
          restockQuantity: v.restockQuantity,
          notes: v.notes,
        })),
        evidenceAttachments,
        inventoryRestocked: movements.some((m) => m.restocked),
        inventoryMovementIds: movements.map((m) => new mongoose.Types.ObjectId(m.movementId)),
      };
      doc.statusHistory.push({
        previousStatus: prev,
        newStatus: targetStatus,
        changedBy: new mongoose.Types.ObjectId(actor.id),
        changedByRole: actor.roles[0] ?? 'admin',
        reason: `Inspection ${input.overallResult}`,
        note: input.notes || null,
        occurredAt: new Date(),
      });
      await doc.save({ session: txSession ?? undefined });
    });

    await Promise.all([
      notificationService.emitInAppNotification({
        userId: doc.customer.toString(),
        eventType: 'return_inspection_completed',
        title: `Return ${doc.returnNumber} inspection ${input.overallResult}`,
        message:
          input.overallResult === 'failed'
            ? `Inspection did not pass: ${input.notes || 'Please check details.'}`
            : 'Inspection passed. Your return is eligible for refund settlement.',
        entityType: 'return_request',
        entityId: doc._id.toString(),
        actionUrl: `/account/returns/${doc._id.toString()}`,
      }),
      notificationDispatcherService.publishUserNotificationSafely({
        eventKey: 'return.inspection_completed',
        userId: doc.customer.toString(),
        aggregateType: 'return_request',
        aggregateId: doc._id.toString(),
        idempotencyKey: `return.inspection:${doc._id.toString()}:${input.overallResult}`,
        vars: { returnNumber: doc.returnNumber, inspectionResult: input.overallResult },
        actionUrl: `/account/returns/${doc._id.toString()}`,
        skipInApp: true,
      }),
      recordSecurityAuditEvent(req, {
        eventType: 'return_inspection_recorded',
        actorUserId: actor.id,
        action: 'admin_record_return_inspection',
        targetResource: `return:${doc._id.toString()}`,
        outcome: 'success',
        reason: `Inspection ${input.overallResult} on ${doc.returnNumber}`,
      }),
    ]);

    return this.hydrateAdminReturn(doc);
  }

  public async addInternalNote(
    returnIdentifier: string,
    note: string,
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<ReturnRequestAdminDto> {
    const doc = await this.findReturnByIdentifier(returnIdentifier);
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Return request not found');
    }
    const authorUser = await UserModel.findById(actor.id).select('firstName lastName email').lean();
    const authorName = authorUser
      ? `${authorUser.firstName} ${authorUser.lastName}`.trim() || authorUser.email
      : 'Staff';

    doc.internalNotes.push({
      _id: new mongoose.Types.ObjectId(),
      author: new mongoose.Types.ObjectId(actor.id),
      authorName,
      note: note.trim(),
      createdAt: new Date(),
    });
    await doc.save();

    await recordSecurityAuditEvent(req, {
      eventType: 'return_request_status_updated',
      actorUserId: actor.id,
      action: 'admin_add_return_internal_note',
      targetResource: `return:${doc._id.toString()}`,
      outcome: 'success',
      reason: `Internal note added on ${doc.returnNumber}`,
    });

    return this.hydrateAdminReturn(doc);
  }

  public async getAttachmentDownload(input: {
    readonly returnIdentifier: string;
    readonly attachmentId: string;
    readonly actor: AuthorizedSubject;
    readonly isAdminContext: boolean;
    readonly exp?: string;
    readonly sig?: string;
  }): Promise<{ readonly buffer: Buffer; readonly mimeType: string; readonly fileName: string }> {
    const doc = await this.findReturnByIdentifier(input.returnIdentifier);
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Return request not found');
    }
    if (!input.isAdminContext && doc.customer.toString() !== input.actor.id) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Attachment not found');
    }

    const allAttachments: IReturnAttachmentSubdoc[] = [
      ...(doc.evidenceAttachments ?? []),
      ...(doc.inspection?.evidenceAttachments ?? []),
    ];
    const matched = allAttachments.find((a) => a._id.toString() === input.attachmentId);
    if (!matched) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Attachment not found');
    }

    if (input.exp !== undefined || input.sig !== undefined) {
      const valid = localStorageProvider.verifyPrivateAttachmentSignature({
        storageKey: matched.storageKey,
        resourceId: doc._id.toString(),
        exp: input.exp ?? '',
        sig: input.sig ?? '',
      });
      if (!valid) {
        throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Attachment link is invalid or expired');
      }
    }

    const buffer = await localStorageProvider.readPrivateAttachment(matched.storageKey);
    return {
      buffer,
      mimeType: matched.mimeType,
      fileName: matched.fileName,
    };
  }
}

export const returnService = new ReturnService();
