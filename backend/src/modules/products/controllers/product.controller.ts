import type { Request, Response } from 'express';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import { sendSuccessResponse } from '../../../utils/api-response.util';
import { productService, type ProductService } from '../services/product.service';
import { parseProductListQuery, parseSectionLimit } from '../validators/product-query.validator';

export class ProductController {
  constructor(private readonly service: ProductService = productService) {}

  public readonly listProducts = async (req: Request, res: Response): Promise<void> => {
    const query = parseProductListQuery(req.query);
    const result = await this.service.listProducts(query);
    sendSuccessResponse(res, result, 'Products fetched successfully', HTTP_STATUS.OK);
  };

  public readonly getProductById = async (req: Request, res: Response): Promise<void> => {
    const id = req.params['id'];
    if (typeof id !== 'string') {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Product ID is required.');
    }
    const product = await this.service.getProductById(id);
    sendSuccessResponse(res, { product }, 'Product fetched successfully', HTTP_STATUS.OK);
  };

  public readonly getProductBySlug = async (req: Request, res: Response): Promise<void> => {
    const slug = req.params['slug'];
    if (typeof slug !== 'string') {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Product slug is required.');
    }
    const product = await this.service.getProductBySlug(slug);
    sendSuccessResponse(res, { product }, 'Product fetched successfully', HTTP_STATUS.OK);
  };

  public readonly getFeatured = async (req: Request, res: Response): Promise<void> => {
    const limit = parseSectionLimit(req.query['limit'], 8);
    const products = await this.service.getFeaturedProducts(limit);
    sendSuccessResponse(
      res,
      { products },
      'Featured products fetched successfully',
      HTTP_STATUS.OK,
    );
  };

  public readonly getTrending = async (req: Request, res: Response): Promise<void> => {
    const limit = parseSectionLimit(req.query['limit'], 8);
    const products = await this.service.getTrendingProducts(limit);
    sendSuccessResponse(
      res,
      { products },
      'Trending products fetched successfully',
      HTTP_STATUS.OK,
    );
  };

  public readonly getBestSellers = async (req: Request, res: Response): Promise<void> => {
    const limit = parseSectionLimit(req.query['limit'], 8);
    const products = await this.service.getBestSellers(limit);
    sendSuccessResponse(
      res,
      { products },
      'Best-selling products fetched successfully',
      HTTP_STATUS.OK,
    );
  };

  public readonly getNewArrivals = async (req: Request, res: Response): Promise<void> => {
    const limit = parseSectionLimit(req.query['limit'], 8);
    const products = await this.service.getNewArrivals(limit);
    sendSuccessResponse(
      res,
      { products },
      'New arrival products fetched successfully',
      HTTP_STATUS.OK,
    );
  };

  public readonly getRelatedProducts = async (req: Request, res: Response): Promise<void> => {
    const productId = req.params['productId'];
    if (typeof productId !== 'string') {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Product ID is required.');
    }
    const limit = parseSectionLimit(req.query['limit'], 4);
    const products = await this.service.getRelatedProducts(productId, limit);
    sendSuccessResponse(res, { products }, 'Related products fetched successfully', HTTP_STATUS.OK);
  };
}

export const productController = new ProductController();
