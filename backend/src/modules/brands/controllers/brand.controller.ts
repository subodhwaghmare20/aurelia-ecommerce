import type { Request, Response } from 'express';
import mongoose from 'mongoose';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import { sendSuccessResponse } from '../../../utils/api-response.util';
import { productService } from '../../products/services/product.service';
import { parseProductListQuery } from '../../products/validators/product-query.validator';
import { brandService, type BrandService } from '../services/brand.service';

export class BrandController {
  constructor(private readonly service: BrandService = brandService) {}

  public readonly listBrands = async (_req: Request, res: Response): Promise<void> => {
    const brands = await this.service.listBrands();
    sendSuccessResponse(res, { brands }, 'Brands fetched successfully', HTTP_STATUS.OK);
  };

  public readonly getBrandById = async (req: Request, res: Response): Promise<void> => {
    const id = req.params['id'];
    if (typeof id !== 'string') {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Brand identifier is required.');
    }
    const brand = mongoose.isValidObjectId(id)
      ? await this.service.getBrandById(id)
      : await this.service.getBrandBySlug(id);
    sendSuccessResponse(res, { brand }, 'Brand fetched successfully', HTTP_STATUS.OK);
  };

  public readonly getBrandBySlug = async (req: Request, res: Response): Promise<void> => {
    const slug = req.params['slug'];
    if (typeof slug !== 'string') {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Brand slug is required.');
    }
    const brand = await this.service.getBrandBySlug(slug);
    sendSuccessResponse(res, { brand }, 'Brand fetched successfully', HTTP_STATUS.OK);
  };

  public readonly getBrandProducts = async (req: Request, res: Response): Promise<void> => {
    const id = req.params['id'];
    if (typeof id !== 'string') {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Brand ID is required.');
    }

    const brand = await this.service.getBrandById(id);
    const parsedQuery = parseProductListQuery({
      ...(req.query as Record<string, unknown>),
      brand: brand.slug,
    });
    const result = await productService.listProducts(parsedQuery);
    sendSuccessResponse(
      res,
      { brand, ...result },
      'Brand products fetched successfully',
      HTTP_STATUS.OK,
    );
  };
}

export const brandController = new BrandController();
