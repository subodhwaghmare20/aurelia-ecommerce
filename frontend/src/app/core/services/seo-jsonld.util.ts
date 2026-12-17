import type { ApiProduct, ProductAvailabilityFilter } from '../models/catalog.model';

export interface BreadcrumbSchemaInput {
  readonly name: string;
  readonly url?: string;
}

export interface ProductReviewSchemaInput {
  readonly authorName: string;
  readonly rating: number;
  readonly title?: string;
  readonly comment?: string;
  readonly createdAt?: string;
}

function mapSchemaAvailability(availability: ProductAvailabilityFilter): string {
  switch (availability) {
    case 'out_of_stock':
      return 'https://schema.org/OutOfStock';
    case 'limited_stock':
      return 'https://schema.org/LimitedAvailability';
    case 'in_stock':
    default:
      return 'https://schema.org/InStock';
  }
}

export function buildOrganizationSchema(input: {
  readonly name: string;
  readonly url: string;
  readonly logoUrl?: string;
}): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: input.name,
    url: input.url,
    ...(input.logoUrl ? { logo: input.logoUrl } : {}),
  };
}

export function buildWebSiteSchema(input: {
  readonly name: string;
  readonly url: string;
}): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: input.name,
    url: input.url,
    potentialAction: {
      '@type': 'SearchAction',
      target: `${input.url}/search?q={search_term_string}`,
      'query-input': 'required name=search_term_string',
    },
  };
}

export function buildBreadcrumbListSchema(
  items: readonly BreadcrumbSchemaInput[],
  resolveUrl: (path: string) => string,
): Record<string, unknown> | null {
  if (!items || items.length === 0) {
    return null;
  }

  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      ...(item.url ? { item: resolveUrl(item.url) } : {}),
    })),
  };
}

export function buildCollectionPageSchema(input: {
  readonly name: string;
  readonly description: string;
  readonly url: string;
}): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: input.name,
    description: input.description,
    url: input.url,
  };
}

export function buildProductSchema(input: {
  readonly product: ApiProduct;
  readonly activePrice: number;
  readonly activeSku: string;
  readonly canonicalUrl: string;
  readonly resolveUrl: (pathOrUrl: string) => string;
  readonly reviews?: readonly ProductReviewSchemaInput[];
}): Record<string, unknown> {
  const { product } = input;
  const imageUrls = [product.mainImage.url, ...(product.galleryImages ?? []).map((g) => g.url)]
    .filter((u): u is string => Boolean(u))
    .slice(0, 6)
    .map((u) => input.resolveUrl(u));

  const schema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    image: imageUrls,
    description: product.shortDescription || product.name,
    sku: input.activeSku,
    brand: {
      '@type': 'Brand',
      name: product.brand.name,
    },
    offers: {
      '@type': 'Offer',
      priceCurrency: product.pricing.currency || 'INR',
      price: input.activePrice,
      availability: mapSchemaAvailability(product.availability),
      url: input.canonicalUrl,
    },
  };

  if (product.rating && product.rating.count > 0 && product.rating.average > 0) {
    schema['aggregateRating'] = {
      '@type': 'AggregateRating',
      ratingValue: Number(product.rating.average.toFixed(2)),
      reviewCount: product.rating.count,
      bestRating: 5,
      worstRating: 1,
    };
  }

  if (input.reviews && input.reviews.length > 0) {
    schema['review'] = input.reviews
      .filter((r) => Number.isFinite(r.rating) && r.rating >= 1 && r.rating <= 5)
      .slice(0, 5)
      .map((r) => ({
        '@type': 'Review',
        author: {
          '@type': 'Person',
          name: r.authorName,
        },
        ...(r.createdAt ? { datePublished: r.createdAt } : {}),
        ...(r.title ? { name: r.title } : {}),
        ...(r.comment ? { reviewBody: r.comment } : {}),
        reviewRating: {
          '@type': 'Rating',
          ratingValue: r.rating,
          bestRating: 5,
          worstRating: 1,
        },
      }));
  }

  return schema;
}
