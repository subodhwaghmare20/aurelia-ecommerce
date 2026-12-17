import { HTTP_STATUS } from '../../../constants/http-status.constants';
import {
  promotionEngineService,
  type ProductApplicableOfferSummary,
} from '../../../features/promotions/services/promotion-engine.service';
import {
  buildPublicCacheKey,
  publicCatalogCache,
} from '../../../features/seo/services/public-catalog-cache.service';
import { ApiError } from '../../../utils/api-error.util';
import { assertValidObjectId } from '../../../utils/object-id.util';
import { productRepository, type ProductRepository } from '../repositories/product.repository';
import type { ProductListQuery, ProductListResult, PublicProductDto } from '../types/product.types';

export class ProductService {
  constructor(private readonly repository: ProductRepository = productRepository) {}

  public async listProducts(query: ProductListQuery): Promise<
    Omit<ProductListResult, 'products'> & {
      readonly products: ReadonlyArray<
        PublicProductDto & { readonly activeOffers?: readonly ProductApplicableOfferSummary[] }
      >;
    }
  > {
    const cacheKey = buildPublicCacheKey('products:list', {
      page: query.page,
      limit: query.limit,
      sort: query.sort,
      category: query.category,
      subcategory: query.subcategory,
      brand: query.brand,
      minPrice: query.minPrice,
      maxPrice: query.maxPrice,
      availability: query.availability,
      featured: query.featured,
      discount: query.discount,
      search: query.search,
      attributes: query.attributes,
    });

    return publicCatalogCache.getOrCompute(cacheKey, async () => {
      const result = await this.repository.findPaginated(query);
      const enriched = await promotionEngineService.enrichPublicProductsWithOffers(result.products);
      return {
        ...result,
        products: enriched,
      };
    });
  }

  public async getProductById(
    rawId: string,
  ): Promise<
    PublicProductDto & { readonly activeOffers?: readonly ProductApplicableOfferSummary[] }
  > {
    const id = assertValidObjectId(rawId, 'product');
    return publicCatalogCache.getOrCompute(`products:id:${id.toString()}`, async () => {
      const product = await this.repository.findPublicById(id);
      if (!product) {
        throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Product not found.');
      }
      const [enriched] = await promotionEngineService.enrichPublicProductsWithOffers([product]);
      return enriched ?? product;
    });
  }

  public async getProductBySlug(
    slug: string,
  ): Promise<
    PublicProductDto & { readonly activeOffers?: readonly ProductApplicableOfferSummary[] }
  > {
    const normalized = slug.trim().toLowerCase();
    if (!normalized) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Product slug is required.');
    }
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(normalized)) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid product slug format.', [
        {
          field: 'slug',
          message: 'Slug must contain lowercase letters, numbers, and hyphens only',
        },
      ]);
    }
    return publicCatalogCache.getOrCompute(`products:slug:${normalized}`, async () => {
      const product = await this.repository.findPublicBySlug(normalized);
      if (!product) {
        throw new ApiError(HTTP_STATUS.NOT_FOUND, `Product "${normalized}" not found.`);
      }
      const [enriched] = await promotionEngineService.enrichPublicProductsWithOffers([product]);
      return enriched ?? product;
    });
  }

  public async getFeaturedProducts(limit: number): Promise<readonly PublicProductDto[]> {
    return publicCatalogCache.getOrCompute(`products:featured:${limit}`, () =>
      this.repository.findByMerchandisingFlag('isFeatured', limit),
    );
  }

  public async getTrendingProducts(limit: number): Promise<readonly PublicProductDto[]> {
    return publicCatalogCache.getOrCompute(`products:trending:${limit}`, () =>
      this.repository.findByMerchandisingFlag('isTrending', limit),
    );
  }

  public async getBestSellers(limit: number): Promise<readonly PublicProductDto[]> {
    return publicCatalogCache.getOrCompute(`products:best-sellers:${limit}`, () =>
      this.repository.findByMerchandisingFlag('isBestSeller', limit),
    );
  }

  public async getNewArrivals(limit: number): Promise<readonly PublicProductDto[]> {
    return publicCatalogCache.getOrCompute(`products:new-arrivals:${limit}`, () =>
      this.repository.findByMerchandisingFlag('isNewArrival', limit),
    );
  }

  public async getRelatedProducts(
    rawProductId: string,
    limit: number,
  ): Promise<readonly PublicProductDto[]> {
    const id = assertValidObjectId(rawProductId, 'product');
    return publicCatalogCache.getOrCompute(
      `products:related:${id.toString()}:${limit}`,
      async () => {
        const related = await this.repository.findRelatedProducts(id, limit);
        if (related === null) {
          throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Source product not found.');
        }
        return related;
      },
    );
  }
}

export const productService = new ProductService();
