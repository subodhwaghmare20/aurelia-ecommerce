import type { Request, Response } from 'express';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import type { AuthenticatedRequest } from '../../../middlewares/auth.middleware';
import { sendSuccessResponse } from '../../../utils/api-response.util';
import { AddressService } from '../services/address.service';
import type { CreateOrUpdateAddressInput } from '../types/address.types';
import { parseAddressIdParam, parseAddressPayload } from '../validators/address.validator';

export class AddressController {
  constructor(private readonly service: AddressService = new AddressService()) {}

  public listAddresses = async (req: Request, res: Response): Promise<void> => {
    const userId = (req as AuthenticatedRequest).auth?.user.id ?? '';
    const data = await this.service.listAddresses(userId);
    sendSuccessResponse(res, data, 'Saved addresses retrieved successfully');
  };

  public getAddress = async (req: Request, res: Response): Promise<void> => {
    const userId = (req as AuthenticatedRequest).auth?.user.id ?? '';
    const addressId = parseAddressIdParam(req.params['addressId']);
    const address = await this.service.getAddressById(userId, addressId);
    sendSuccessResponse(res, { address }, 'Address retrieved successfully');
  };

  public createAddress = async (req: Request, res: Response): Promise<void> => {
    const userId = (req as AuthenticatedRequest).auth?.user.id ?? '';
    const input = parseAddressPayload(req.body, 'create') as CreateOrUpdateAddressInput;
    const address = await this.service.createAddress(userId, input);
    sendSuccessResponse(res, { address }, 'Address created successfully', HTTP_STATUS.CREATED);
  };

  public updateAddress = async (req: Request, res: Response): Promise<void> => {
    const userId = (req as AuthenticatedRequest).auth?.user.id ?? '';
    const addressId = parseAddressIdParam(req.params['addressId']);
    const patch = parseAddressPayload(req.body, 'update');
    const address = await this.service.updateAddress(userId, addressId, patch);
    sendSuccessResponse(res, { address }, 'Address updated successfully');
  };

  public setDefault = async (req: Request, res: Response): Promise<void> => {
    const userId = (req as AuthenticatedRequest).auth?.user.id ?? '';
    const addressId = parseAddressIdParam(req.params['addressId']);
    const address = await this.service.setDefaultAddress(userId, addressId);
    sendSuccessResponse(res, { address }, 'Default delivery address updated successfully');
  };

  public deleteAddress = async (req: Request, res: Response): Promise<void> => {
    const userId = (req as AuthenticatedRequest).auth?.user.id ?? '';
    const addressId = parseAddressIdParam(req.params['addressId']);
    const data = await this.service.deleteAddress(userId, addressId);
    sendSuccessResponse(res, data, 'Address removed successfully');
  };
}

export const addressController = new AddressController();
