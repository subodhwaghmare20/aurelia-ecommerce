import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import { mapAddressToPublicDto } from '../models/address.model';
import { AddressRepository } from '../repositories/address.repository';
import type { CreateOrUpdateAddressInput, PublicAddressDto } from '../types/address.types';
import { ADDRESS_RULES, validatePostalCodeForCountry } from '../validators/address.validator';

export class AddressService {
  constructor(private readonly repository: AddressRepository = new AddressRepository()) {}

  public async listAddresses(userId: string): Promise<{
    readonly addresses: readonly PublicAddressDto[];
    readonly maxAllowed: number;
  }> {
    const docs = await this.repository.listByUser(userId);
    return {
      addresses: docs.map(mapAddressToPublicDto),
      maxAllowed: ADDRESS_RULES.MAX_SAVED_ADDRESSES,
    };
  }

  public async getAddressById(userId: string, addressId: string): Promise<PublicAddressDto> {
    const doc = await this.repository.findOwnedById(userId, addressId);
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Saved address not found');
    }
    return mapAddressToPublicDto(doc);
  }

  public async createAddress(
    userId: string,
    input: CreateOrUpdateAddressInput,
  ): Promise<PublicAddressDto> {
    const currentCount = await this.repository.countActiveByUser(userId);
    if (currentCount >= ADDRESS_RULES.MAX_SAVED_ADDRESSES) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `You can store up to ${ADDRESS_RULES.MAX_SAVED_ADDRESSES} saved addresses. Remove an older address first.`,
        [{ field: 'addresses', message: 'SAVED_ADDRESS_LIMIT_REACHED' }],
      );
    }

    const shouldBeDefault = currentCount === 0 || Boolean(input.isDefault);
    if (shouldBeDefault) {
      await this.repository.clearDefaultForUser(userId);
    }

    const created = await this.repository.createForUser(userId, {
      ...input,
      isDefault: shouldBeDefault,
    });

    return mapAddressToPublicDto(created);
  }

  public async updateAddress(
    userId: string,
    addressId: string,
    patch: Partial<CreateOrUpdateAddressInput>,
  ): Promise<PublicAddressDto> {
    const existing = await this.repository.findOwnedById(userId, addressId);
    if (!existing) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Saved address not found');
    }

    const nextCountry = patch.country ?? existing.country;
    const nextPostal = patch.postalCode ?? existing.postalCode;
    const postalErr = validatePostalCodeForCountry(nextPostal, nextCountry);
    if (postalErr) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Address validation failed', [
        { field: 'postalCode', message: postalErr },
      ]);
    }

    if (patch.fullName !== undefined) existing.fullName = patch.fullName;
    if (patch.mobile !== undefined) existing.mobile = patch.mobile;
    if (patch.alternateMobile !== undefined) existing.alternateMobile = patch.alternateMobile;
    if (patch.addressLine1 !== undefined) existing.addressLine1 = patch.addressLine1;
    if (patch.addressLine2 !== undefined) existing.addressLine2 = patch.addressLine2;
    if (patch.landmark !== undefined) existing.landmark = patch.landmark;
    if (patch.city !== undefined) existing.city = patch.city;
    if (patch.state !== undefined) existing.state = patch.state;
    if (patch.postalCode !== undefined) existing.postalCode = patch.postalCode;
    if (patch.country !== undefined) existing.country = patch.country;
    if (patch.addressType !== undefined) existing.addressType = patch.addressType;

    if (patch.isDefault === true) {
      await this.repository.clearDefaultForUser(userId, addressId);
      existing.isDefault = true;
    } else if (patch.isDefault === false && existing.isDefault) {
      // Maintain single-default consistency if another address exists
      const fallback = await this.repository.findMostRecentActiveExcluding(userId, addressId);
      if (fallback) {
        existing.isDefault = false;
        await this.repository.saveAddress(existing);
        fallback.isDefault = true;
        await this.repository.saveAddress(fallback);
        return mapAddressToPublicDto(existing);
      }
      // Single remaining address stays default
      existing.isDefault = true;
    }

    const saved = await this.repository.saveAddress(existing);
    return mapAddressToPublicDto(saved);
  }

  public async setDefaultAddress(userId: string, addressId: string): Promise<PublicAddressDto> {
    const target = await this.repository.findOwnedById(userId, addressId);
    if (!target) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Saved address not found');
    }

    if (!target.isDefault) {
      await this.repository.clearDefaultForUser(userId, addressId);
      target.isDefault = true;
      await this.repository.saveAddress(target);
    }

    return mapAddressToPublicDto(target);
  }

  public async deleteAddress(
    userId: string,
    addressId: string,
  ): Promise<{ readonly deleted: boolean; readonly promotedDefaultId: string | null }> {
    const target = await this.repository.findOwnedById(userId, addressId);
    if (!target) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Saved address not found');
    }

    const wasDefault = target.isDefault;
    await this.repository.deleteHardById(userId, addressId);

    let promotedDefaultId: string | null = null;
    if (wasDefault) {
      const replacement = await this.repository.findMostRecentActiveExcluding(userId, addressId);
      if (replacement) {
        replacement.isDefault = true;
        await this.repository.saveAddress(replacement);
        promotedDefaultId = replacement._id.toString();
      }
    }

    return {
      deleted: true,
      promotedDefaultId,
    };
  }
}

export const addressService = new AddressService();
