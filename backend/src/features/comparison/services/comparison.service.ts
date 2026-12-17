import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ProductModel } from '../../../modules/products/models/product.model';
import {
  mapProductToPublicDto,
  type LeanProductRecord,
} from '../../../modules/products/repositories/product.repository';
import type { PublicProductDto } from '../../../modules/products/types/product.types';
import { ApiError } from '../../../utils/api-error.util';
import { MAX_COMPARE_PRODUCTS } from '../validators/comparison.validator';

const PUBLIC_PROJECTION = '-pricing.costPrice -pricing.minimumSellingPrice -internalMetadata';

export interface ComparisonSpecRow {
  readonly key: string;
  readonly label: string;
  readonly group: string;
  readonly valuesByProductId: Readonly<Record<string, string | null>>;
  readonly hasDifference: boolean;
}

export interface ComparisonResultDto {
  readonly products: readonly PublicProductDto[];
  readonly maxProducts: number;
  readonly category: {
    readonly id: string;
    readonly name: string;
    readonly slug: string;
  } | null;
  readonly specificationRows: readonly ComparisonSpecRow[];
}

export class ComparisonService {
  public async compareProducts(productIds: readonly string[]): Promise<ComparisonResultDto> {
    const docs = (await ProductModel.find({
      _id: { $in: productIds },
      status: { $in: ['active', 'out_of_stock'] },
      publicationStatus: 'published',
    })
      .select(PUBLIC_PROJECTION)
      .populate('brand', 'name slug')
      .populate('category', 'name slug')
      .populate('subcategory', 'name slug')
      .lean()) as unknown as LeanProductRecord[];

    if (docs.length !== productIds.length) {
      throw new ApiError(
        HTTP_STATUS.NOT_FOUND,
        'One or more selected products could not be found or are not published',
      );
    }

    const dtoById = new Map<string, PublicProductDto>();
    for (const doc of docs) {
      const dto = mapProductToPublicDto(doc);
      dtoById.set(dto.id, dto);
    }

    // Preserve requested order
    const orderedProducts: PublicProductDto[] = [];
    for (const id of productIds) {
      const item = dtoById.get(id);
      if (item) {
        orderedProducts.push(item);
      }
    }

    // Reject incompatible top-level product categories
    const categoryIds = new Set(orderedProducts.map((p) => p.category.id));
    if (categoryIds.size > 1) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        'Selected products belong to different categories and cannot be compared side by side.',
        [{ field: 'productIds', message: 'INCOMPATIBLE_CATEGORIES' }],
      );
    }

    const specificationRows = this.buildDynamicSpecificationRows(orderedProducts);

    return {
      products: orderedProducts,
      maxProducts: MAX_COMPARE_PRODUCTS,
      category: orderedProducts[0]?.category ?? null,
      specificationRows,
    };
  }

  private buildDynamicSpecificationRows(
    products: readonly PublicProductDto[],
  ): readonly ComparisonSpecRow[] {
    interface RowMeta {
      readonly key: string;
      label: string;
      group: string;
      values: Record<string, string | null>;
    }

    const rowMap = new Map<string, RowMeta>();

    const ensureRow = (key: string, label: string, group: string): RowMeta => {
      const existing = rowMap.get(key);
      if (existing) {
        return existing;
      }
      const created: RowMeta = { key, label, group, values: {} };
      rowMap.set(key, created);
      return created;
    };

    for (const product of products) {
      for (const spec of product.specifications ?? []) {
        const normalizedKey = spec.key.trim().toLowerCase();
        if (!normalizedKey) {
          continue;
        }
        const row = ensureRow(normalizedKey, spec.label, spec.group || 'General');
        row.values[product.id] = spec.value?.trim() || null;
      }

      for (const [attrKey, attrVal] of Object.entries(product.attributes ?? {})) {
        const normalizedKey = attrKey.trim().toLowerCase();
        if (!normalizedKey) {
          continue;
        }
        const row = ensureRow(
          normalizedKey,
          attrKey.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
          'Attributes',
        );
        if (row.values[product.id] === undefined) {
          row.values[product.id] = attrVal?.trim() || null;
        }
      }
    }

    return Array.from(rowMap.values()).map((meta) => {
      const completeValues: Record<string, string | null> = {};
      const distinct = new Set<string>();
      for (const p of products) {
        const val = meta.values[p.id] ?? null;
        completeValues[p.id] = val;
        distinct.add((val ?? '').toLowerCase());
      }

      return {
        key: meta.key,
        label: meta.label,
        group: meta.group,
        valuesByProductId: completeValues,
        hasDifference: products.length > 1 && distinct.size > 1,
      };
    });
  }
}

export const comparisonService = new ComparisonService();
