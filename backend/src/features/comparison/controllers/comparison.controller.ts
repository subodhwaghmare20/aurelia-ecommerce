import type { Request, Response } from 'express';
import { sendSuccessResponse } from '../../../utils/api-response.util';
import { ComparisonService } from '../services/comparison.service';
import { parseCompareProductsBody } from '../validators/comparison.validator';

export class ComparisonController {
  constructor(private readonly service: ComparisonService = new ComparisonService()) {}

  public compare = async (req: Request, res: Response): Promise<void> => {
    const { productIds } = parseCompareProductsBody(req.body);
    const data = await this.service.compareProducts(productIds);
    sendSuccessResponse(res, data, 'Product comparison generated successfully');
  };
}

export const comparisonController = new ComparisonController();
