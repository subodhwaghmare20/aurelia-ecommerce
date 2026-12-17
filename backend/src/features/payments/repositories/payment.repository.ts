import mongoose from 'mongoose';
import { PaymentEventModel, type IPaymentEventDocument } from '../models/payment-event.model';
import { PaymentModel, type IPaymentDocument } from '../models/payment.model';
import type { PaymentEventProcessingStatus, PaymentProviderName } from '../types/payment.types';

export class PaymentRepository {
  public async createPayment(payload: Record<string, unknown>): Promise<IPaymentDocument> {
    return PaymentModel.create(payload);
  }

  public async findById(paymentId: string): Promise<IPaymentDocument | null> {
    if (!mongoose.isValidObjectId(paymentId)) {
      return null;
    }
    return PaymentModel.findById(paymentId).exec();
  }

  public async findOwnedById(userId: string, paymentId: string): Promise<IPaymentDocument | null> {
    if (!mongoose.isValidObjectId(userId) || !mongoose.isValidObjectId(paymentId)) {
      return null;
    }
    return PaymentModel.findOne({
      _id: new mongoose.Types.ObjectId(paymentId),
      user: new mongoose.Types.ObjectId(userId),
    }).exec();
  }

  public async findByProviderOrderId(providerOrderId: string): Promise<IPaymentDocument | null> {
    return PaymentModel.findOne({ providerOrderId }).exec();
  }

  public async findCapturedForSession(checkoutSessionId: string): Promise<IPaymentDocument | null> {
    return PaymentModel.findOne({
      checkoutSession: new mongoose.Types.ObjectId(checkoutSessionId),
      status: { $in: ['captured', 'partially_refunded', 'refunded'] },
    }).exec();
  }

  public async findActivePendingForSession(
    userId: string,
    checkoutSessionId: string,
    amountMinor: number,
    currency: string,
  ): Promise<IPaymentDocument | null> {
    return PaymentModel.findOne({
      user: new mongoose.Types.ObjectId(userId),
      checkoutSession: new mongoose.Types.ObjectId(checkoutSessionId),
      amountMinor,
      currency,
      status: { $in: ['created', 'pending'] },
    })
      .sort({ createdAt: -1 })
      .exec();
  }

  public async savePayment(doc: IPaymentDocument): Promise<IPaymentDocument> {
    return doc.save();
  }

  public async listPaginatedByUser(
    userId: string,
    page: number,
    limit: number,
  ): Promise<{ readonly items: IPaymentDocument[]; readonly totalItems: number }> {
    const filter = { user: new mongoose.Types.ObjectId(userId) };
    const skip = (page - 1) * limit;
    const [items, totalItems] = await Promise.all([
      PaymentModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).exec(),
      PaymentModel.countDocuments(filter).exec(),
    ]);
    return { items, totalItems };
  }

  public async recordEvent(input: {
    readonly paymentId: string | null;
    readonly provider: PaymentProviderName;
    readonly providerEventId?: string | null;
    readonly eventType: string;
    readonly processingStatus: PaymentEventProcessingStatus;
    readonly errorMessage?: string | null;
    readonly safePayloadMetadata?: Record<string, unknown>;
  }): Promise<IPaymentEventDocument> {
    return PaymentEventModel.create({
      payment: input.paymentId ? new mongoose.Types.ObjectId(input.paymentId) : null,
      provider: input.provider,
      providerEventId: input.providerEventId ?? null,
      eventType: input.eventType,
      receivedAt: new Date(),
      processedAt:
        input.processingStatus === 'processed' || input.processingStatus === 'ignored_duplicate'
          ? new Date()
          : null,
      processingStatus: input.processingStatus,
      errorMessage: input.errorMessage ?? null,
      safePayloadMetadata: input.safePayloadMetadata ?? {},
    });
  }

  public async findEventByProviderEventId(
    providerEventId: string,
  ): Promise<IPaymentEventDocument | null> {
    return PaymentEventModel.findOne({ providerEventId }).exec();
  }

  public async saveEvent(doc: IPaymentEventDocument): Promise<IPaymentEventDocument> {
    return doc.save();
  }
}
