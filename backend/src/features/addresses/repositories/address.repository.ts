import mongoose from 'mongoose';
import { AddressModel, type IAddressDocument } from '../models/address.model';
import type { CreateOrUpdateAddressInput } from '../types/address.types';

export class AddressRepository {
  public async listByUser(userId: string): Promise<IAddressDocument[]> {
    return AddressModel.find({
      user: new mongoose.Types.ObjectId(userId),
      isArchived: false,
    })
      .sort({ isDefault: -1, updatedAt: -1, createdAt: -1 })
      .exec();
  }

  public async countActiveByUser(userId: string): Promise<number> {
    return AddressModel.countDocuments({
      user: new mongoose.Types.ObjectId(userId),
      isArchived: false,
    }).exec();
  }

  public async findOwnedById(userId: string, addressId: string): Promise<IAddressDocument | null> {
    if (!mongoose.isValidObjectId(userId) || !mongoose.isValidObjectId(addressId)) {
      return null;
    }
    return AddressModel.findOne({
      _id: new mongoose.Types.ObjectId(addressId),
      user: new mongoose.Types.ObjectId(userId),
      isArchived: false,
    }).exec();
  }

  public async clearDefaultForUser(userId: string, excludeId?: string): Promise<void> {
    const filter: Record<string, unknown> = {
      user: new mongoose.Types.ObjectId(userId),
      isDefault: true,
      isArchived: false,
    };
    if (excludeId && mongoose.isValidObjectId(excludeId)) {
      filter['_id'] = { $ne: new mongoose.Types.ObjectId(excludeId) };
    }
    await AddressModel.updateMany(filter, { $set: { isDefault: false } }).exec();
  }

  public async createForUser(
    userId: string,
    input: CreateOrUpdateAddressInput & { readonly isDefault: boolean },
  ): Promise<IAddressDocument> {
    return AddressModel.create({
      user: new mongoose.Types.ObjectId(userId),
      ...input,
      isArchived: false,
    });
  }

  public async saveAddress(doc: IAddressDocument): Promise<IAddressDocument> {
    return doc.save();
  }

  public async deleteHardById(userId: string, addressId: string): Promise<boolean> {
    const res = await AddressModel.deleteOne({
      _id: new mongoose.Types.ObjectId(addressId),
      user: new mongoose.Types.ObjectId(userId),
    }).exec();
    return (res.deletedCount ?? 0) > 0;
  }

  public async findMostRecentActiveExcluding(
    userId: string,
    excludeId: string,
  ): Promise<IAddressDocument | null> {
    return AddressModel.findOne({
      user: new mongoose.Types.ObjectId(userId),
      _id: { $ne: new mongoose.Types.ObjectId(excludeId) },
      isArchived: false,
    })
      .sort({ updatedAt: -1, createdAt: -1 })
      .exec();
  }
}
