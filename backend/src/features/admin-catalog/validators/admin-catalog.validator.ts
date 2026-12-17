import { HTTP_STATUS } from '../../../constants/http-status.constants';
import type { ApiErrorDetail } from '../../../types/api-response.types';
import { ApiError } from '../../../utils/api-error.util';
import { assertValidObjectId } from '../../../utils/object-id.util';
import type {
  AdminBrandListQuery,
  AdminCategoryListQuery,
  BrandWriteInput,
  CategoryReorderItemInput,
  CategoryWriteInput,
} from '../types/admin-catalog.types';

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function generateSlug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
}

function asPlainRecord(value: unknown, label = 'Request body'): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, `${label} must be a JSON object.`);
  }
  return value as Record<string, unknown>;
}

function parseOptionalBoundedString(
  raw: unknown,
  field: string,
  maxLen: number,
  errors: ApiErrorDetail[],
): string | undefined {
  if (raw === undefined) {
    return undefined;
  }
  if (typeof raw !== 'string') {
    errors.push({ field, message: `${field} must be a string.` });
    return undefined;
  }
  const trimmed = raw.trim();
  if (trimmed.length > maxLen) {
    errors.push({ field, message: `${field} must not exceed ${maxLen} characters.` });
    return undefined;
  }
  return trimmed;
}

function validateSafeUrlOrRelative(
  raw: unknown,
  field: string,
  errors: ApiErrorDetail[],
): string | undefined {
  if (raw === undefined) {
    return undefined;
  }
  if (typeof raw !== 'string') {
    errors.push({ field, message: `${field} must be a string.` });
    return undefined;
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return '';
  }
  const isSafeRelative = trimmed.startsWith('/uploads/') || trimmed.startsWith('/images/');
  const isHttp = /^https?:\/\/.+/i.test(trimmed);
  if (!isSafeRelative && !isHttp) {
    errors.push({
      field,
      message: `${field} must be a valid HTTP(S) URL or internal asset path.`,
    });
    return undefined;
  }
  return trimmed;
}

function validateExternalWebsite(
  raw: unknown,
  field: string,
  errors: ApiErrorDetail[],
): string | undefined {
  if (raw === undefined) {
    return undefined;
  }
  if (typeof raw !== 'string') {
    errors.push({ field, message: `${field} must be a string.` });
    return undefined;
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return '';
  }
  if (!/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(trimmed)) {
    errors.push({ field, message: `${field} must be a valid HTTP or HTTPS URL.` });
    return undefined;
  }
  return trimmed;
}

export function parseAdminCategoryListQuery(
  query: Record<string, unknown>,
): AdminCategoryListQuery {
  const search = typeof query['search'] === 'string' ? query['search'].trim() : '';
  const rawStatus = typeof query['status'] === 'string' ? query['status'].trim() : 'all';
  const status = rawStatus === 'active' || rawStatus === 'inactive' ? rawStatus : 'all';
  const includeArchived = query['includeArchived'] === 'true';
  const parentId =
    typeof query['parentId'] === 'string' && query['parentId'].trim().length > 0
      ? query['parentId'].trim()
      : null;

  return { search, status, includeArchived, parentId };
}

export function parseCategoryWritePayload(rawBody: unknown, isCreate: boolean): CategoryWriteInput {
  const body = asPlainRecord(rawBody);
  const errors: ApiErrorDetail[] = [];

  const name = parseOptionalBoundedString(body['name'], 'name', 100, errors);
  if (isCreate && (!name || name.length < 2)) {
    errors.push({ field: 'name', message: 'Category name is required (minimum 2 characters).' });
  } else if (name !== undefined && name.length < 2) {
    errors.push({ field: 'name', message: 'Category name must be at least 2 characters.' });
  }

  let slug = parseOptionalBoundedString(body['slug'], 'slug', 120, errors)?.toLowerCase();
  if (isCreate && (!slug || slug.length === 0) && name) {
    slug = generateSlug(name);
  }
  if (slug !== undefined && (!slug || !SLUG_REGEX.test(slug))) {
    errors.push({
      field: 'slug',
      message: 'Slug must be URL-friendly lowercase letters, numbers, and hyphens only.',
    });
  }

  const description = parseOptionalBoundedString(body['description'], 'description', 500, errors);

  let parentCategoryId: string | null | undefined;
  if (body['parentCategoryId'] === null || body['parentCategoryId'] === '') {
    parentCategoryId = null;
  } else if (body['parentCategoryId'] !== undefined) {
    if (typeof body['parentCategoryId'] !== 'string') {
      errors.push({
        field: 'parentCategoryId',
        message: 'parentCategoryId must be a valid ID or null.',
      });
    } else {
      assertValidObjectId(body['parentCategoryId'].trim(), 'parentCategoryId');
      parentCategoryId = body['parentCategoryId'].trim();
    }
  }

  let status: 'active' | 'inactive' | undefined;
  if (body['status'] !== undefined) {
    if (body['status'] === 'active' || body['status'] === 'inactive') {
      status = body['status'];
    } else {
      errors.push({ field: 'status', message: 'Status must be active or inactive.' });
    }
  }

  let isArchived: boolean | undefined;
  if (body['isArchived'] !== undefined) {
    if (typeof body['isArchived'] === 'boolean') {
      isArchived = body['isArchived'];
    } else {
      errors.push({ field: 'isArchived', message: 'isArchived must be boolean.' });
    }
  }

  let displayOrder: number | undefined;
  if (body['displayOrder'] !== undefined) {
    const parsed = Number(body['displayOrder']);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 100000) {
      errors.push({
        field: 'displayOrder',
        message: 'Display order must be a non-negative integer.',
      });
    } else {
      displayOrder = parsed;
    }
  }

  let image: { url: string; publicId?: string; alt: string } | undefined;
  if (body['image'] !== undefined) {
    const imgObj = asPlainRecord(body['image'], 'image');
    const url = validateSafeUrlOrRelative(imgObj['url'], 'image.url', errors);
    const alt =
      parseOptionalBoundedString(imgObj['alt'], 'image.alt', 180, errors) ??
      name ??
      'Category image';
    if (url) {
      image = {
        url,
        publicId: typeof imgObj['publicId'] === 'string' ? imgObj['publicId'].trim() : '',
        alt: alt || 'Category image',
      };
    } else if (body['image'] !== undefined) {
      errors.push({
        field: 'image.url',
        message: 'Image URL is required when providing image metadata.',
      });
    }
  }

  let bannerImage: { url: string; publicId?: string; alt: string } | null | undefined;
  if (body['bannerImage'] === null) {
    bannerImage = null;
  } else if (body['bannerImage'] !== undefined) {
    const bannerObj = asPlainRecord(body['bannerImage'], 'bannerImage');
    const url = validateSafeUrlOrRelative(bannerObj['url'], 'bannerImage.url', errors);
    const alt =
      parseOptionalBoundedString(bannerObj['alt'], 'bannerImage.alt', 180, errors) ??
      name ??
      'Category banner';
    if (url) {
      bannerImage = {
        url,
        publicId: typeof bannerObj['publicId'] === 'string' ? bannerObj['publicId'].trim() : '',
        alt,
      };
    } else {
      errors.push({ field: 'bannerImage.url', message: 'Banner image URL cannot be empty.' });
    }
  }

  let seo: { title?: string; description?: string } | undefined;
  if (body['seo'] !== undefined) {
    const seoObj = asPlainRecord(body['seo'], 'seo');
    const title = parseOptionalBoundedString(seoObj['title'], 'seo.title', 160, errors);
    const seoDesc = parseOptionalBoundedString(
      seoObj['description'],
      'seo.description',
      320,
      errors,
    );
    seo = { title, description: seoDesc };
  }

  if (errors.length > 0) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      errors[0]?.message ?? 'Invalid category payload.',
      errors,
    );
  }

  return {
    name,
    slug,
    description,
    parentCategoryId,
    status,
    isArchived,
    displayOrder,
    image,
    bannerImage,
    seo,
  };
}

export function parseCategoryReorderPayload(rawBody: unknown): readonly CategoryReorderItemInput[] {
  const body = asPlainRecord(rawBody);
  const rawItems = body['items'];
  if (!Array.isArray(rawItems) || rawItems.length === 0 || rawItems.length > 500) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      'items must be a non-empty array of category order entries (max 500).',
    );
  }

  const seenIds = new Set<string>();
  const parsed: CategoryReorderItemInput[] = [];

  for (let i = 0; i < rawItems.length; i += 1) {
    const entry = asPlainRecord(rawItems[i], `items[${i}]`);
    const id = typeof entry['id'] === 'string' ? entry['id'].trim() : '';
    assertValidObjectId(id, `items[${i}].id`);
    if (seenIds.has(id)) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `Duplicate category ID "${id}" in reorder request.`,
      );
    }
    seenIds.add(id);

    const displayOrder = Number(entry['displayOrder']);
    if (!Number.isInteger(displayOrder) || displayOrder < 0 || displayOrder > 100000) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `items[${i}].displayOrder must be a non-negative integer.`,
      );
    }

    let parentCategoryId: string | null | undefined;
    if (entry['parentCategoryId'] === null || entry['parentCategoryId'] === '') {
      parentCategoryId = null;
    } else if (typeof entry['parentCategoryId'] === 'string') {
      assertValidObjectId(entry['parentCategoryId'].trim(), `items[${i}].parentCategoryId`);
      parentCategoryId = entry['parentCategoryId'].trim();
    }

    parsed.push({ id, displayOrder, parentCategoryId });
  }

  return parsed;
}

export function parseCategoryDeleteQuery(query: Record<string, unknown>): {
  readonly mode: 'archive' | 'delete';
  readonly reassignToCategoryId: string | null;
} {
  const mode = query['mode'] === 'archive' ? 'archive' : 'delete';
  let reassignToCategoryId: string | null = null;
  if (typeof query['reassignToCategoryId'] === 'string' && query['reassignToCategoryId'].trim()) {
    reassignToCategoryId = query['reassignToCategoryId'].trim();
    assertValidObjectId(reassignToCategoryId, 'reassignToCategoryId');
  }
  return { mode, reassignToCategoryId };
}

export function parseAdminBrandListQuery(query: Record<string, unknown>): AdminBrandListQuery {
  const search = typeof query['search'] === 'string' ? query['search'].trim() : '';
  const rawStatus = typeof query['status'] === 'string' ? query['status'].trim() : 'all';
  const status = rawStatus === 'active' || rawStatus === 'inactive' ? rawStatus : 'all';
  const includeArchived = query['includeArchived'] === 'true';
  const country = typeof query['country'] === 'string' ? query['country'].trim() : '';
  const pageRaw = typeof query['page'] === 'string' ? query['page'] : '1';
  const limitRaw = typeof query['limit'] === 'string' ? query['limit'] : '25';
  const page = Math.max(1, Number.parseInt(pageRaw, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(limitRaw, 10) || 25));

  return { search, status, includeArchived, country, page, limit };
}

export function parseBrandWritePayload(rawBody: unknown, isCreate: boolean): BrandWriteInput {
  const body = asPlainRecord(rawBody);
  const errors: ApiErrorDetail[] = [];

  const name = parseOptionalBoundedString(body['name'], 'name', 100, errors);
  if (isCreate && (!name || name.length < 2)) {
    errors.push({ field: 'name', message: 'Brand name is required (minimum 2 characters).' });
  } else if (name !== undefined && name.length < 2) {
    errors.push({ field: 'name', message: 'Brand name must be at least 2 characters.' });
  }

  let slug = parseOptionalBoundedString(body['slug'], 'slug', 120, errors)?.toLowerCase();
  if (isCreate && (!slug || slug.length === 0) && name) {
    slug = generateSlug(name);
  }
  if (slug !== undefined && (!slug || !SLUG_REGEX.test(slug))) {
    errors.push({
      field: 'slug',
      message: 'Slug must be URL-friendly lowercase letters, numbers, and hyphens only.',
    });
  }

  const description = parseOptionalBoundedString(body['description'], 'description', 500, errors);
  const logoUrl = validateSafeUrlOrRelative(body['logoUrl'], 'logoUrl', errors);
  const website = validateExternalWebsite(body['website'], 'website', errors);
  const countryOfOrigin = parseOptionalBoundedString(
    body['countryOfOrigin'],
    'countryOfOrigin',
    80,
    errors,
  );

  let status: 'active' | 'inactive' | undefined;
  if (body['status'] !== undefined) {
    if (body['status'] === 'active' || body['status'] === 'inactive') {
      status = body['status'];
    } else {
      errors.push({ field: 'status', message: 'Status must be active or inactive.' });
    }
  }

  let isArchived: boolean | undefined;
  if (body['isArchived'] !== undefined) {
    if (typeof body['isArchived'] === 'boolean') {
      isArchived = body['isArchived'];
    } else {
      errors.push({ field: 'isArchived', message: 'isArchived must be boolean.' });
    }
  }

  let displayOrder: number | undefined;
  if (body['displayOrder'] !== undefined) {
    const parsed = Number(body['displayOrder']);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 100000) {
      errors.push({
        field: 'displayOrder',
        message: 'Display order must be a non-negative integer.',
      });
    } else {
      displayOrder = parsed;
    }
  }

  let bannerImage: { url: string; publicId?: string; alt: string } | null | undefined;
  if (body['bannerImage'] === null) {
    bannerImage = null;
  } else if (body['bannerImage'] !== undefined) {
    const bannerObj = asPlainRecord(body['bannerImage'], 'bannerImage');
    const url = validateSafeUrlOrRelative(bannerObj['url'], 'bannerImage.url', errors);
    const alt =
      parseOptionalBoundedString(bannerObj['alt'], 'bannerImage.alt', 180, errors) ??
      name ??
      'Brand banner';
    if (url) {
      bannerImage = {
        url,
        publicId: typeof bannerObj['publicId'] === 'string' ? bannerObj['publicId'].trim() : '',
        alt,
      };
    } else {
      errors.push({ field: 'bannerImage.url', message: 'Banner image URL cannot be empty.' });
    }
  }

  let seo: { title?: string; description?: string } | undefined;
  if (body['seo'] !== undefined) {
    const seoObj = asPlainRecord(body['seo'], 'seo');
    const title = parseOptionalBoundedString(seoObj['title'], 'seo.title', 160, errors);
    const seoDesc = parseOptionalBoundedString(
      seoObj['description'],
      'seo.description',
      320,
      errors,
    );
    seo = { title, description: seoDesc };
  }

  if (errors.length > 0) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      errors[0]?.message ?? 'Invalid brand payload.',
      errors,
    );
  }

  return {
    name,
    slug,
    description,
    logoUrl,
    bannerImage,
    website,
    countryOfOrigin,
    status,
    isArchived,
    displayOrder,
    seo,
  };
}
