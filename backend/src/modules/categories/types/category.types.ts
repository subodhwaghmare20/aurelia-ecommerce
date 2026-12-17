export type CategoryStatus = 'active' | 'inactive';

export interface CategoryImage {
  readonly url: string;
  readonly publicId?: string;
  readonly alt: string;
}

export interface CategorySeo {
  readonly title: string;
  readonly description: string;
}

export interface PublicCategoryDto {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly description: string;
  readonly image: CategoryImage;
  readonly parentCategoryId: string | null;
  readonly status: CategoryStatus;
  readonly displayOrder: number;
  readonly seo: CategorySeo;
  readonly subcategories: readonly PublicCategoryDto[];
}
