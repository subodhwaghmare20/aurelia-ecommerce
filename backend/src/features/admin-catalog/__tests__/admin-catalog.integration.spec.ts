import fs from 'node:fs/promises';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../../app';
import type { UserRole } from '../../../authorization/constants/roles';
import { BrandModel } from '../../../modules/brands/models/brand.model';
import { CategoryModel } from '../../../modules/categories/models/category.model';
import { ProductModel } from '../../../modules/products/models/product.model';
import { AuthAuditLogModel } from '../../../modules/users/models/auth-audit-log.model';
import { UserModel } from '../../../modules/users/models/user.model';
import { databaseService } from '../../../services/database.service';
import { localStorageProvider } from '../../../storage/local-storage.provider';
import type {
  AdminBrandDto,
  AdminCategoryDto,
  AdminCategoryListResponseDto,
} from '../types/admin-catalog.types';

interface Envelope<T> {
  success: boolean;
  message: string;
  data: T;
}

const VALID_PNG_BUFFER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);
const FAKE_BIN_BUFFER = Buffer.from('MZnot-a-valid-png-or-jpeg-binary', 'utf8');

function extractCookies(setCookieHeaders: string | string[] | undefined): {
  cookieHeader: string;
  csrf: string;
} {
  const list = Array.isArray(setCookieHeaders)
    ? setCookieHeaders
    : setCookieHeaders
      ? [setCookieHeaders]
      : [];
  const pairs: string[] = [];
  let csrf = '';
  for (const raw of list) {
    const part = raw.split(';')[0] ?? '';
    const eq = part.indexOf('=');
    if (eq > 0) {
      const k = part.slice(0, eq).trim();
      const v = part.slice(eq + 1).trim();
      pairs.push(`${k}=${v}`);
      if (k === 'aurelia_csrf') csrf = decodeURIComponent(v);
    }
  }
  return { cookieHeader: pairs.join('; '), csrf };
}

async function createAndLoginUser(
  app: ReturnType<typeof createApp>,
  role: UserRole,
  mobileNumber: string,
  suffix: string,
): Promise<{ cookieHeader: string; csrf: string; userId: string }> {
  const email = `mod17cat-${role}-${suffix}@example.com`;
  await UserModel.deleteMany({ email });

  const regRes = await request(app).post('/api/v1/auth/register').send({
    firstName: 'Catalog',
    lastName: 'Tester',
    email,
    password: 'Catalog!9876User',
    confirmPassword: 'Catalog!9876User',
    mobileNumber,
    acceptedTerms: true,
  });
  expect(regRes.status).toBe(201);

  const user = await UserModel.findOne({ email }).exec();
  if (!user) throw new Error('User creation failed');
  user.role = role;
  user.roles = [role];
  user.emailVerified = true;
  user.accountStatus = 'active';
  await user.save();

  const loginRes = await request(app).post('/api/v1/auth/login').send({
    identifier: email,
    password: 'Catalog!9876User',
  });
  expect(loginRes.status).toBe(200);
  const { cookieHeader, csrf } = extractCookies(loginRes.headers['set-cookie']);
  return { cookieHeader, csrf, userId: user._id.toString() };
}

describe('Module 17 Admin Category & Brand Management Integration Suite', () => {
  const app = createApp();
  const createdStorageKeys: string[] = [];
  let adminAuth: { cookieHeader: string; csrf: string; userId: string };
  let managerAuth: { cookieHeader: string; csrf: string; userId: string };

  beforeAll(async () => {
    await databaseService.connect();
    await Promise.all([
      CategoryModel.syncIndexes(),
      BrandModel.syncIndexes(),
      UserModel.syncIndexes(),
    ]);
    await Promise.all([
      CategoryModel.deleteMany({ slug: /^m17-/ }),
      BrandModel.deleteMany({ slug: /^m17-/ }),
      ProductModel.deleteMany({ sku: /^M17CAT-/ }),
    ]);
    const suffix = Date.now().toString();
    adminAuth = await createAndLoginUser(app, 'admin', '+919911223344', suffix);
    managerAuth = await createAndLoginUser(app, 'inventory_manager', '+919911223345', suffix);
  });

  afterAll(async () => {
    for (const key of createdStorageKeys) {
      const target = path.resolve(localStorageProvider.getBaseUploadDir(), key);
      await fs.unlink(target).catch(() => undefined);
    }
    await Promise.all([
      ProductModel.deleteMany({ sku: /^M17CAT-/ }),
      CategoryModel.deleteMany({ slug: /^m17-/ }),
      BrandModel.deleteMany({ slug: /^m17-/ }),
      UserModel.deleteMany({ email: /^mod17cat-/ }),
      AuthAuditLogModel.deleteMany({ targetResource: /^(category|brand):/ }),
    ]);
    await databaseService.disconnect();
  });

  it('enforces RBAC for category/brand mutations vs read permissions', async () => {
    const res = await request(app)
      .post('/api/v1/admin/categories')
      .set('Cookie', managerAuth.cookieHeader)
      .set('X-CSRF-Token', managerAuth.csrf)
      .send({ name: 'Unauthorized Cat', slug: 'm17-unauth-cat' });

    expect(res.status).toBe(403);
  });

  it('manages category hierarchy, prevents circular loops, reorders siblings, uploads valid images, and protects deletions cleanly', async () => {
    // Create root & child categories
    const rootRes = await request(app)
      .post('/api/v1/admin/categories')
      .set('Cookie', adminAuth.cookieHeader)
      .set('X-CSRF-Token', adminAuth.csrf)
      .send({ name: 'M17 Audio', slug: 'm17-audio', description: 'Audio gear', displayOrder: 2 });
    expect(rootRes.status).toBe(201);
    const rootCat = (rootRes.body as Envelope<{ category: AdminCategoryDto }>).data.category;

    const childRes = await request(app)
      .post('/api/v1/admin/categories')
      .set('Cookie', adminAuth.cookieHeader)
      .set('X-CSRF-Token', adminAuth.csrf)
      .send({
        name: 'M17 Headphones',
        slug: 'm17-headphones',
        parentCategoryId: rootCat.id,
        displayOrder: 1,
      });
    expect(childRes.status).toBe(201);
    const childCat = (childRes.body as Envelope<{ category: AdminCategoryDto }>).data.category;

    const fallbackRes = await request(app)
      .post('/api/v1/admin/categories')
      .set('Cookie', adminAuth.cookieHeader)
      .set('X-CSRF-Token', adminAuth.csrf)
      .send({ name: 'M17 General', slug: 'm17-general', displayOrder: 5 });
    expect(fallbackRes.status).toBe(201);
    const fallbackCat = (fallbackRes.body as Envelope<{ category: AdminCategoryDto }>).data
      .category;

    // Circular hierarchy loop check: setting root's parent to its child must fail 400
    const cycleRes = await request(app)
      .patch(`/api/v1/admin/categories/${rootCat.id}`)
      .set('Cookie', adminAuth.cookieHeader)
      .set('X-CSRF-Token', adminAuth.csrf)
      .send({ parentCategoryId: childCat.id });
    expect(cycleRes.status).toBe(400);

    // Reorder categories
    const reorderRes = await request(app)
      .patch('/api/v1/admin/categories/reorder')
      .set('Cookie', adminAuth.cookieHeader)
      .set('X-CSRF-Token', adminAuth.csrf)
      .send({
        items: [
          { id: rootCat.id, displayOrder: 0 },
          { id: fallbackCat.id, displayOrder: 1 },
        ],
      });
    expect(reorderRes.status).toBe(200);

    // Media upload rejects invalid magic bytes
    const badUpload = await request(app)
      .post(`/api/v1/admin/categories/${rootCat.id}/media?target=image`)
      .set('Cookie', adminAuth.cookieHeader)
      .set('X-CSRF-Token', adminAuth.csrf)
      .attach('image', FAKE_BIN_BUFFER, { filename: 'bad.png', contentType: 'image/png' });
    expect(badUpload.status).toBe(400);

    // Valid PNG upload succeeds
    const goodUpload = await request(app)
      .post(`/api/v1/admin/categories/${rootCat.id}/media?target=banner`)
      .set('Cookie', adminAuth.cookieHeader)
      .set('X-CSRF-Token', adminAuth.csrf)
      .attach('image', VALID_PNG_BUFFER, { filename: 'banner.png', contentType: 'image/png' });
    expect(goodUpload.status).toBe(200);
    const updatedCat = (goodUpload.body as Envelope<{ category: AdminCategoryDto }>).data.category;
    if (updatedCat.bannerImage?.publicId) {
      createdStorageKeys.push(updatedCat.bannerImage.publicId);
    }
    expect(updatedCat.bannerImage?.url).toContain('/uploads/categories/');

    // Public tree & slug routes work
    const treePublic = await request(app).get('/api/v1/categories/tree');
    expect(treePublic.status).toBe(200);
    const bySlug = await request(app).get('/api/v1/categories/m17-audio');
    expect(bySlug.status).toBe(200);

    // Delete root while child exists -> 409 Conflict
    const blockedDelete = await request(app)
      .delete(`/api/v1/admin/categories/${rootCat.id}?mode=delete`)
      .set('Cookie', adminAuth.cookieHeader)
      .set('X-CSRF-Token', adminAuth.csrf);
    expect(blockedDelete.status).toBe(409);

    // Reassign child to fallback and permanently delete root
    const reassignDelete = await request(app)
      .delete(
        `/api/v1/admin/categories/${rootCat.id}?mode=delete&reassignToCategoryId=${fallbackCat.id}`,
      )
      .set('Cookie', adminAuth.cookieHeader)
      .set('X-CSRF-Token', adminAuth.csrf);
    expect(reassignDelete.status).toBe(200);

    // Verify child reassigned cleanly & archive child safely
    const listRes = await request(app)
      .get('/api/v1/admin/categories?search=m17')
      .set('Cookie', adminAuth.cookieHeader);
    const listData = (listRes.body as Envelope<AdminCategoryListResponseDto>).data;
    const reloadedChild = listData.flat.find((c) => c.id === childCat.id);
    expect(reloadedChild?.parentCategoryId).toBe(fallbackCat.id);

    const archiveChild = await request(app)
      .delete(`/api/v1/admin/categories/${childCat.id}?mode=archive`)
      .set('Cookie', adminAuth.cookieHeader)
      .set('X-CSRF-Token', adminAuth.csrf);
    expect(archiveChild.status).toBe(200);

    const archivedBySlug = await request(app).get('/api/v1/categories/m17-headphones');
    expect(archivedBySlug.status).toBe(404);
  });

  it('creates brands, uploads logos, enforces product-attachment delete protection, and supports safe archiving', async () => {
    const brandRes = await request(app)
      .post('/api/v1/admin/brands')
      .set('Cookie', adminAuth.cookieHeader)
      .set('X-CSRF-Token', adminAuth.csrf)
      .send({
        name: 'M17 SonicLabs',
        slug: 'm17-soniclabs',
        website: 'https://soniclabs.example.com',
        countryOfOrigin: 'India',
      });
    expect(brandRes.status).toBe(201);
    const brand = (brandRes.body as Envelope<{ brand: AdminBrandDto }>).data.brand;

    const uploadRes = await request(app)
      .post(`/api/v1/admin/brands/${brand.id}/media?target=logo`)
      .set('Cookie', adminAuth.cookieHeader)
      .set('X-CSRF-Token', adminAuth.csrf)
      .attach('image', VALID_PNG_BUFFER, { filename: 'logo.png', contentType: 'image/png' });
    expect(uploadRes.status).toBe(200);
    const withLogo = (uploadRes.body as Envelope<{ brand: AdminBrandDto }>).data.brand;
    if (withLogo.logoPublicId) {
      createdStorageKeys.push(withLogo.logoPublicId);
    }
    expect(withLogo.logoUrl).toContain('/uploads/brands/');

    // Public slug access
    const pubBrand = await request(app).get('/api/v1/brands/m17-soniclabs');
    expect(pubBrand.status).toBe(200);

    // Attach product -> prevent hard delete, allow archive preserving product reference
    const cat = await CategoryModel.findOne({ slug: 'm17-general' }).exec();
    const catId =
      cat?._id ??
      (
        await CategoryModel.create({
          name: 'M17 CatTmp',
          slug: 'm17-cat-tmp',
          image: { url: '/images/categories/electronics.svg', alt: 'tmp' },
        })
      )._id;

    await ProductModel.create({
      name: 'M17 Reference DAC',
      slug: 'm17-reference-dac',
      sku: 'M17CAT-DAC-01',
      shortDescription: 'DAC amp',
      fullDescription: 'High resolution DAC',
      brand: brand.id,
      category: catId,
      pricing: {
        sellingPrice: 9999,
        originalPrice: 11999,
        costPrice: 5000,
        minimumSellingPrice: 7000,
      },
      mainImage: {
        url: '/images/categories/electronics.svg',
        publicId: 'tmp',
        alt: 'DAC',
        width: 400,
        height: 400,
        order: 0,
      },
      status: 'active',
      publicationStatus: 'published',
      availability: 'in_stock',
      stockCount: 15,
    });

    const hardDeleteBlocked = await request(app)
      .delete(`/api/v1/admin/brands/${brand.id}?mode=delete`)
      .set('Cookie', adminAuth.cookieHeader)
      .set('X-CSRF-Token', adminAuth.csrf);
    expect(hardDeleteBlocked.status).toBe(409);

    const archiveBrand = await request(app)
      .delete(`/api/v1/admin/brands/${brand.id}?mode=archive`)
      .set('Cookie', adminAuth.cookieHeader)
      .set('X-CSRF-Token', adminAuth.csrf);
    expect(archiveBrand.status).toBe(200);

    const archivedPubBrand = await request(app).get('/api/v1/brands/m17-soniclabs');
    expect(archivedPubBrand.status).toBe(404);
  });
});
