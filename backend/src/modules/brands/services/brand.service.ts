import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { publicCatalogCache } from '../../../features/seo/services/public-catalog-cache.service';
import { ApiError } from '../../../utils/api-error.util';
import { assertValidObjectId } from '../../../utils/object-id.util';
import { brandRepository, type BrandRepository } from '../repositories/brand.repository';
import type { PublicBrandDto } from '../types/brand.types';

export class BrandService {
  constructor(private readonly repository: BrandRepository = brandRepository) {}

  public async listBrands(): Promise<readonly PublicBrandDto[]> {
    return publicCatalogCache.getOrCompute('brands:list', () => this.repository.findAllActive());
  }

  public async getBrandById(rawId: string): Promise<PublicBrandDto> {
    const objectId = assertValidObjectId(rawId, 'brand');
    return publicCatalogCache.getOrCompute(`brands:id:${objectId.toString()}`, async () => {
      const brand = await this.repository.findActiveById(objectId);
      if (!brand) {
        throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Brand not found.');
      }
      return brand;
    });
  }

  public async getBrandBySlug(slug: string): Promise<PublicBrandDto> {
    const normalized = slug.trim().toLowerCase();
    if (!normalized) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Brand slug is required.');
    }
    return publicCatalogCache.getOrCompute(`brands:slug:${normalized}`, async () => {
      const brand = await this.repository.findActiveBySlug(normalized);
      if (!brand) {
        throw new ApiError(HTTP_STATUS.NOT_FOUND, `Brand "${normalized}" not found.`);
      }
      return brand;
    });
  }
}

export const brandService = new BrandService();
