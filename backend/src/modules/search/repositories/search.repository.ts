import type { PipelineStage, Types } from 'mongoose';
import { buildPaginationMeta } from '../../../utils/pagination.util';
import { BrandModel } from '../../brands/models/brand.model';
import { CategoryModel } from '../../categories/models/category.model';
import { ProductModel } from '../../products/models/product.model';
import {
  mapProductToPublicDto,
  type LeanProductRecord,
} from '../../products/repositories/product.repository';
import type { ProductSortOption } from '../../products/types/product.types';
import type {
  SearchFacetAttributeGroup,
  SearchFacetItem,
  SearchFacetsData,
  SearchQueryInput,
  SearchResponseData,
  SearchSuggestionCategory,
  SearchSuggestionProduct,
  SearchSuggestionsData,
} from '../types/search.types';

const POPULAR_SEARCH_TERMS: readonly string[] = [
  'Wireless Headphones',
  '5G Smartphone',
  'Laptop',
  'Espresso Maker',
  'Running Shoes',
  'Smartwatch',
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function tokenizeQuery(query: string): readonly string[] {
  if (!query) {
    return [];
  }
  return query
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 0)
    .slice(0, 6);
}

export class SearchRepository {
  private async buildTokenConditions(
    tokens: readonly string[],
  ): Promise<readonly Record<string, unknown>[]> {
    if (tokens.length === 0) {
      return [];
    }

    const tokenConditions: Record<string, unknown>[] = [];

    for (const token of tokens) {
      const pattern = new RegExp(escapeRegex(token), 'i');

      const [matchingBrands, matchingCategories] = await Promise.all([
        BrandModel.find({ name: pattern, status: 'active' }).select('_id').lean(),
        CategoryModel.find({ name: pattern, status: 'active' }).select('_id').lean(),
      ]);

      const brandIds = matchingBrands.map((b) => b._id);
      const categoryIds = matchingCategories.map((c) => c._id);

      const orClauses: Record<string, unknown>[] = [
        { name: pattern },
        { sku: pattern },
        { shortDescription: pattern },
        { tags: pattern },
        { searchKeywords: pattern },
      ];

      if (brandIds.length > 0) {
        orClauses.push({ brand: { $in: brandIds } });
      }
      if (categoryIds.length > 0) {
        orClauses.push({ category: { $in: categoryIds } }, { subcategory: { $in: categoryIds } });
      }

      tokenConditions.push({ $or: orClauses });
    }

    return tokenConditions;
  }

  private async resolveCategoryIds(slugs: readonly string[]): Promise<readonly Types.ObjectId[]> {
    if (slugs.length === 0) {
      return [];
    }

    const matched = await CategoryModel.find({ slug: { $in: slugs }, status: 'active' })
      .select('_id subcategories')
      .lean();

    const ids = new Set<string>();
    const objectIds: Types.ObjectId[] = [];

    for (const cat of matched) {
      const idStr = String(cat._id);
      if (!ids.has(idStr)) {
        ids.add(idStr);
        objectIds.push(cat._id);
      }
      for (const subId of cat.subcategories ?? []) {
        const subStr = String(subId);
        if (!ids.has(subStr)) {
          ids.add(subStr);
          objectIds.push(subId);
        }
      }
    }

    return objectIds;
  }

  private async resolveBrandIds(slugs: readonly string[]): Promise<readonly Types.ObjectId[]> {
    if (slugs.length === 0) {
      return [];
    }
    const matched = await BrandModel.find({ slug: { $in: slugs }, status: 'active' })
      .select('_id')
      .lean();
    return matched.map((b) => b._id);
  }

  private async buildBaseMatch(
    query: SearchQueryInput,
    options: { includeCategoryAndBrand?: boolean; includePrice?: boolean } = {},
  ): Promise<{ match: Record<string, unknown>; forceEmpty: boolean }> {
    const { includeCategoryAndBrand = true, includePrice = true } = options;

    const conditions: Record<string, unknown>[] = [{ publicationStatus: 'published' }];

    if (query.availability) {
      conditions.push({
        status:
          query.availability === 'out_of_stock' ? { $in: ['active', 'out_of_stock'] } : 'active',
        availability: query.availability,
      });
    } else if (query.includeOutOfStock) {
      conditions.push({ status: { $in: ['active', 'out_of_stock'] } });
    } else {
      conditions.push({ status: 'active', availability: { $ne: 'out_of_stock' } });
    }

    const tokens = tokenizeQuery(query.q);
    if (tokens.length > 0) {
      const tokenConditions = await this.buildTokenConditions(tokens);
      conditions.push(...tokenConditions);
    }

    if (includeCategoryAndBrand && query.categories.length > 0) {
      const catIds = await this.resolveCategoryIds(query.categories);
      if (catIds.length === 0) {
        return { match: {}, forceEmpty: true };
      }
      conditions.push({
        $or: [{ category: { $in: catIds } }, { subcategory: { $in: catIds } }],
      });
    }

    if (includeCategoryAndBrand && query.brands.length > 0) {
      const brandIds = await this.resolveBrandIds(query.brands);
      if (brandIds.length === 0) {
        return { match: {}, forceEmpty: true };
      }
      conditions.push({ brand: { $in: brandIds } });
    }

    if (includePrice && (query.minPrice !== undefined || query.maxPrice !== undefined)) {
      const range: Record<string, number> = {};
      if (query.minPrice !== undefined) range['$gte'] = query.minPrice;
      if (query.maxPrice !== undefined) range['$lte'] = query.maxPrice;
      conditions.push({ 'pricing.sellingPrice': range });
    }

    if (query.minRating !== undefined) {
      conditions.push({ 'rating.average': { $gte: query.minRating } });
    }

    if (query.minDiscount !== undefined) {
      conditions.push({ 'pricing.discountPercentage': { $gte: query.minDiscount } });
    }

    if (query.featured !== undefined) {
      conditions.push({ isFeatured: query.featured });
    }

    for (const [attrKey, attrVal] of Object.entries(query.attributes)) {
      conditions.push({
        [`attributes.${attrKey}`]: new RegExp(`^${escapeRegex(attrVal)}$`, 'i'),
      });
    }

    return { match: { $and: conditions }, forceEmpty: false };
  }

  private resolveSortStage(
    sort: ProductSortOption,
    hasSearchTerm: boolean,
  ): Record<string, 1 | -1> {
    switch (sort) {
      case 'price_asc':
        return { 'pricing.sellingPrice': 1, _id: 1 };
      case 'price_desc':
        return { 'pricing.sellingPrice': -1, _id: -1 };
      case 'newest':
        return { publishedAt: -1, createdAt: -1 };
      case 'oldest':
        return { publishedAt: 1, createdAt: 1 };
      case 'rating':
        return { 'rating.average': -1, 'rating.count': -1 };
      case 'discount':
        return { 'pricing.discountPercentage': -1, popularityScore: -1 };
      case 'best_selling':
        return { isBestSeller: -1, popularityScore: -1 };
      case 'relevance':
        return hasSearchTerm
          ? { relevanceScore: -1, popularityScore: -1 }
          : { popularityScore: -1, 'rating.average': -1 };
      case 'popularity':
      default:
        return { popularityScore: -1, 'rating.average': -1 };
    }
  }

  private async runFacetAggregation(match: Record<string, unknown>): Promise<SearchFacetsData> {
    interface AggFacetResult {
      categoryCounts: { _id: Types.ObjectId; count: number }[];
      brandCounts: { _id: Types.ObjectId; count: number }[];
      priceStats: { min: number; max: number }[];
      attributeCounts: { _id: { key: string; value: string }; count: number }[];
    }

    const pipeline: PipelineStage[] = [
      { $match: match },
      {
        $facet: {
          categoryCounts: [{ $group: { _id: '$category', count: { $sum: 1 } } }],
          brandCounts: [{ $group: { _id: '$brand', count: { $sum: 1 } } }],
          priceStats: [
            {
              $group: {
                _id: null,
                min: { $min: '$pricing.sellingPrice' },
                max: { $max: '$pricing.sellingPrice' },
              },
            },
          ],
          attributeCounts: [
            { $project: { attrArray: { $objectToArray: { $ifNull: ['$attributes', {}] } } } },
            { $unwind: '$attrArray' },
            {
              $group: {
                _id: { key: '$attrArray.k', value: '$attrArray.v' },
                count: { $sum: 1 },
              },
            },
            { $sort: { count: -1, '_id.value': 1 } },
          ],
        },
      },
    ];

    const [facetRaw] = await ProductModel.aggregate<AggFacetResult>(pipeline);
    if (!facetRaw) {
      return {
        categories: [],
        brands: [],
        priceRange: { min: 0, max: 0 },
        attributes: [],
      };
    }

    const categoryIds = facetRaw.categoryCounts.map((item) => item._id).filter(Boolean);
    const brandIds = facetRaw.brandCounts.map((item) => item._id).filter(Boolean);

    const [categoryDocs, brandDocs] = await Promise.all([
      categoryIds.length > 0
        ? CategoryModel.find({ _id: { $in: categoryIds }, status: 'active' })
            .select('name slug')
            .lean()
        : Promise.resolve([]),
      brandIds.length > 0
        ? BrandModel.find({ _id: { $in: brandIds }, status: 'active' })
            .select('name slug')
            .lean()
        : Promise.resolve([]),
    ]);

    const categoryById = new Map(categoryDocs.map((c) => [String(c._id), c]));
    const brandById = new Map(brandDocs.map((b) => [String(b._id), b]));

    const categories: SearchFacetItem[] = facetRaw.categoryCounts
      .map((entry) => {
        const doc = categoryById.get(String(entry._id));
        if (!doc) return null;
        return {
          id: String(doc._id),
          name: doc.name,
          slug: doc.slug,
          count: entry.count,
        };
      })
      .filter((item): item is SearchFacetItem => item !== null)
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

    const brands: SearchFacetItem[] = facetRaw.brandCounts
      .map((entry) => {
        const doc = brandById.get(String(entry._id));
        if (!doc) return null;
        return {
          id: String(doc._id),
          name: doc.name,
          slug: doc.slug,
          count: entry.count,
        };
      })
      .filter((item): item is SearchFacetItem => item !== null)
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

    const attrMap = new Map<string, { value: string; count: number }[]>();
    for (const item of facetRaw.attributeCounts) {
      const key = item._id.key;
      const value = String(item._id.value);
      if (!key || !value) continue;
      const list = attrMap.get(key) ?? [];
      if (list.length < 8) {
        list.push({ value, count: item.count });
        attrMap.set(key, list);
      }
    }

    const attributes: SearchFacetAttributeGroup[] = Array.from(attrMap.entries())
      .slice(0, 6)
      .map(([key, values]) => ({ key, values }));

    const stats = facetRaw.priceStats[0];

    return {
      categories,
      brands,
      priceRange: {
        min: stats ? Math.floor(stats.min) : 0,
        max: stats ? Math.ceil(stats.max) : 0,
      },
      attributes,
    };
  }

  public async searchProducts(query: SearchQueryInput): Promise<SearchResponseData> {
    const [{ match, forceEmpty }, { match: facetMatch, forceEmpty: forceFacetEmpty }] =
      await Promise.all([
        this.buildBaseMatch(query, { includeCategoryAndBrand: true, includePrice: true }),
        this.buildBaseMatch(query, { includeCategoryAndBrand: false, includePrice: false }),
      ]);

    if (forceEmpty) {
      const emptyFacets = forceFacetEmpty
        ? { categories: [], brands: [], priceRange: { min: 0, max: 0 }, attributes: [] }
        : await this.runFacetAggregation(facetMatch);
      return {
        query: query.q,
        products: [],
        pagination: buildPaginationMeta(query.page, query.limit, 0),
        facets: emptyFacets,
        relatedCategories: emptyFacets.categories.slice(0, 4).map((c) => ({
          id: c.id,
          name: c.name,
          slug: c.slug,
        })),
      };
    }

    const tokens = tokenizeQuery(query.q);
    const hasSearch = tokens.length > 0;
    const sortStage = this.resolveSortStage(query.sort, hasSearch);

    const productPipeline: PipelineStage[] = [{ $match: match }];

    if (hasSearch && query.sort === 'relevance') {
      const fullPattern = new RegExp(escapeRegex(query.q), 'i');
      const primaryTokenPattern = new RegExp(escapeRegex(tokens[0]!), 'i');
      productPipeline.push({
        $addFields: {
          relevanceScore: {
            $add: [
              { $cond: [{ $regexMatch: { input: '$name', regex: fullPattern } }, 50, 0] },
              { $cond: [{ $regexMatch: { input: '$name', regex: primaryTokenPattern } }, 20, 0] },
              { $cond: [{ $regexMatch: { input: '$sku', regex: fullPattern } }, 40, 0] },
              { $cond: [{ $eq: ['$isFeatured', true] }, 5, 0] },
            ],
          },
        },
      });
    }

    productPipeline.push(
      { $sort: sortStage },
      {
        $project: {
          'pricing.costPrice': 0,
          'pricing.minimumSellingPrice': 0,
          internalMetadata: 0,
        },
      },
      {
        $facet: {
          items: [{ $skip: query.skip }, { $limit: query.limit }],
          total: [{ $count: 'count' }],
        },
      },
    );

    const [productAgg, facets] = await Promise.all([
      ProductModel.aggregate<{ items: LeanProductRecord[]; total: { count: number }[] }>(
        productPipeline,
      ),
      this.runFacetAggregation(facetMatch),
    ]);

    const aggRow = productAgg[0];
    const rawItems = aggRow?.items ?? [];
    const totalProducts = aggRow?.total[0]?.count ?? 0;

    // Populate brand, category, subcategory references cleanly
    const populatedItems = (await ProductModel.populate(rawItems, [
      { path: 'brand', select: 'name slug' },
      { path: 'category', select: 'name slug' },
      { path: 'subcategory', select: 'name slug' },
    ])) as unknown as LeanProductRecord[];

    const products = populatedItems.map(mapProductToPublicDto);
    const relatedCategories = facets.categories.slice(0, 4).map((c) => ({
      id: c.id,
      name: c.name,
      slug: c.slug,
    }));

    return {
      query: query.q,
      products,
      pagination: buildPaginationMeta(query.page, query.limit, totalProducts),
      facets,
      relatedCategories,
    };
  }

  public async getFilterOptions(query: SearchQueryInput): Promise<SearchFacetsData> {
    const { match, forceEmpty } = await this.buildBaseMatch(query, {
      includeCategoryAndBrand: false,
      includePrice: false,
    });
    if (forceEmpty) {
      return { categories: [], brands: [], priceRange: { min: 0, max: 0 }, attributes: [] };
    }
    return this.runFacetAggregation(match);
  }

  public async getSuggestions(query: string): Promise<SearchSuggestionsData> {
    const tokens = tokenizeQuery(query);
    if (tokens.length === 0) {
      const topCategories = await CategoryModel.find({ status: 'active', parentCategory: null })
        .select('name slug')
        .sort({ displayOrder: 1 })
        .limit(4)
        .lean();

      return {
        query: '',
        products: [],
        categories: topCategories.map((c) => ({
          id: String(c._id),
          name: c.name,
          slug: c.slug,
        })),
        popularSearches: POPULAR_SEARCH_TERMS,
      };
    }

    const tokenConditions = await this.buildTokenConditions(tokens);
    const categoryPattern = new RegExp(escapeRegex(tokens[0]!), 'i');

    const [productDocs, categoryDocs] = await Promise.all([
      ProductModel.find({
        status: 'active',
        publicationStatus: 'published',
        $and: [...tokenConditions],
      })
        .select('name slug brand pricing.sellingPrice pricing.originalPrice mainImage.url')
        .populate('brand', 'name')
        .sort({ popularityScore: -1 })
        .limit(6)
        .lean(),
      CategoryModel.find({ status: 'active', name: categoryPattern })
        .select('name slug')
        .sort({ displayOrder: 1 })
        .limit(4)
        .lean(),
    ]);

    const products: SearchSuggestionProduct[] = productDocs.map((doc) => {
      const brandObj = doc.brand as unknown as { name?: string } | null;
      return {
        id: String(doc._id),
        name: doc.name,
        slug: doc.slug,
        brandName: brandObj?.name ?? '',
        sellingPrice: doc.pricing.sellingPrice,
        originalPrice: doc.pricing.originalPrice,
        thumbnailUrl: doc.mainImage.url,
      };
    });

    const categories: SearchSuggestionCategory[] = categoryDocs.map((cat) => ({
      id: String(cat._id),
      name: cat.name,
      slug: cat.slug,
    }));

    return {
      query,
      products,
      categories,
      popularSearches: POPULAR_SEARCH_TERMS.filter((term) =>
        term.toLowerCase().includes(query.toLowerCase()),
      ).slice(0, 4),
    };
  }
}

export const searchRepository = new SearchRepository();
