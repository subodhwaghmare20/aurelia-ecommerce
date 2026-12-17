import crypto from 'node:crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../app';
import { databaseConfig } from '../../../config/database.config';
import { BrandModel } from '../../../modules/brands/models/brand.model';
import { CategoryModel } from '../../../modules/categories/models/category.model';
import { ProductModel } from '../../../modules/products/models/product.model';
import { SearchAnalyticsModel } from '../../../modules/search/models/search-analytics.model';
import { publicCatalogCache } from '../../seo/services/public-catalog-cache.service';

const app = createApp();
const runTag = crypto.randomBytes(3).toString('hex');

interface ApiEnvelope<T> {
  readonly success: boolean;
  readonly message: string;
  readonly data: T;
}

async function cleanupCatalog(): Promise<void> {
  publicCatalogCache.invalidatePrefix('');
  await Promise.all([
    SearchAnalyticsModel.deleteMany({}),
    ProductModel.deleteMany({}),
    CategoryModel.deleteMany({}),
    BrandModel.deleteMany({}),
  ]);
}

async function seedCatalogFixture(): Promise<{
  readonly parentCategoryId: string;
  readonly childCategoryId: string;
  readonly childCategorySlug: string;
  readonly brandId: string;
  readonly brandSlug: string;
  readonly phoneId: string;
  readonly phoneSlug: string;
  readonly tabletId: string;
}> {
  const parentCat = await CategoryModel.create({
    name: 'Electronics QA',
    slug: `electronics-qa-${runTag}`,
    description: 'Electronics parent category',
    image: { url: '/images/categories/electronics.svg', alt: 'Electronics' },
    status: 'active',
    displayOrder: 1,
  });

  const childCat = await CategoryModel.create({
    name: 'Smartphones QA',
    slug: `smartphones-qa-${runTag}`,
    description: 'Smartphones child category',
    image: { url: '/images/categories/electronics.svg', alt: 'Smartphones' },
    parentCategory: parentCat._id,
    status: 'active',
    displayOrder: 2,
  });

  const brand = await BrandModel.create({
    name: 'AureliaTech QA',
    slug: `aureliatech-qa-${runTag}`,
    description: 'Flagship QA brand',
    status: 'active',
    displayOrder: 1,
  });

  const phone = await ProductModel.create({
    name: 'Aurelia Quantum Pro Phone',
    slug: `aurelia-quantum-pro-${runTag}`,
    sku: `QA-PHONE-${runTag}`,
    shortDescription: 'OLED flagship smartphone with triple camera',
    fullDescription: 'Detailed specification for Aurelia Quantum Pro flagship device',
    brand: brand._id,
    category: childCat._id,
    status: 'active',
    publicationStatus: 'published',
    availability: 'in_stock',
    stockCount: 15,
    isFeatured: true,
    isTrending: true,
    isBestSeller: true,
    isNewArrival: true,
    pricing: {
      sellingPrice: 49999,
      originalPrice: 59999,
      costPrice: 31000,
      minimumSellingPrice: 45000,
      discountPercentage: 17,
      taxPercentage: 18,
      taxInclusive: true,
      currency: 'INR',
    },
    mainImage: {
      url: '/images/products/smartphone-main.svg',
      publicId: `phone-${runTag}`,
      alt: 'Quantum Pro',
      width: 400,
      height: 400,
    },
    galleryImages: [
      {
        url: '/images/products/smartphone-main.svg',
        publicId: `phone-${runTag}`,
        alt: 'Quantum Pro',
        width: 400,
        height: 400,
      },
    ],
    tags: ['smartphone', 'oled', '5g'],
  });

  const tablet = await ProductModel.create({
    name: 'Aurelia Canvas Slate Tablet',
    slug: `aurelia-canvas-slate-${runTag}`,
    sku: `QA-TAB-${runTag}`,
    shortDescription: 'Lightweight digital stylus tablet',
    fullDescription: 'High refresh rate creator tablet',
    brand: brand._id,
    category: parentCat._id,
    status: 'active',
    publicationStatus: 'published',
    availability: 'in_stock',
    stockCount: 8,
    pricing: {
      sellingPrice: 29999,
      originalPrice: 34999,
      costPrice: 19000,
      minimumSellingPrice: 26000,
      discountPercentage: 14,
      taxPercentage: 18,
      taxInclusive: true,
      currency: 'INR',
    },
    mainImage: {
      url: '/images/products/tablet-main.svg',
      publicId: `tablet-${runTag}`,
      alt: 'Canvas Slate',
      width: 400,
      height: 400,
    },
    galleryImages: [
      {
        url: '/images/products/tablet-main.svg',
        publicId: `tablet-${runTag}`,
        alt: 'Canvas Slate',
        width: 400,
        height: 400,
      },
    ],
    tags: ['tablet', 'stylus'],
  });

  // Unpublished product must stay hidden from public product/search APIs
  await ProductModel.create({
    name: 'Aurelia Internal Prototype',
    slug: `aurelia-prototype-${runTag}`,
    sku: `QA-UNPUB-${runTag}`,
    shortDescription: 'Unpublished prototype',
    fullDescription: 'Internal unpublished item',
    brand: brand._id,
    category: parentCat._id,
    status: 'active',
    publicationStatus: 'unpublished',
    availability: 'in_stock',
    stockCount: 3,
    pricing: {
      sellingPrice: 99999,
      originalPrice: 99999,
      costPrice: 60000,
      minimumSellingPrice: 90000,
      discountPercentage: 0,
      taxPercentage: 18,
      taxInclusive: true,
      currency: 'INR',
    },
    mainImage: {
      url: '/images/products/laptop.svg',
      publicId: `unpub-${runTag}`,
      alt: 'Internal Prototype',
      width: 400,
      height: 400,
    },
  });

  publicCatalogCache.invalidatePrefix('');

  return {
    parentCategoryId: parentCat._id.toString(),
    childCategoryId: childCat._id.toString(),
    childCategorySlug: childCat.slug,
    brandId: brand._id.toString(),
    brandSlug: brand.slug,
    phoneId: phone._id.toString(),
    phoneSlug: phone.slug,
    tabletId: tablet._id.toString(),
  };
}

describe('Module 24 Public Catalog, Categories, Brands & Search API Integration', () => {
  beforeAll(async () => {
    await mongoose.connect(databaseConfig.uri, databaseConfig.options);
    await Promise.all([
      CategoryModel.syncIndexes(),
      BrandModel.syncIndexes(),
      ProductModel.syncIndexes(),
    ]);
    await cleanupCatalog();
  });

  afterAll(async () => {
    await cleanupCatalog();
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await cleanupCatalog();
  });

  it('serves category tree, slug details, and category products while rejecting missing slugs cleanly', async () => {
    const seeded = await seedCatalogFixture();

    const listRes = await request(app).get('/api/v1/categories').expect(200);
    expect(
      (listRes.body as ApiEnvelope<{ readonly categories: unknown[] }>).data.categories.length,
    ).toBeGreaterThanOrEqual(1);

    const treeRes = await request(app).get('/api/v1/categories/tree').expect(200);
    const treeBody = treeRes.body as ApiEnvelope<{ readonly categories: unknown[] }>;
    expect(treeBody.success).toBe(true);
    expect(treeBody.data.categories.length).toBeGreaterThanOrEqual(1);

    const slugRes = await request(app)
      .get(`/api/v1/categories/slug/${seeded.childCategorySlug}`)
      .expect(200);
    const slugBody = slugRes.body as ApiEnvelope<{ readonly category: { readonly slug: string } }>;
    expect(slugBody.data.category.slug).toBe(seeded.childCategorySlug);

    const catProductsRes = await request(app)
      .get(`/api/v1/categories/${seeded.childCategoryId}/products`)
      .expect(200);
    expect(
      (catProductsRes.body as ApiEnvelope<{ readonly products: unknown[] }>).data.products.length,
    ).toBe(1);

    await request(app).get(`/api/v1/categories/slug/nonexistent-cat-${runTag}`).expect(404);
    await request(app).get('/api/v1/categories/invalid-id-format').expect(404);
  });

  it('serves brands, brand slug details, and brand products accurately', async () => {
    const seeded = await seedCatalogFixture();

    const listRes = await request(app).get('/api/v1/brands').expect(200);
    expect(
      (listRes.body as ApiEnvelope<{ readonly brands: unknown[] }>).data.brands.length,
    ).toBeGreaterThanOrEqual(1);

    const slugRes = await request(app).get(`/api/v1/brands/slug/${seeded.brandSlug}`).expect(200);
    const slugBody = slugRes.body as ApiEnvelope<{ readonly brand: { readonly slug: string } }>;
    expect(slugBody.data.brand.slug).toBe(seeded.brandSlug);

    const brandProductsRes = await request(app)
      .get(`/api/v1/brands/${seeded.brandId}/products`)
      .expect(200);
    expect(
      (brandProductsRes.body as ApiEnvelope<{ readonly products: unknown[] }>).data.products.length,
    ).toBe(2);

    await request(app).get(`/api/v1/brands/slug/nonexistent-brand-${runTag}`).expect(404);
    await request(app).get('/api/v1/brands/invalid-id-format').expect(404);
  });

  it('lists published products with sorting/filtering, excludes unpublished items, redacts costPrice, and rejects invalid queries', async () => {
    const seeded = await seedCatalogFixture();

    const listRes = await request(app)
      .get('/api/v1/products?sort=price_asc&page=1&limit=10')
      .expect(200);
    const listData = (
      listRes.body as ApiEnvelope<{
        readonly products: readonly {
          readonly slug: string;
          readonly pricing: { readonly sellingPrice: number; readonly costPrice?: number };
        }[];
        readonly pagination: { readonly totalProducts: number };
      }>
    ).data;

    expect(listData.products.length).toBe(2);
    expect(listData.pagination.totalProducts).toBe(2);
    expect(listData.products[0]?.pricing.sellingPrice).toBe(29999);
    expect(listData.products[1]?.pricing.sellingPrice).toBe(49999);
    // Security check: internal costPrice must never leak via public product endpoints
    expect(listData.products[0]?.pricing.costPrice).toBeUndefined();

    await request(app).get('/api/v1/products/featured').expect(200);
    await request(app).get('/api/v1/products/trending').expect(200);
    await request(app).get('/api/v1/products/best-sellers').expect(200);
    await request(app).get('/api/v1/products/new-arrivals').expect(200);
    await request(app).get(`/api/v1/products/related/${seeded.phoneId}`).expect(200);

    const bySlug = await request(app).get(`/api/v1/products/slug/${seeded.phoneSlug}`).expect(200);
    const slugProduct = bySlug.body as ApiEnvelope<{
      readonly product: {
        readonly slug: string;
        readonly pricing: { readonly costPrice?: number };
      };
    }>;
    expect(slugProduct.data.product.slug).toBe(seeded.phoneSlug);
    expect(slugProduct.data.product.pricing.costPrice).toBeUndefined();

    // Unpublished product must not be exposed by slug
    await request(app).get(`/api/v1/products/slug/aurelia-prototype-${runTag}`).expect(404);
    await request(app).get('/api/v1/products/not-an-object-id').expect(400);
    await request(app).get('/api/v1/products?sort=invalid_sort_key').expect(400);
  });

  it('executes product search, suggestions, filter options, and analytics recording against MongoDB', async () => {
    await seedCatalogFixture();

    const searchRes = await request(app)
      .get('/api/v1/search?q=Quantum&sort=price_desc&minPrice=10000&maxPrice=70000')
      .expect(200);
    const searchData = (
      searchRes.body as ApiEnvelope<{
        readonly products: readonly { readonly name: string }[];
        readonly pagination: { readonly totalProducts: number };
      }>
    ).data;
    expect(searchData.products.some((item) => item.name.includes('Quantum'))).toBe(true);

    const suggestRes = await request(app).get('/api/v1/search/suggestions?q=Quantum').expect(200);
    const suggestData = (suggestRes.body as ApiEnvelope<{ readonly products: unknown[] }>).data;
    expect(suggestData.products.length).toBeGreaterThanOrEqual(1);

    const filtersRes = await request(app).get('/api/v1/search/filters').expect(200);
    expect((filtersRes.body as ApiEnvelope<unknown>).success).toBe(true);

    const analyticsRes = await request(app)
      .post('/api/v1/search/analytics')
      .send({
        eventType: 'search',
        query: 'Quantum Phone',
        resultCount: 1,
        filterKeys: ['brand'],
      })
      .expect(200);
    expect((analyticsRes.body as ApiEnvelope<{ readonly recorded: boolean }>).data.recorded).toBe(
      true,
    );
  });
});
