import type { Types } from 'mongoose';
import { CategoryModel } from '../models/category.model';
import type {
  CategoryImage,
  CategorySeo,
  CategoryStatus,
  PublicCategoryDto,
} from '../types/category.types';

interface LeanCategory {
  _id: Types.ObjectId;
  name: string;
  slug: string;
  description: string;
  image: CategoryImage;
  parentCategory: Types.ObjectId | null;
  status: CategoryStatus;
  displayOrder: number;
  seo?: CategorySeo;
}

function mapCategoryBase(doc: LeanCategory): Omit<PublicCategoryDto, 'subcategories'> {
  return {
    id: String(doc._id),
    name: doc.name,
    slug: doc.slug,
    description: doc.description,
    image: {
      url: doc.image.url,
      publicId: doc.image.publicId ?? '',
      alt: doc.image.alt,
    },
    parentCategoryId: doc.parentCategory ? String(doc.parentCategory) : null,
    status: doc.status,
    displayOrder: doc.displayOrder,
    seo: {
      title: doc.seo?.title ?? doc.name,
      description: doc.seo?.description ?? doc.description,
    },
  };
}

export class CategoryRepository {
  public async findAllActiveTree(): Promise<readonly PublicCategoryDto[]> {
    const docs = (await CategoryModel.find({ status: 'active', isArchived: { $ne: true } })
      .sort({ displayOrder: 1, name: 1 })
      .lean()) as unknown as LeanCategory[];

    const childrenByParent = new Map<string, PublicCategoryDto[]>();
    const nodeMap = new Map<string, PublicCategoryDto & { subcategories: PublicCategoryDto[] }>();

    for (const doc of docs) {
      const id = String(doc._id);
      const node: PublicCategoryDto & { subcategories: PublicCategoryDto[] } = {
        ...mapCategoryBase(doc),
        subcategories: [],
      };
      nodeMap.set(id, node);
    }

    const roots: PublicCategoryDto[] = [];

    for (const doc of docs) {
      const id = String(doc._id);
      const node = nodeMap.get(id);
      if (!node) {
        continue;
      }

      if (doc.parentCategory) {
        const parentId = String(doc.parentCategory);
        const parentNode = nodeMap.get(parentId);
        if (parentNode) {
          parentNode.subcategories.push(node);
          const list = childrenByParent.get(parentId) ?? [];
          list.push(node);
          childrenByParent.set(parentId, list);
          continue;
        }
      }

      roots.push(node);
    }

    return roots;
  }

  public async findAllActiveFlat(): Promise<readonly PublicCategoryDto[]> {
    const docs = (await CategoryModel.find({ status: 'active', isArchived: { $ne: true } })
      .sort({ displayOrder: 1, name: 1 })
      .lean()) as unknown as LeanCategory[];

    return docs.map((doc) => ({ ...mapCategoryBase(doc), subcategories: [] }));
  }

  public async findActiveById(id: Types.ObjectId): Promise<PublicCategoryDto | null> {
    const doc = (await CategoryModel.findOne({
      _id: id,
      status: 'active',
      isArchived: { $ne: true },
    }).lean()) as LeanCategory | null;
    if (!doc) {
      return null;
    }

    const childDocs = (await CategoryModel.find({
      parentCategory: doc._id,
      status: 'active',
      isArchived: { $ne: true },
    })
      .sort({ displayOrder: 1, name: 1 })
      .lean()) as unknown as LeanCategory[];

    return {
      ...mapCategoryBase(doc),
      subcategories: childDocs.map((child) => ({ ...mapCategoryBase(child), subcategories: [] })),
    };
  }

  public async findActiveBySlug(slug: string): Promise<PublicCategoryDto | null> {
    const doc = (await CategoryModel.findOne({
      slug: slug.trim().toLowerCase(),
      status: 'active',
      isArchived: { $ne: true },
    }).lean()) as LeanCategory | null;

    if (!doc) {
      return null;
    }

    const childDocs = (await CategoryModel.find({
      parentCategory: doc._id,
      status: 'active',
      isArchived: { $ne: true },
    })
      .sort({ displayOrder: 1, name: 1 })
      .lean()) as unknown as LeanCategory[];

    return {
      ...mapCategoryBase(doc),
      subcategories: childDocs.map((child) => ({ ...mapCategoryBase(child), subcategories: [] })),
    };
  }

  public async findChildIds(parentId: Types.ObjectId): Promise<readonly Types.ObjectId[]> {
    const children = await CategoryModel.find({
      parentCategory: parentId,
      status: 'active',
      isArchived: { $ne: true },
    })
      .select('_id')
      .lean();
    return children.map((child) => child._id);
  }
}

export const categoryRepository = new CategoryRepository();
