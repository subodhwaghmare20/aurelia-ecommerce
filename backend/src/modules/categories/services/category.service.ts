import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { publicCatalogCache } from '../../../features/seo/services/public-catalog-cache.service';
import { ApiError } from '../../../utils/api-error.util';
import { assertValidObjectId } from '../../../utils/object-id.util';
import { categoryRepository, type CategoryRepository } from '../repositories/category.repository';
import type { PublicCategoryDto } from '../types/category.types';

export class CategoryService {
  constructor(private readonly repository: CategoryRepository = categoryRepository) {}

  public async listCategories(flat = false): Promise<readonly PublicCategoryDto[]> {
    return publicCatalogCache.getOrCompute(`categories:list:${flat ? 'flat' : 'tree'}`, () =>
      flat ? this.repository.findAllActiveFlat() : this.repository.findAllActiveTree(),
    );
  }

  public async getCategoryById(rawId: string): Promise<PublicCategoryDto> {
    const objectId = assertValidObjectId(rawId, 'category');
    return publicCatalogCache.getOrCompute(`categories:id:${objectId.toString()}`, async () => {
      const category = await this.repository.findActiveById(objectId);
      if (!category) {
        throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Category not found.');
      }
      return category;
    });
  }

  public async getCategoryBySlug(slug: string): Promise<PublicCategoryDto> {
    const normalized = slug.trim().toLowerCase();
    if (!normalized) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Category slug is required.');
    }

    return publicCatalogCache.getOrCompute(`categories:slug:${normalized}`, async () => {
      const category = await this.repository.findActiveBySlug(normalized);
      if (!category) {
        throw new ApiError(HTTP_STATUS.NOT_FOUND, `Category "${normalized}" not found.`);
      }
      return category;
    });
  }
}

export const categoryService = new CategoryService();
