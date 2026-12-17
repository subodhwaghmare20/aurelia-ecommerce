import type { Types } from 'mongoose';
import { BrandModel } from '../models/brand.model';
import type { BrandSeo, BrandStatus, PublicBrandDto } from '../types/brand.types';

interface LeanBrand {
  _id: Types.ObjectId;
  name: string;
  slug: string;
  description: string;
  logoUrl: string;
  website: string;
  countryOfOrigin: string;
  status: BrandStatus;
  displayOrder: number;
  seo?: BrandSeo;
}

function mapBrand(doc: LeanBrand): PublicBrandDto {
  return {
    id: String(doc._id),
    name: doc.name,
    slug: doc.slug,
    description: doc.description,
    logoUrl: doc.logoUrl,
    website: doc.website,
    countryOfOrigin: doc.countryOfOrigin,
    status: doc.status,
    displayOrder: doc.displayOrder,
    seo: {
      title: doc.seo?.title || doc.name,
      description: doc.seo?.description || doc.description,
    },
  };
}

export class BrandRepository {
  public async findAllActive(): Promise<readonly PublicBrandDto[]> {
    const docs = (await BrandModel.find({ status: 'active', isArchived: { $ne: true } })
      .sort({ displayOrder: 1, name: 1 })
      .lean()) as unknown as LeanBrand[];
    return docs.map(mapBrand);
  }

  public async findActiveById(id: Types.ObjectId): Promise<PublicBrandDto | null> {
    const doc = (await BrandModel.findOne({
      _id: id,
      status: 'active',
      isArchived: { $ne: true },
    }).lean()) as LeanBrand | null;
    return doc ? mapBrand(doc) : null;
  }

  public async findActiveBySlug(slug: string): Promise<PublicBrandDto | null> {
    const doc = (await BrandModel.findOne({
      slug: slug.trim().toLowerCase(),
      status: 'active',
      isArchived: { $ne: true },
    }).lean()) as LeanBrand | null;
    return doc ? mapBrand(doc) : null;
  }

  public async findMatchingBrandIdsByName(
    searchPattern: RegExp,
  ): Promise<readonly Types.ObjectId[]> {
    const docs = await BrandModel.find({
      name: searchPattern,
      status: 'active',
      isArchived: { $ne: true },
    })
      .select('_id')
      .lean();
    return docs.map((d) => d._id);
  }
}

export const brandRepository = new BrandRepository();
