import crypto from 'node:crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../app';
import { databaseConfig } from '../../../config/database.config';
import { BrandModel } from '../../../modules/brands/models/brand.model';
import { CategoryModel } from '../../../modules/categories/models/category.model';
import { ProductModel } from '../../../modules/products/models/product.model';
import { RefreshSessionModel } from '../../../modules/users/models/refresh-session.model';
import { UserModel } from '../../../modules/users/models/user.model';
import { performanceMonitorService } from '../../performance/services/performance-monitor.service';
import { publicCatalogCache } from '../services/public-catalog-cache.service';

const app = createApp();
const runTag = crypto.randomBytes(3).toString('hex');

interface ApiEnvelope<T> {
  readonly success: boolean;
  readonly message: string;
  readonly data: T;
}

function asEnvelope<T>(body: unknown): ApiEnvelope<T> {
  return body as ApiEnvelope<T>;
}

async function createUserAgent(role: 'customer' | 'super_admin') {
  const email = `mod23-${role}-${runTag}-${crypto.randomBytes(2).toString('hex')}@mod23.local`;
  const password = 'Mod23Strong!Password9';
  const agent = request.agent(app);

  const reg = await agent.post('/api/v1/auth/register').send({
    firstName: 'Mod23',
    lastName: role,
    email,
    mobileNumber: `+9195${Math.floor(10000000 + Math.random() * 89999999)}`,
    password,
    confirmPassword: password,
    acceptedTerms: true,
  });
  expect(reg.status).toBe(201);

  const doc = await UserModel.findOne({ email }).exec();
  await UserModel.updateOne(
    { _id: doc!._id },
    { $set: { emailVerified: true, roles: [role], activatedAt: new Date() } },
  ).exec();

  const login = await agent.post('/api/v1/auth/login').send({ identifier: email, password });
  expect(login.status).toBe(200);
  const csrfToken = asEnvelope<{ csrfToken: string }>(login.body).data.csrfToken;
  return { agent, csrfToken, userId: doc!._id.toString() };
}

async function cleanupDb(): Promise<void> {
  publicCatalogCache.invalidateAll();
  publicCatalogCache.resetMetrics();
  performanceMonitorService.reset();
  await Promise.all([
    ProductModel.deleteMany({}),
    CategoryModel.deleteMany({}),
    BrandModel.deleteMany({}),
    RefreshSessionModel.deleteMany({}),
    UserModel.deleteMany({}),
  ]);
}

describe('Module 23: SEO, Sitemaps, Public Caching & Performance Telemetry', () => {
  beforeAll(async () => {
    await mongoose.connect(databaseConfig.uri, databaseConfig.options);
    await cleanupDb();
  });

  afterAll(async () => {
    await cleanupDb();
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await cleanupDb();
  });

  it('serves production-safe robots.txt and dynamic XML sitemaps excluding unpublished or archived entries', async () => {
    const activeCat = await CategoryModel.create({
      name: 'Smart Audio',
      slug: `smart-audio-${runTag}`,
      description: 'Wireless speakers and ANC headphones',
      image: { url: '/images/categories/electronics.svg', alt: 'Smart Audio' },
      status: 'active',
      displayOrder: 1,
    });
    await CategoryModel.create({
      name: 'Hidden Archive Cat',
      slug: `hidden-cat-${runTag}`,
      description: 'Archived category',
      image: { url: '/images/categories/electronics.svg', alt: 'Hidden' },
      status: 'active',
      isArchived: true,
      displayOrder: 2,
    });

    const activeBrand = await BrandModel.create({
      name: 'Aurelia Acoustics',
      slug: `aurelia-acoustics-${runTag}`,
      description: 'Studio sound equipment',
      status: 'active',
      displayOrder: 1,
    });
    await BrandModel.create({
      name: 'Paused Brand',
      slug: `paused-brand-${runTag}`,
      description: 'Inactive brand',
      status: 'inactive',
      displayOrder: 2,
    });

    await ProductModel.create({
      name: 'Published Headphones',
      slug: `published-headphones-${runTag}`,
      sku: `MOD23-PUB-${runTag}`,
      shortDescription: 'Active published product',
      fullDescription: 'Full active product specification',
      brand: activeBrand._id,
      category: activeCat._id,
      status: 'active',
      publicationStatus: 'published',
      availability: 'in_stock',
      stockCount: 12,
      pricing: {
        sellingPrice: 4999,
        originalPrice: 6999,
        costPrice: 3000,
        minimumSellingPrice: 4000,
        discountPercentage: 29,
        taxPercentage: 18,
        taxInclusive: true,
        currency: 'INR',
      },
      mainImage: {
        url: '/images/products/headphones.svg',
        publicId: `pub-hp-${runTag}`,
        alt: 'Published Headphones',
        width: 400,
        height: 400,
      },
    });
    await ProductModel.create({
      name: 'Draft Prototype',
      slug: `draft-prototype-${runTag}`,
      sku: `MOD23-DFT-${runTag}`,
      shortDescription: 'Unpublished draft',
      fullDescription: 'Not public',
      brand: activeBrand._id,
      category: activeCat._id,
      status: 'draft',
      publicationStatus: 'unpublished',
      availability: 'out_of_stock',
      stockCount: 0,
      pricing: {
        sellingPrice: 9999,
        originalPrice: 9999,
        costPrice: 6000,
        minimumSellingPrice: 8000,
        discountPercentage: 0,
        taxPercentage: 18,
        taxInclusive: true,
        currency: 'INR',
      },
      mainImage: {
        url: '/images/products/headphones.svg',
        publicId: `dft-hp-${runTag}`,
        alt: 'Draft',
        width: 400,
        height: 400,
      },
    });

    const robotsRes = await request(app).get('/robots.txt');
    expect(robotsRes.status).toBe(200);
    expect(robotsRes.headers['content-type']).toContain('text/plain');
    expect(robotsRes.text).toContain('Disallow: /admin');
    expect(robotsRes.text).toContain('Disallow: /checkout');
    expect(robotsRes.text).toContain('Disallow: /account');
    expect(robotsRes.text).toContain('Disallow: /search');
    expect(robotsRes.text).toContain('Sitemap:');

    const indexRes = await request(app).get('/sitemap.xml');
    expect(indexRes.status).toBe(200);
    expect(indexRes.headers['content-type']).toContain('xml');
    expect(indexRes.text).toContain('<sitemapindex');
    expect(indexRes.text).toContain('/sitemaps/static.xml');
    expect(indexRes.text).toContain('/sitemaps/categories.xml');
    expect(indexRes.text).toContain('/sitemaps/brands.xml');
    expect(indexRes.text).toContain('/sitemaps/products-1.xml');

    const [catXml, brandXml, prodXml] = await Promise.all([
      request(app).get('/sitemaps/categories.xml'),
      request(app).get('/sitemaps/brands.xml'),
      request(app).get('/sitemaps/products-1.xml'),
    ]);

    expect(catXml.status).toBe(200);
    expect(catXml.text).toContain(`/products/category/smart-audio-${runTag}`);
    expect(catXml.text).not.toContain(`hidden-cat-${runTag}`);

    expect(brandXml.status).toBe(200);
    expect(brandXml.text).toContain(`/products/brand/aurelia-acoustics-${runTag}`);
    expect(brandXml.text).not.toContain(`paused-brand-${runTag}`);

    expect(prodXml.status).toBe(200);
    expect(prodXml.text).toContain(`/products/published-headphones-${runTag}`);
    expect(prodXml.text).not.toContain(`draft-prototype-${runTag}`);

    const missingSegment = await request(app).get('/sitemaps/products-999.xml');
    expect(missingSegment.status).toBe(404);
  });

  it('caches strictly public catalog responses, invalidates on admin changes, and never caches private routes', async () => {
    const cat = await CategoryModel.create({
      name: 'Workstations',
      slug: `workstations-${runTag}`,
      description: 'Laptops and monitors',
      image: { url: '/images/categories/electronics.svg', alt: 'Workstations' },
      status: 'active',
      displayOrder: 1,
    });
    const brand = await BrandModel.create({
      name: 'NovaTech',
      slug: `novatech-${runTag}`,
      description: 'Compute devices',
      status: 'active',
      displayOrder: 1,
    });
    const prod = await ProductModel.create({
      name: 'NovaBook Pro 14',
      slug: `novabook-pro-${runTag}`,
      sku: `MOD23-NB-${runTag}`,
      shortDescription: 'Initial short description',
      fullDescription: 'Laptop full details',
      brand: brand._id,
      category: cat._id,
      status: 'active',
      publicationStatus: 'published',
      availability: 'in_stock',
      stockCount: 8,
      pricing: {
        sellingPrice: 89999,
        originalPrice: 99999,
        costPrice: 65000,
        minimumSellingPrice: 80000,
        discountPercentage: 10,
        taxPercentage: 18,
        taxInclusive: true,
        currency: 'INR',
      },
      mainImage: {
        url: '/images/products/laptop.svg',
        publicId: `nb-pro-${runTag}`,
        alt: 'NovaBook Pro 14',
        width: 400,
        height: 400,
      },
    });

    const firstFetch = await request(app).get(`/api/v1/products/slug/novabook-pro-${runTag}`);
    expect(firstFetch.status).toBe(200);
    expect(firstFetch.headers['cache-control']).toContain('public');

    const secondFetch = await request(app).get(`/api/v1/products/slug/novabook-pro-${runTag}`);
    expect(secondFetch.status).toBe(200);
    expect(publicCatalogCache.getStats().hits).toBeGreaterThanOrEqual(1);

    // Update product via admin endpoint -> verifies automatic cache invalidation
    const superAdmin = await createUserAgent('super_admin');
    const patchRes = await superAdmin.agent
      .patch(`/api/v1/admin/products/${prod._id.toString()}`)
      .set('X-CSRF-Token', superAdmin.csrfToken)
      .send({
        name: 'NovaBook Pro 14',
        slug: `novabook-pro-${runTag}`,
        sku: `MOD23-NB-${runTag}`,
        shortDescription: 'Updated cached description after admin edit',
        fullDescription: 'Laptop full details updated',
        productType: 'physical',
        categoryId: cat._id.toString(),
        brandId: brand._id.toString(),
        pricing: {
          originalPrice: 99999,
          sellingPrice: 89999,
          discountType: 'percentage',
          discountValue: 10,
          costPrice: 65000,
          minimumSellingPrice: 80000,
          taxPercentage: 18,
          taxInclusive: true,
          currency: 'INR',
        },
        stockCount: 8,
        status: 'active',
        publicationStatus: 'published',
      });
    expect(patchRes.status).toBe(200);

    const postInvalidationFetch = await request(app).get(
      `/api/v1/products/slug/novabook-pro-${runTag}`,
    );
    expect(postInvalidationFetch.status).toBe(200);
    const dto = asEnvelope<{ product: { shortDescription: string } }>(postInvalidationFetch.body)
      .data.product;
    expect(dto.shortDescription).toBe('Updated cached description after admin edit');

    // Verify private routes strictly enforce no-store, private
    const profileRes = await superAdmin.agent.get('/api/v1/users/me');
    expect(profileRes.status).toBe(200);
    expect(profileRes.headers['cache-control']).toContain('no-store');
    expect(profileRes.headers['cache-control']).toContain('private');
  });

  it('records valid Web Vitals telemetry and protects admin performance & cache endpoints with RBAC', async () => {
    const validLcp = await request(app)
      .post('/api/v1/seo/vitals')
      .send({ metric: 'LCP', value: 1420 });
    expect(validLcp.status).toBe(200);

    const invalidMetric = await request(app)
      .post('/api/v1/seo/vitals')
      .send({ metric: 'SECRET_PII', value: 100 });
    expect(invalidMetric.status).toBe(400);

    const customer = await createUserAgent('customer');
    const deniedRes = await customer.agent.get('/api/v1/admin/performance/metrics');
    expect(deniedRes.status).toBe(403);

    const superAdmin = await createUserAgent('super_admin');
    const metricsRes = await superAdmin.agent.get('/api/v1/admin/performance/metrics');
    expect(metricsRes.status).toBe(200);
    const metrics = asEnvelope<{
      totalRequests: number;
      webVitals: Array<{ metric: string; count: number }>;
      cache: { entryCount: number };
    }>(metricsRes.body).data;
    expect(metrics.totalRequests).toBeGreaterThan(0);
    expect(metrics.webVitals.some((v) => v.metric === 'LCP' && v.count === 1)).toBe(true);

    const clearRes = await superAdmin.agent
      .post('/api/v1/admin/performance/cache/invalidate')
      .set('X-CSRF-Token', superAdmin.csrfToken)
      .send({});
    expect(clearRes.status).toBe(200);
  });
});
