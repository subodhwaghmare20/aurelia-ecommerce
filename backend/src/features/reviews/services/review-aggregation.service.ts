import mongoose from 'mongoose';
import { ProductModel } from '../../../modules/products/models/product.model';
import { publicCatalogCache } from '../../seo/services/public-catalog-cache.service';
import { ReviewRepository } from '../repositories/review.repository';
import type { ProductRatingSummaryDto } from '../types/review.types';

export class ReviewAggregationService {
  constructor(private readonly repository: ReviewRepository = new ReviewRepository()) {}

  public async recalculateProductRating(productId: string): Promise<ProductRatingSummaryDto> {
    const summary = await this.repository.aggregateRatingSummary(productId);
    if (mongoose.isValidObjectId(productId)) {
      await ProductModel.updateOne(
        { _id: new mongoose.Types.ObjectId(productId) },
        {
          $set: {
            'rating.average': summary.averageRating,
            'rating.count': summary.totalReviews,
          },
        },
      ).exec();
      publicCatalogCache.invalidateProducts();
    }
    return summary;
  }

  public async getProductRatingSummary(productId: string): Promise<ProductRatingSummaryDto> {
    return this.repository.aggregateRatingSummary(productId);
  }
}

export const reviewAggregationService = new ReviewAggregationService();
