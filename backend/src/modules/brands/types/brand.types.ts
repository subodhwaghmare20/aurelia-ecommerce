export type BrandStatus = 'active' | 'inactive';

export interface BrandSeo {
  readonly title: string;
  readonly description: string;
}

export interface PublicBrandDto {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly description: string;
  readonly logoUrl: string;
  readonly website: string;
  readonly countryOfOrigin: string;
  readonly status: BrandStatus;
  readonly displayOrder: number;
  readonly seo: BrandSeo;
}
