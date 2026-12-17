import type { CatalogImage } from '../../../../core/models/catalog.model';

export type CatalogStatus = 'active' | 'inactive';

export interface AdminCategory {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly description: string;
  readonly image: CatalogImage;
  readonly bannerImage: CatalogImage | null;
  readonly parentCategoryId: string | null;
  readonly parentCategoryName: string | null;
  readonly status: CatalogStatus;
  readonly isArchived: boolean;
  readonly archivedAt: string | null;
  readonly displayOrder: number;
  readonly seo: {
    readonly title: string;
    readonly description: string;
  };
  readonly productCount: number;
  readonly directChildCount: number;
  readonly subcategories: readonly AdminCategory[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface AdminCategoryListResponse {
  readonly tree: readonly AdminCategory[];
  readonly flat: readonly AdminCategory[];
  readonly summary: {
    readonly total: number;
    readonly active: number;
    readonly inactive: number;
    readonly archived: number;
    readonly rootCount: number;
  };
}

export interface CategoryWritePayload {
  readonly name?: string;
  readonly slug?: string;
  readonly description?: string;
  readonly parentCategoryId?: string | null;
  readonly status?: CatalogStatus;
  readonly isArchived?: boolean;
  readonly displayOrder?: number;
  readonly seo?: {
    readonly title?: string;
    readonly description?: string;
  };
}

export interface AdminBrand {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly description: string;
  readonly logoUrl: string;
  readonly logoPublicId: string;
  readonly bannerImage: CatalogImage | null;
  readonly website: string;
  readonly countryOfOrigin: string;
  readonly status: CatalogStatus;
  readonly isArchived: boolean;
  readonly archivedAt: string | null;
  readonly displayOrder: number;
  readonly seo: {
    readonly title: string;
    readonly description: string;
  };
  readonly productCount: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface AdminBrandListResponse {
  readonly brands: readonly AdminBrand[];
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

export interface BrandWritePayload {
  readonly name?: string;
  readonly slug?: string;
  readonly description?: string;
  readonly logoUrl?: string;
  readonly website?: string;
  readonly countryOfOrigin?: string;
  readonly status?: CatalogStatus;
  readonly isArchived?: boolean;
  readonly displayOrder?: number;
  readonly seo?: {
    readonly title?: string;
    readonly description?: string;
  };
}
