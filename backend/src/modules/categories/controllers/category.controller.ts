import type { Request, Response } from 'express';
import mongoose from 'mongoose';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import { sendSuccessResponse } from '../../../utils/api-response.util';
import { productService } from '../../products/services/product.service';
import { parseProductListQuery } from '../../products/validators/product-query.validator';
import { categoryService, type CategoryService } from '../services/category.service';

export class CategoryController {
  constructor(private readonly service: CategoryService = categoryService) {}

  public readonly listCategories = async (req: Request, res: Response): Promise<void> => {
    const flat = req.query['flat'] === 'true';
    const categories = await this.service.listCategories(flat);
    sendSuccessResponse(res, { categories }, 'Categories fetched successfully', HTTP_STATUS.OK);
  };

  public readonly getCategoryTree = async (_req: Request, res: Response): Promise<void> => {
    const categories = await this.service.listCategories(false);
    sendSuccessResponse(res, { categories }, 'Category tree fetched successfully', HTTP_STATUS.OK);
  };

  public readonly getCategoryById = async (req: Request, res: Response): Promise<void> => {
    const id = req.params['id'];
    if (typeof id !== 'string') {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Category identifier is required.');
    }
    const category = mongoose.isValidObjectId(id)
      ? await this.service.getCategoryById(id)
      : await this.service.getCategoryBySlug(id);
    sendSuccessResponse(res, { category }, 'Category fetched successfully', HTTP_STATUS.OK);
  };

  public readonly getCategoryBySlug = async (req: Request, res: Response): Promise<void> => {
    const slug = req.params['slug'];
    if (typeof slug !== 'string') {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Category slug is required.');
    }
    const category = await this.service.getCategoryBySlug(slug);
    sendSuccessResponse(res, { category }, 'Category fetched successfully', HTTP_STATUS.OK);
  };

  public readonly getCategoryProducts = async (req: Request, res: Response): Promise<void> => {
    const id = req.params['id'];
    if (typeof id !== 'string') {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Category ID is required.');
    }

    const category = await this.service.getCategoryById(id);
    const parsedQuery = parseProductListQuery({
      ...(req.query as Record<string, unknown>),
      category: category.slug,
    });
    const result = await productService.listProducts(parsedQuery);
    sendSuccessResponse(
      res,
      { category, ...result },
      'Category products fetched successfully',
      HTTP_STATUS.OK,
    );
  };
}

export const categoryController = new CategoryController();
