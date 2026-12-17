import mongoose from 'mongoose';
import {
  CheckoutSessionModel,
  type ICheckoutSessionDocument,
} from '../models/checkout-session.model';

export class CheckoutRepository {
  public async createSession(payload: Record<string, unknown>): Promise<ICheckoutSessionDocument> {
    return CheckoutSessionModel.create(payload);
  }

  public async findOwnedById(
    userId: string,
    sessionId: string,
  ): Promise<ICheckoutSessionDocument | null> {
    if (!mongoose.isValidObjectId(userId) || !mongoose.isValidObjectId(sessionId)) {
      return null;
    }
    return CheckoutSessionModel.findOne({
      _id: new mongoose.Types.ObjectId(sessionId),
      user: new mongoose.Types.ObjectId(userId),
    }).exec();
  }

  public async findLatestActiveForUser(userId: string): Promise<ICheckoutSessionDocument | null> {
    if (!mongoose.isValidObjectId(userId)) {
      return null;
    }
    return CheckoutSessionModel.findOne({
      user: new mongoose.Types.ObjectId(userId),
      status: { $in: ['address_pending', 'shipping_pending', 'review_ready', 'payment_ready'] },
      expiresAt: { $gt: new Date() },
    })
      .sort({ updatedAt: -1 })
      .exec();
  }

  public async saveSession(doc: ICheckoutSessionDocument): Promise<ICheckoutSessionDocument> {
    return doc.save();
  }
}
