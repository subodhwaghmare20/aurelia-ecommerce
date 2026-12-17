import type { Request, Response } from 'express';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import type { AuthenticatedRequest } from '../../../middlewares/auth.middleware';
import { sendSuccessResponse } from '../../../utils/api-response.util';
import { RecentlyViewedService } from '../services/recently-viewed.service';
import {
  parseMergeRecentlyViewedBody,
  parseRecentlyViewedQuery,
  parseTrackRecentlyViewedBody,
} from '../validators/recently-viewed.validator';

export class RecentlyViewedController {
  constructor(private readonly service: RecentlyViewedService = new RecentlyViewedService()) {}

  public getHistory = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const userId = authReq.auth?.user.id ?? '';
    const { limit, excludeProductId } = parseRecentlyViewedQuery(req.query);
    const data = await this.service.getRecentlyViewed(userId, limit, excludeProductId);
    sendSuccessResponse(res, data, 'Recently viewed products fetched successfully');
  };

  public trackView = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const userId = authReq.auth?.user.id ?? '';
    const { productId } = parseTrackRecentlyViewedBody(req.body);
    await this.service.recordView(userId, productId);
    sendSuccessResponse(res, { recorded: true }, 'Product view recorded', HTTP_STATUS.CREATED);
  };

  public mergeHistory = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const userId = authReq.auth?.user.id ?? '';
    const entries = parseMergeRecentlyViewedBody(req.body);
    const data = await this.service.mergeGuestHistory(userId, entries);
    sendSuccessResponse(res, data, 'Guest viewing history merged successfully');
  };

  public removeItem = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const userId = authReq.auth?.user.id ?? '';
    const rawProductId = req.params['productId'];
    const productId = typeof rawProductId === 'string' ? rawProductId : '';
    const data = await this.service.removeItem(userId, productId);
    sendSuccessResponse(res, data, 'Removed from recently viewed history');
  };

  public clearAll = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const userId = authReq.auth?.user.id ?? '';
    const data = await this.service.clearAll(userId);
    sendSuccessResponse(res, data, 'Recently viewed history cleared');
  };
}
