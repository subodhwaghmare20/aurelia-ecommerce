import type { BrandSeo, BrandStatus } from '../../../modules/brands/types/brand.types';
import type {
  CategoryImage,
  CategorySeo,
  CategoryStatus,
} from '../../../modules/categories/types/category.types';

export interface AdminCategoryDto {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly description: string;
  readonly image: CategoryImage;
  readonly bannerImage: CategoryImage | null;
  readonly parentCategoryId: string | null;
  readonly parentCategoryName: string | null;
  readonly status: CategoryStatus;
  readonly isArchived: boolean;
  readonly archivedAt: string | null;
  readonly displayOrder: number;
  readonly seo: CategorySeo;
  readonly productCount: number;
  readonly directChildCount: number;
  readonly subcategories: readonly AdminCategoryDto[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface AdminCategoryListResponseDto {
  readonly tree: readonly AdminCategoryDto[];
  readonly flat: readonly AdminCategoryDto[];
  readonly summary: {
    readonly total: number;
    readonly active: number;
    readonly inactive: number;
    readonly archived: number;
    readonly rootCount: number;
  };
}

export interface AdminCategoryListQuery {
  readonly search: string;
  readonly status: 'all' | CategoryStatus;
  readonly includeArchived: boolean;
  readonly parentId: string | null;
}

export interface CategoryWriteInput {
  readonly name?: string;
  readonly slug?: string;
  readonly description?: string;
  readonly parentCategoryId?: string | null;
  readonly status?: CategoryStatus;
  readonly isArchived?: boolean;
  readonly displayOrder?: number;
  readonly image?: CategoryImage;
  readonly bannerImage?: CategoryImage | null;
  readonly seo?: Partial<CategorySeo>;
}

export interface CategoryReorderItemInput {
  readonly id: string;
  readonly displayOrder: number;
  readonly parentCategoryId?: string | null;
}

export interface AdminBrandDto {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly description: string;
  readonly logoUrl: string;
  readonly logoPublicId: string;
  readonly bannerImage: CategoryImage | null;
  readonly website: string;
  readonly countryOfOrigin: string;
  readonly status: BrandStatus;
  readonly isArchived: boolean;
  readonly archivedAt: string | null;
  readonly displayOrder: number;
  readonly seo: BrandSeo;
  readonly productCount: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface AdminBrandListQuery {
  readonly search: string;
  readonly status: 'all' | BrandStatus;
  readonly includeArchived: boolean;
  readonly country: string;
  readonly page: number;
  readonly limit: number;
}

export interface AdminBrandListResponseDto {
  readonly brands: readonly AdminBrandDto[];
  readonly pagination: {
    readonly page: number;
    readonly limit: number;
    readonly totalItems: number;
    readonly totalPages: number;
  };
  readonly summary: {
    readonly total: number;
    readonly active: number;
    readonly inactive: number;
    readonly archived: number;
  };
}

export interface BrandWriteInput {
  readonly name?: string;
  readonly slug?: string;
  readonly description?: string;
  readonly logoUrl?: string;
  readonly bannerImage?: CategoryImage | null;
  readonly website?: string;
  readonly countryOfOrigin?: string;
  readonly status?: BrandStatus;
  readonly isArchived?: boolean;
  readonly displayOrder?: number;
  readonly seo?: Partial<BrandSeo>;
}
