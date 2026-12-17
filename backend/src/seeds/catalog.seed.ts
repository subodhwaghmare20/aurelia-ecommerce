import { Types } from 'mongoose';
import { envConfig } from '../config/env.config';
import { BrandModel } from '../modules/brands/models/brand.model';
import { CategoryModel } from '../modules/categories/models/category.model';
import { ProductModel } from '../modules/products/models/product.model';
import { databaseService } from '../services/database.service';
import { logger } from '../utils/logger.util';
import { SEED_BRANDS, SEED_CATEGORIES, SEED_PRODUCTS } from './seed-data';

const LOG_CONTEXT = 'CatalogSeed';

async function seedCategories(): Promise<Map<string, Types.ObjectId>> {
  const categoryIdBySlug = new Map<string, Types.ObjectId>();

  // First pass: upsert root categories
  const roots = SEED_CATEGORIES.filter((c) => c.parentSlug === null);
  for (const cat of roots) {
    const doc = await CategoryModel.findOneAndUpdate(
      { slug: cat.slug },
      {
        $set: {
          name: cat.name,
          slug: cat.slug,
          description: cat.description,
          image: { url: cat.imageUrl, publicId: '', alt: `${cat.name} category` },
          parentCategory: null,
          status: cat.status ?? 'active',
          displayOrder: cat.displayOrder,
          seo: {
            title: `${cat.name} Online Store | Aurelia Commerce`,
            description: cat.description,
          },
        },
      },
      { upsert: true, returnDocument: 'after', runValidators: true },
    );
    categoryIdBySlug.set(cat.slug, doc._id);
  }

  // Second pass: upsert child categories and attach to parent subcategories list
  const childrenByParent = new Map<string, Types.ObjectId[]>();
  const children = SEED_CATEGORIES.filter((c) => c.parentSlug !== null);

  for (const cat of children) {
    const parentId = cat.parentSlug ? (categoryIdBySlug.get(cat.parentSlug) ?? null) : null;
    if (!parentId) {
      throw new Error(`Missing parent category "${cat.parentSlug}" for "${cat.slug}".`);
    }

    const doc = await CategoryModel.findOneAndUpdate(
      { slug: cat.slug },
      {
        $set: {
          name: cat.name,
          slug: cat.slug,
          description: cat.description,
          image: { url: cat.imageUrl, publicId: '', alt: `${cat.name} category` },
          parentCategory: parentId,
          status: cat.status ?? 'active',
          displayOrder: cat.displayOrder,
          seo: {
            title: `${cat.name} | Aurelia Commerce`,
            description: cat.description,
          },
        },
      },
      { upsert: true, returnDocument: 'after', runValidators: true },
    );

    categoryIdBySlug.set(cat.slug, doc._id);

    if (cat.parentSlug) {
      const list = childrenByParent.get(cat.parentSlug) ?? [];
      list.push(doc._id);
      childrenByParent.set(cat.parentSlug, list);
    }
  }

  for (const [parentSlug, childIds] of childrenByParent.entries()) {
    const parentId = categoryIdBySlug.get(parentSlug);
    if (parentId) {
      await CategoryModel.updateOne(
        { _id: parentId },
        { $addToSet: { subcategories: { $each: childIds } } },
      );
    }
  }

  return categoryIdBySlug;
}

async function seedBrands(): Promise<Map<string, Types.ObjectId>> {
  const brandIdBySlug = new Map<string, Types.ObjectId>();

  for (const brand of SEED_BRANDS) {
    const doc = await BrandModel.findOneAndUpdate(
      { slug: brand.slug },
      {
        $set: {
          name: brand.name,
          slug: brand.slug,
          description: brand.description,
          logoUrl: '',
          website: brand.website,
          countryOfOrigin: brand.countryOfOrigin,
          status: brand.status ?? 'active',
          displayOrder: brand.displayOrder,
          seo: {
            title: `${brand.name} Official Brand Store | Aurelia Commerce`,
            description: brand.description,
          },
        },
      },
      { upsert: true, returnDocument: 'after', runValidators: true },
    );
    brandIdBySlug.set(brand.slug, doc._id);
  }

  return brandIdBySlug;
}

async function seedProducts(
  categoryIdBySlug: Map<string, Types.ObjectId>,
  brandIdBySlug: Map<string, Types.ObjectId>,
): Promise<number> {
  let upsertedCount = 0;

  for (const item of SEED_PRODUCTS) {
    const brandId = brandIdBySlug.get(item.brandSlug);
    const categoryId = categoryIdBySlug.get(item.categorySlug);
    const subcategoryId = item.subcategorySlug
      ? (categoryIdBySlug.get(item.subcategorySlug) ?? null)
      : null;

    if (!brandId || !categoryId) {
      throw new Error(
        `Invalid brand ("${item.brandSlug}") or category ("${item.categorySlug}") for product "${item.slug}".`,
      );
    }

    const discountPercentage =
      item.originalPrice > item.sellingPrice && item.originalPrice > 0
        ? Math.round(((item.originalPrice - item.sellingPrice) / item.originalPrice) * 100)
        : 0;

    const costPrice = Math.round(item.sellingPrice * 0.68);
    const minimumSellingPrice = Math.round(item.sellingPrice * 0.85);
    const publishedAt = new Date(Date.now() - (item.daysAgo ?? 5) * 24 * 60 * 60 * 1000);

    const status = item.status ?? 'active';
    const publicationStatus = status === 'draft' ? 'unpublished' : 'published';
    const availability =
      item.availability ??
      (item.stockCount === 0
        ? 'out_of_stock'
        : item.stockCount <= 10
          ? 'limited_stock'
          : 'in_stock');

    await ProductModel.findOneAndUpdate(
      { slug: item.slug },
      {
        $set: {
          name: item.name,
          slug: item.slug,
          sku: item.sku,
          shortDescription: item.shortDescription,
          fullDescription: item.fullDescription,
          brand: brandId,
          category: categoryId,
          subcategory: subcategoryId,
          productType: 'physical',
          status,
          publicationStatus,
          availability,
          stockCount: item.stockCount,
          tags: [...item.tags],
          searchKeywords: [...item.searchKeywords],
          pricing: {
            sellingPrice: item.sellingPrice,
            originalPrice: item.originalPrice,
            discountPercentage,
            taxPercentage: 18,
            taxInclusive: true,
            currency: 'INR',
            costPrice,
            minimumSellingPrice,
          },
          mainImage: {
            url: item.imageUrl,
            publicId: '',
            alt: item.name,
            thumbnailUrl: item.imageUrl,
            width: 400,
            height: 400,
            order: 0,
          },
          galleryImages: [
            {
              url: item.imageUrl,
              publicId: '',
              alt: `${item.name} primary view`,
              thumbnailUrl: item.imageUrl,
              width: 400,
              height: 400,
              order: 0,
            },
            {
              url:
                '/images/categories/' +
                (item.categorySlug === 'home-kitchen'
                  ? 'kitchen'
                  : item.categorySlug === 'fashion'
                    ? 'fashion'
                    : item.categorySlug === 'books'
                      ? 'books'
                      : item.categorySlug === 'beauty'
                        ? 'beauty'
                        : item.categorySlug === 'sports'
                          ? 'sports'
                          : item.categorySlug === 'accessories'
                            ? 'accessories'
                            : 'electronics') +
                '.svg',
              publicId: '',
              alt: `${item.name} studio detail`,
              thumbnailUrl:
                '/images/categories/' +
                (item.categorySlug === 'home-kitchen'
                  ? 'kitchen'
                  : item.categorySlug === 'fashion'
                    ? 'fashion'
                    : item.categorySlug === 'books'
                      ? 'books'
                      : item.categorySlug === 'beauty'
                        ? 'beauty'
                        : item.categorySlug === 'sports'
                          ? 'sports'
                          : item.categorySlug === 'accessories'
                            ? 'accessories'
                            : 'electronics') +
                '.svg',
              width: 400,
              height: 400,
              order: 1,
            },
          ],
          specifications: [...item.specifications],
          attributes: item.attributes,
          variants: item.variants.map((variant, index) => ({
            variantSku: `${item.sku}-${variant.suffix}`,
            attributes: variant.attributes,
            priceOverride: variant.priceOverride,
            images: variant.imageUrl
              ? [
                  {
                    url: variant.imageUrl,
                    publicId: '',
                    alt: `${item.name} (${Object.values(variant.attributes).join(', ')})`,
                    thumbnailUrl: variant.imageUrl,
                    width: 400,
                    height: 400,
                    order: 0,
                  },
                ]
              : [],
            inventoryId: `INV-${item.sku}-${index + 1}`,
            stockQuantity: variant.stockQuantity,
            isActive: variant.isActive ?? true,
          })),
          warrantyDetails: '1 Year Manufacturer Warranty in India',
          returnPolicy: {
            returnEligible: true,
            returnWindowDays: 14,
            replacementEligible: true,
            replacementWindowDays: 7,
          },
          countryOfOrigin: 'India',
          manufacturer: {
            name: item.brandSlug.toUpperCase(),
            contactDetails: 'support@aureliacommerce.example',
          },
          packageContents: [item.name, 'User Manual & Warranty Card'],
          dimensions: {
            lengthCm: 24,
            widthCm: 18,
            heightCm: 8,
            weightGrams: 420,
          },
          shippingInfo: {
            freeShippingEligible: item.sellingPrice >= 999,
            estimatedDispatchDays: 2,
            shippingWeightGrams: 540,
          },
          safetyInfo:
            item.categorySlug === 'electronics'
              ? 'Use certified surge-protected power adapters. Keep away from extreme moisture.'
              : 'Follow care label and standard storage instructions.',
          condition: 'new',
          isFeatured: item.isFeatured ?? false,
          isBestSeller: item.isBestSeller ?? false,
          isNewArrival: item.isNewArrival ?? false,
          isTrending: item.isTrending ?? false,
          isRecommended: item.isRecommended ?? false,
          publishedAt,
          rating: {
            average: item.ratingAverage,
            count: item.ratingCount,
          },
          popularityScore: item.popularityScore,
          badge: item.badge ?? null,
          internalMetadata: {
            supplierNotes: 'Internal seeded supplier margin note',
            marginPercent: 28,
          },
        },
      },
      { upsert: true, returnDocument: 'after', runValidators: true },
    );

    upsertedCount += 1;
  }

  return upsertedCount;
}

async function runSeed(): Promise<void> {
  if (envConfig.isProduction && !process.argv.includes('--force')) {
    throw new Error(
      'Seed script is blocked in production mode. Pass --force only if intentionally seeding.',
    );
  }

  logger.info(LOG_CONTEXT, 'Starting idempotent catalog seed...');
  await databaseService.connect();

  try {
    await Promise.all([
      CategoryModel.syncIndexes(),
      BrandModel.syncIndexes(),
      ProductModel.syncIndexes(),
    ]);

    const categoryMap = await seedCategories();
    const brandMap = await seedBrands();
    const productsCount = await seedProducts(categoryMap, brandMap);

    logger.info(
      LOG_CONTEXT,
      `Seed completed cleanly: ${categoryMap.size} categories, ${brandMap.size} brands, ${productsCount} products upserted.`,
    );
  } finally {
    await databaseService.disconnect();
  }
}

runSeed()
  .then(() => {
    process.exit(0);
  })
  .catch((error: unknown) => {
    logger.error(LOG_CONTEXT, 'Catalog seed failed.', error);
    process.exit(1);
  });
