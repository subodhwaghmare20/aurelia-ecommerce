import type { Request, Response } from 'express';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import type { AuthenticatedRequest } from '../../../middlewares/auth.middleware';
import { sendSuccessResponse } from '../../../utils/api-response.util';
import { WishlistService } from '../services/wishlist.service';
import {
  parseAddWishlistBody,
  parseWishlistPaginationQuery,
} from '../validators/wishlist.validator';

export class WishlistController {
  constructor(private readonly wishlistService: WishlistService = new WishlistService()) {}

  public getWishlist = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const userId = authReq.auth?.user.id ?? '';
    const { page, limit } = parseWishlistPaginationQuery(req.query);
    const data = await this.wishlistService.getWishlist(userId, page, limit);
    sendSuccessResponse(res, data, 'Wishlist fetched successfully');
  };

  public addItem = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const userId = authReq.auth?.user.id ?? '';
    const { productId } = parseAddWishlistBody(req.body);
    const data = await this.wishlistService.addToWishlist(userId, productId);
    sendSuccessResponse(
      res,
      data,
      data.added ? 'Product added to wishlist' : 'Product is already in your wishlist',
      data.added ? HTTP_STATUS.CREATED : HTTP_STATUS.OK,
    );
  };

  public removeItem = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const userId = authReq.auth?.user.id ?? '';
    const rawProductId = req.params['productId'];
    const productId = typeof rawProductId === 'string' ? rawProductId : '';
    const data = await this.wishlistService.removeFromWishlist(userId, productId);
    sendSuccessResponse(res, data, 'Product removed from wishlist');
  };

  public clearAll = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const userId = authReq.auth?.user.id ?? '';
    const data = await this.wishlistService.clearWishlist(userId);
    sendSuccessResponse(res, data, 'Wishlist cleared successfully');
  };
}
