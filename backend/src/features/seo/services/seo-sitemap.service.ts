import { envConfig } from '../../../config/env.config';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { BrandModel } from '../../../modules/brands/models/brand.model';
import { CategoryModel } from '../../../modules/categories/models/category.model';
import { ProductModel } from '../../../modules/products/models/product.model';
import { ApiError } from '../../../utils/api-error.util';
import { publicCatalogCache } from './public-catalog-cache.service';

interface SitemapUrlEntry {
  readonly loc: string;
  readonly lastmod?: string;
  readonly changefreq?: 'daily' | 'weekly' | 'monthly';
  readonly priority?: string;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function formatIsoDate(date?: Date | string | null): string | undefined {
  if (!date) {
    return undefined;
  }
  const parsed = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(parsed.getTime())) {
    return undefined;
  }
  return parsed.toISOString();
}

function renderUrlset(entries: readonly SitemapUrlEntry[]): string {
  const seen = new Set<string>();
  const urlTags: string[] = [];

  for (const entry of entries) {
    if (!entry.loc || seen.has(entry.loc)) {
      continue;
    }
    seen.add(entry.loc);

    const lastmodXml = entry.lastmod ? `<lastmod>${escapeXml(entry.lastmod)}</lastmod>` : '';
    const changefreqXml = entry.changefreq ? `<changefreq>${entry.changefreq}</changefreq>` : '';
    const priorityXml = entry.priority ? `<priority>${entry.priority}</priority>` : '';
    urlTags.push(
      `  <url><loc>${escapeXml(entry.loc)}</loc>${lastmodXml}${changefreqXml}${priorityXml}</url>`,
    );
  }

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urlTags,
    '</urlset>',
  ].join('\n');
}

function renderSitemapIndex(
  locations: readonly { readonly loc: string; readonly lastmod?: string }[],
): string {
  const tags = locations.map((item) => {
    const lastmodXml = item.lastmod ? `<lastmod>${escapeXml(item.lastmod)}</lastmod>` : '';
    return `  <sitemap><loc>${escapeXml(item.loc)}</loc>${lastmodXml}</sitemap>`;
  });

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...tags,
    '</sitemapindex>',
  ].join('\n');
}

export class SeoSitemapService {
  public getSiteBaseUrl(requestOrigin?: string): string {
    if (envConfig.isProduction) {
      return envConfig.publicSiteUrl;
    }
    if (requestOrigin && /^https?:\/\/[^/]+$/i.test(requestOrigin.trim())) {
      return requestOrigin.trim().replace(/\/+$/, '');
    }
    return envConfig.publicSiteUrl;
  }

  public getRobotsTxt(requestOrigin?: string): string {
    const baseUrl = this.getSiteBaseUrl(requestOrigin);
    return [
      'User-agent: *',
      'Allow: /',
      'Allow: /products',
      'Allow: /products/category/',
      'Allow: /products/brand/',
      '',
      '# Private, transactional, authentication, and non-canonical search routes',
      'Disallow: /admin',
      'Disallow: /admin/',
      'Disallow: /account',
      'Disallow: /account/',
      'Disallow: /cart',
      'Disallow: /checkout',
      'Disallow: /checkout/',
      'Disallow: /order-confirmation',
      'Disallow: /order-confirmation/',
      'Disallow: /login',
      'Disallow: /register',
      'Disallow: /forgot-password',
      'Disallow: /reset-password',
      'Disallow: /verify-email',
      'Disallow: /unsubscribe',
      'Disallow: /search',
      'Disallow: /compare',
      'Disallow: /unauthorized',
      'Disallow: /not-found',
      'Disallow: /api/',
      '',
      `Sitemap: ${baseUrl}/sitemap.xml`,
    ].join('\n');
  }

  public async getSitemapIndexXml(requestOrigin?: string): Promise<string> {
    const baseUrl = this.getSiteBaseUrl(requestOrigin);
    const cacheKey = `sitemap:index:${baseUrl}`;

    return publicCatalogCache.getOrCompute(cacheKey, async () => {
      const pageSize = envConfig.sitemapPageSize;
      const publishedProductFilter = {
        status: { $in: ['active' as const, 'out_of_stock' as const] },
        publicationStatus: 'published' as const,
      };

      const [productCount, latestProduct, latestCategory, latestBrand] = await Promise.all([
        ProductModel.countDocuments(publishedProductFilter).exec(),
        ProductModel.findOne(publishedProductFilter)
          .sort({ updatedAt: -1 })
          .select('updatedAt')
          .lean(),
        CategoryModel.findOne({ status: 'active', isArchived: { $ne: true } })
          .sort({ updatedAt: -1 })
          .select('updatedAt')
          .lean(),
        BrandModel.findOne({ status: 'active', isArchived: { $ne: true } })
          .sort({ updatedAt: -1 })
          .select('updatedAt')
          .lean(),
      ]);

      const totalProductPages = Math.max(1, Math.ceil(productCount / pageSize));
      const segments: Array<{ loc: string; lastmod?: string }> = [
        { loc: `${baseUrl}/sitemaps/static.xml` },
        {
          loc: `${baseUrl}/sitemaps/categories.xml`,
          lastmod: formatIsoDate(latestCategory?.updatedAt),
        },
        {
          loc: `${baseUrl}/sitemaps/brands.xml`,
          lastmod: formatIsoDate(latestBrand?.updatedAt),
        },
      ];

      for (let page = 1; page <= totalProductPages; page += 1) {
        segments.push({
          loc: `${baseUrl}/sitemaps/products-${page}.xml`,
          lastmod: formatIsoDate(latestProduct?.updatedAt),
        });
      }

      return renderSitemapIndex(segments);
    });
  }

  public async getSegmentXml(segmentName: string, requestOrigin?: string): Promise<string> {
    const normalized = segmentName.trim().toLowerCase();
    const baseUrl = this.getSiteBaseUrl(requestOrigin);

    if (normalized === 'static.xml') {
      return publicCatalogCache.getOrCompute(`sitemap:static:${baseUrl}`, () =>
        Promise.resolve(
          renderUrlset([
            { loc: `${baseUrl}/`, changefreq: 'daily', priority: '1.0' },
            { loc: `${baseUrl}/products`, changefreq: 'daily', priority: '0.9' },
          ]),
        ),
      );
    }

    if (normalized === 'categories.xml') {
      return publicCatalogCache.getOrCompute(`sitemap:categories:${baseUrl}`, async () => {
        const entries: SitemapUrlEntry[] = [];
        const cursor = CategoryModel.find({
          status: 'active',
          isArchived: { $ne: true },
        })
          .select('slug updatedAt')
          .sort({ _id: 1 })
          .lean()
          .cursor();

        for await (const doc of cursor) {
          if (doc.slug) {
            entries.push({
              loc: `${baseUrl}/products/category/${encodeURIComponent(doc.slug)}`,
              lastmod: formatIsoDate(doc.updatedAt),
              changefreq: 'weekly',
              priority: '0.8',
            });
          }
        }

        return renderUrlset(entries);
      });
    }

    if (normalized === 'brands.xml') {
      return publicCatalogCache.getOrCompute(`sitemap:brands:${baseUrl}`, async () => {
        const entries: SitemapUrlEntry[] = [];
        const cursor = BrandModel.find({
          status: 'active',
          isArchived: { $ne: true },
        })
          .select('slug updatedAt')
          .sort({ _id: 1 })
          .lean()
          .cursor();

        for await (const doc of cursor) {
          if (doc.slug) {
            entries.push({
              loc: `${baseUrl}/products/brand/${encodeURIComponent(doc.slug)}`,
              lastmod: formatIsoDate(doc.updatedAt),
              changefreq: 'weekly',
              priority: '0.7',
            });
          }
        }

        return renderUrlset(entries);
      });
    }

    const productMatch = /^products-(\d+)\.xml$/.exec(normalized);
    if (productMatch) {
      const page = Number.parseInt(productMatch[1] ?? '1', 10);
      if (!Number.isInteger(page) || page < 1 || page > 10_000) {
        throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Requested sitemap segment not found.');
      }

      return publicCatalogCache.getOrCompute(`sitemap:products:${page}:${baseUrl}`, async () => {
        const pageSize = envConfig.sitemapPageSize;
        const skip = (page - 1) * pageSize;

        const entries: SitemapUrlEntry[] = [];
        const cursor = ProductModel.find({
          status: { $in: ['active', 'out_of_stock'] },
          publicationStatus: 'published',
        })
          .select('slug updatedAt')
          .sort({ _id: 1 })
          .skip(skip)
          .limit(pageSize)
          .lean()
          .cursor();

        for await (const doc of cursor) {
          if (doc.slug) {
            entries.push({
              loc: `${baseUrl}/products/${encodeURIComponent(doc.slug)}`,
              lastmod: formatIsoDate(doc.updatedAt),
              changefreq: 'daily',
              priority: '0.8',
            });
          }
        }

        if (entries.length === 0 && page > 1) {
          throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Requested product sitemap page is empty.');
        }

        return renderUrlset(entries);
      });
    }

    throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Requested sitemap segment not found.');
  }
}

export const seoSitemapService = new SeoSitemapService();
