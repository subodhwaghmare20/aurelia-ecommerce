import dotenv from 'dotenv';
import path from 'node:path';
import { APP_DEFAULTS } from '../constants/app.constants';

const nodeEnv = process.env['NODE_ENV'] ?? APP_DEFAULTS.NODE_ENV;
const envFile =
  nodeEnv === 'production' ? '.env.production' : nodeEnv === 'test' ? '.env.test' : '.env';

// Load environment-specific file first, falling back to default .env
dotenv.config({ path: path.resolve(process.cwd(), envFile) });
if (envFile !== '.env') {
  dotenv.config({ path: path.resolve(process.cwd(), '.env') });
}

function appendTestSuffixToMongoUri(rawUri: string): string {
  const queryIdx = rawUri.indexOf('?');
  const base = queryIdx >= 0 ? rawUri.slice(0, queryIdx) : rawUri;
  const query = queryIdx >= 0 ? rawUri.slice(queryIdx) : '';
  const trimmedBase = base.replace(/\/+$/, '');
  const lastSlash = trimmedBase.lastIndexOf('/');
  if (lastSlash <= trimmedBase.indexOf('://') + 2) {
    return `${trimmedBase}/ecommerce_platform_test${query}`;
  }
  const dbName = trimmedBase.slice(lastSlash + 1);
  if (!dbName) {
    return `${trimmedBase}/ecommerce_platform_test${query}`;
  }
  if (/(_test|-test)$/i.test(dbName)) {
    return `${trimmedBase}${query}`;
  }
  return `${trimmedBase.slice(0, lastSlash + 1)}${dbName}_test${query}`;
}

function resolveMongoDbUri(currentEnv: string): string {
  if (currentEnv === 'test') {
    const explicitTestUri = process.env['MONGODB_TEST_URI']?.trim();
    const devUri = process.env['MONGODB_URI']?.trim() || '';
    if (explicitTestUri) {
      if (devUri && explicitTestUri === devUri) {
        throw new Error(
          'MONGODB_TEST_URI must reference an isolated database separate from MONGODB_URI.',
        );
      }
      return explicitTestUri;
    }
    return appendTestSuffixToMongoUri(requireEnvVar('MONGODB_URI'));
  }
  return requireEnvVar('MONGODB_URI');
}

export type CookieSameSiteOption = 'lax' | 'strict' | 'none';
export type EmailProviderOption = 'dev' | 'smtp' | 'ethereal' | 'resend';
export type PaymentProviderOption = 'razorpay';
export type PaymentEnvironmentOption = 'test' | 'live';

export interface EnvConfig {
  readonly port: number;
  readonly nodeEnv: string;
  readonly isProduction: boolean;
  readonly isTest: boolean;
  readonly appName: string;
  readonly apiVersion: string;
  readonly mongoDbUri: string;
  readonly frontendUrls: readonly string[];
  readonly primaryFrontendUrl: string;
  readonly jwtAccessSecret: string;
  readonly jwtRefreshSecret: string;
  readonly jwtAccessExpiry: string;
  readonly jwtAccessExpiryMs: number;
  readonly jwtRefreshExpiry: string;
  readonly jwtRefreshExpiryMs: number;
  readonly jwtRememberMeExpiryMs: number;
  readonly jwtIssuer: string;
  readonly jwtAudience: string;
  readonly cookieSecure: boolean;
  readonly cookieSameSite: CookieSameSiteOption;
  readonly cookieDomain?: string;
  readonly trustProxyHops: boolean | number;
  readonly dbConnectMaxRetries: number;
  readonly dbConnectRetryDelayMs: number;
  readonly maintenanceWorkerEnabled: boolean;
  readonly maintenanceWorkerIntervalMs: number;
  readonly emailProvider: EmailProviderOption;
  readonly emailApiKey: string;
  readonly emailFrom: string;
  readonly emailFromName: string;
  readonly emailFromAddress: string;
  readonly emailReplyTo: string;
  readonly emailHost: string;
  readonly emailPort: number;
  readonly emailUser: string;
  readonly emailWebhookSecret: string;
  readonly notificationWorkerEnabled: boolean;
  readonly notificationWorkerIntervalMs: number;
  readonly notificationMaxRetries: number;
  readonly notificationUnsubscribeSecret: string;
  readonly notificationRealtimeEnabled: boolean;
  readonly passwordResetExpiry: string;
  readonly passwordResetExpiryMs: number;
  readonly emailVerificationExpiry: string;
  readonly emailVerificationExpiryMs: number;
  readonly paymentProvider: PaymentProviderOption;
  readonly paymentEnvironment: PaymentEnvironmentOption;
  readonly razorpayKeyId: string;
  readonly razorpayKeySecret: string;
  readonly razorpayWebhookSecret: string;
  readonly businessLegalName: string;
  readonly businessAddress: string;
  readonly businessSupportEmail: string;
  readonly businessTaxRegistrationId: string | null;
  readonly orderInvoicePrefix: string;
  readonly businessTimezone: string;
  readonly analyticsExcludeTestPayments: boolean;
  readonly analyticsCacheTtlMs: number;
  readonly analyticsMaxRangeDays: number;
  readonly analyticsLowStockThreshold: number;
  readonly mediaStorageProvider: 'local-dev' | 's3' | 'cloudinary';
  readonly mediaS3Bucket: string;
  readonly mediaS3Region: string;
  readonly mediaCloudCdnBaseUrl: string;
  readonly cloudinaryCloudName: string;
  readonly cloudinaryApiKey: string;
  readonly cloudinaryApiSecret: string;
  readonly cloudinaryFolder: string;
  readonly mediaMaxProductImages: number;
  readonly mediaProductImageMaxBytes: number;
  readonly shippingDefaultProvider: string;
  readonly shippingWebhookSecret: string;
  readonly auditRetentionDays: number;
  readonly auditHashSecret: string;
  readonly securitySuspiciousFailedLoginsThreshold: number;
  readonly securitySuspiciousWindowMs: number;
  readonly securityRateLimitSpikeThreshold: number;
  readonly publicSiteUrl: string;
  readonly publicCacheTtlMs: number;
  readonly sitemapPageSize: number;
  readonly slowRequestThresholdMs: number;
}

function parsePort(rawPort: string | undefined, fallback: number): number {
  if (!rawPort) {
    return fallback;
  }

  const parsed = Number.parseInt(rawPort, 10);
  if (Number.isNaN(parsed) || parsed <= 0 || parsed > 65535) {
    throw new Error(`Invalid port environment variable: "${rawPort}"`);
  }

  return parsed;
}

function parseFrontendUrls(rawUrls: string | undefined): readonly string[] {
  const source = rawUrls?.trim() || APP_DEFAULTS.FRONTEND_URL;
  return source
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}

function requireEnvVar(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function requireSecret(name: string): string {
  const value = requireEnvVar(name);
  if (value.length < 32) {
    throw new Error(`${name} must be at least 32 characters long for cryptographic safety.`);
  }
  return value;
}

export function parseDurationToMs(raw: string | undefined, fallback: string): number {
  const value = (raw?.trim() || fallback).toLowerCase();
  const match = /^(\d+)\s*(ms|s|m|h|d)?$/.exec(value);
  if (!match) {
    throw new Error(`Invalid duration string: "${raw}"`);
  }

  const amount = Number.parseInt(match[1] ?? '0', 10);
  const unit = match[2] ?? 's';
  const multipliers: Record<string, number> = {
    ms: 1,
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000,
  };
  return amount * (multipliers[unit] ?? 1000);
}

function parseBoolean(raw: string | undefined, fallback: boolean): boolean {
  if (!raw) {
    return fallback;
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'true' || normalized === '1') return true;
  if (normalized === 'false' || normalized === '0') return false;
  throw new Error(`Invalid boolean value: "${raw}"`);
}

function parseSameSite(raw: string | undefined): CookieSameSiteOption {
  const normalized = (raw?.trim().toLowerCase() || 'lax') as CookieSameSiteOption;
  if (normalized !== 'lax' && normalized !== 'strict' && normalized !== 'none') {
    throw new Error(`Invalid COOKIE_SAME_SITE value: "${raw}"`);
  }
  return normalized;
}

function parseEmailProvider(raw: string | undefined): EmailProviderOption {
  const normalized = (raw?.trim().toLowerCase() || 'dev') as EmailProviderOption;
  if (
    normalized !== 'dev' &&
    normalized !== 'smtp' &&
    normalized !== 'ethereal' &&
    normalized !== 'resend'
  ) {
    throw new Error(`Invalid EMAIL_PROVIDER value: "${raw}"`);
  }
  return normalized;
}

function parsePaymentProvider(raw: string | undefined): PaymentProviderOption {
  const normalized = (raw?.trim().toLowerCase() || 'razorpay') as PaymentProviderOption;
  if (normalized !== 'razorpay') {
    throw new Error(`Unsupported PAYMENT_PROVIDER value: "${raw}"`);
  }
  return normalized;
}

function parsePaymentEnvironment(raw: string | undefined): PaymentEnvironmentOption {
  const normalized = (raw?.trim().toLowerCase() || 'test') as PaymentEnvironmentOption;
  if (normalized !== 'test' && normalized !== 'live') {
    throw new Error(`Invalid PAYMENT_ENVIRONMENT value: "${raw}"`);
  }
  return normalized;
}

function parseTrustProxy(raw: string | undefined, defaultProd: boolean): boolean | number {
  if (!raw || raw.trim().length === 0) {
    return defaultProd ? 1 : false;
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'true') return 1;
  if (normalized === 'false' || normalized === '0') return false;
  const parsed = Number.parseInt(normalized, 10);
  if (!Number.isNaN(parsed) && parsed > 0 && parsed <= 10) {
    return parsed;
  }
  throw new Error(`Invalid TRUST_PROXY value: "${raw}"`);
}

function assertProductionSafeSecret(name: string, value: string, prodMode: boolean): void {
  if (!prodMode) {
    return;
  }
  const lower = value.toLowerCase();
  if (
    lower.includes('replace-with-') ||
    lower.includes('changeme') ||
    lower.startsWith('dev-') ||
    lower.startsWith('test-')
  ) {
    throw new Error(`${name} cannot use a placeholder or development secret in production.`);
  }
}

const isProduction = nodeEnv === 'production';
const frontendUrls = parseFrontendUrls(process.env['FRONTEND_URL']);
const jwtAccessSecret = requireSecret('JWT_ACCESS_SECRET');
const jwtRefreshSecret = requireSecret('JWT_REFRESH_SECRET');

assertProductionSafeSecret('JWT_ACCESS_SECRET', jwtAccessSecret, isProduction);
assertProductionSafeSecret('JWT_REFRESH_SECRET', jwtRefreshSecret, isProduction);

if (jwtAccessSecret === jwtRefreshSecret) {
  throw new Error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be distinct values.');
}

const cookieSameSite = parseSameSite(process.env['COOKIE_SAME_SITE']);
const cookieSecure = parseBoolean(process.env['COOKIE_SECURE'], isProduction);
const rawCookieDomain = process.env['COOKIE_DOMAIN']?.trim();
const cookieDomain = rawCookieDomain && rawCookieDomain.length > 0 ? rawCookieDomain : undefined;

if (cookieSameSite === 'none' && !cookieSecure) {
  throw new Error('COOKIE_SECURE must be true when COOKIE_SAME_SITE=none.');
}
if (isProduction && frontendUrls.some((origin) => origin === '*')) {
  throw new Error('CORS wildcard "*" is forbidden in production when credentials are enabled.');
}

const rawMediaProvider = process.env['MEDIA_STORAGE_PROVIDER']?.trim().toLowerCase() || '';
const mediaStorageProvider: 'local-dev' | 's3' | 'cloudinary' =
  rawMediaProvider === 's3' ? 's3' : rawMediaProvider === 'cloudinary' ? 'cloudinary' : 'local-dev';
const mediaS3Bucket = process.env['MEDIA_S3_BUCKET']?.trim() || '';
const mediaS3Region = process.env['MEDIA_S3_REGION']?.trim() || '';
const cloudinaryCloudName = process.env['CLOUDINARY_CLOUD_NAME']?.trim() || '';
const cloudinaryApiKey = process.env['CLOUDINARY_API_KEY']?.trim() || '';
const cloudinaryApiSecret = process.env['CLOUDINARY_API_SECRET']?.trim() || '';
const cloudinaryFolder = process.env['CLOUDINARY_FOLDER']?.trim() || 'aurelia-commerce';

if (isProduction && mediaStorageProvider === 's3' && (!mediaS3Bucket || !mediaS3Region)) {
  throw new Error(
    'MEDIA_S3_BUCKET and MEDIA_S3_REGION are required when MEDIA_STORAGE_PROVIDER=s3 in production.',
  );
}
if (
  isProduction &&
  mediaStorageProvider === 'cloudinary' &&
  (!cloudinaryCloudName || !cloudinaryApiKey || !cloudinaryApiSecret)
) {
  throw new Error(
    'CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET are required when MEDIA_STORAGE_PROVIDER=cloudinary in production.',
  );
}

const jwtAccessExpiry = process.env['JWT_ACCESS_EXPIRY']?.trim() || '15m';
const jwtRefreshExpiry = process.env['JWT_REFRESH_EXPIRY']?.trim() || '7d';
const passwordResetExpiry = process.env['PASSWORD_RESET_EXPIRY']?.trim() || '15m';
const emailVerificationExpiry = process.env['EMAIL_VERIFICATION_EXPIRY']?.trim() || '24h';

const paymentProvider = parsePaymentProvider(process.env['PAYMENT_PROVIDER']);
const paymentEnvironment = parsePaymentEnvironment(process.env['PAYMENT_ENVIRONMENT']);
const razorpayKeyId = process.env['RAZORPAY_KEY_ID']?.trim() || '';
const razorpayKeySecret = process.env['RAZORPAY_KEY_SECRET']?.trim() || '';
const razorpayWebhookSecret = process.env['RAZORPAY_WEBHOOK_SECRET']?.trim() || '';

if (paymentEnvironment === 'test' && razorpayKeyId.startsWith('rzp_live_')) {
  throw new Error('Live Razorpay key cannot be used while PAYMENT_ENVIRONMENT=test.');
}
if (paymentEnvironment === 'live') {
  if (razorpayKeyId.startsWith('rzp_test_')) {
    throw new Error('Test Razorpay key cannot be used while PAYMENT_ENVIRONMENT=live.');
  }
  if (isProduction && (!razorpayKeyId || !razorpayKeySecret || !razorpayWebhookSecret)) {
    throw new Error(
      'RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, and RAZORPAY_WEBHOOK_SECRET are required in live production mode.',
    );
  }
}

export const envConfig: EnvConfig = {
  port: parsePort(process.env['PORT'], APP_DEFAULTS.PORT),
  nodeEnv,
  isProduction,
  isTest: nodeEnv === 'test',
  appName: process.env['APP_NAME']?.trim() || APP_DEFAULTS.APPLICATION_NAME,
  apiVersion: process.env['API_VERSION']?.trim() || APP_DEFAULTS.API_VERSION,
  mongoDbUri: resolveMongoDbUri(nodeEnv),
  frontendUrls,
  primaryFrontendUrl: frontendUrls[0] ?? 'http://localhost:4000',
  jwtAccessSecret,
  jwtRefreshSecret,
  jwtAccessExpiry,
  jwtAccessExpiryMs: parseDurationToMs(jwtAccessExpiry, '15m'),
  jwtRefreshExpiry,
  jwtRefreshExpiryMs: parseDurationToMs(jwtRefreshExpiry, '7d'),
  jwtRememberMeExpiryMs: parseDurationToMs('30d', '30d'),
  jwtIssuer: process.env['JWT_ISSUER']?.trim() || 'aurelia-commerce-api',
  jwtAudience: process.env['JWT_AUDIENCE']?.trim() || 'aurelia-commerce-web',
  cookieSecure,
  cookieSameSite,
  ...(cookieDomain ? { cookieDomain } : {}),
  trustProxyHops: parseTrustProxy(process.env['TRUST_PROXY'], isProduction),
  dbConnectMaxRetries: Math.max(
    1,
    Math.min(
      15,
      Number.parseInt(
        process.env['DB_CONNECT_MAX_RETRIES']?.trim() || (isProduction ? '5' : '1'),
        10,
      ) || (isProduction ? 5 : 1),
    ),
  ),
  dbConnectRetryDelayMs: Math.max(
    250,
    Math.min(
      30_000,
      Number.parseInt(process.env['DB_CONNECT_RETRY_DELAY_MS']?.trim() || '2000', 10) || 2000,
    ),
  ),
  maintenanceWorkerEnabled: parseBoolean(
    process.env['MAINTENANCE_WORKER_ENABLED'],
    nodeEnv !== 'test',
  ),
  maintenanceWorkerIntervalMs: Math.max(
    30_000,
    Math.min(
      3_600_000,
      Number.parseInt(process.env['MAINTENANCE_WORKER_INTERVAL_MS']?.trim() || '300000', 10) ||
        300_000,
    ),
  ),
  emailProvider: parseEmailProvider(process.env['EMAIL_PROVIDER']),
  emailApiKey: process.env['RESEND_API_KEY']?.trim() || process.env['EMAIL_API_KEY']?.trim() || '',
  emailFrom:
    process.env['EMAIL_FROM']?.trim() ||
    `${process.env['EMAIL_FROM_NAME']?.trim() || 'Aurelia Commerce'} <${
      process.env['EMAIL_FROM_ADDRESS']?.trim() || 'no-reply@aureliacommerce.local'
    }>`,
  emailFromName: process.env['EMAIL_FROM_NAME']?.trim() || 'Aurelia Commerce',
  emailFromAddress: process.env['EMAIL_FROM_ADDRESS']?.trim() || 'no-reply@aureliacommerce.local',
  emailReplyTo:
    process.env['EMAIL_REPLY_TO']?.trim() ||
    process.env['BUSINESS_SUPPORT_EMAIL']?.trim() ||
    'support@aureliacommerce.local',
  emailHost: process.env['EMAIL_HOST']?.trim() || '',
  emailPort: parsePort(process.env['EMAIL_PORT'], 587),
  emailUser: process.env['EMAIL_USER']?.trim() || '',
  emailWebhookSecret: process.env['EMAIL_WEBHOOK_SECRET']?.trim() || '',
  notificationWorkerEnabled: parseBoolean(
    process.env['NOTIFICATION_WORKER_ENABLED'],
    nodeEnv !== 'test',
  ),
  notificationWorkerIntervalMs: Math.max(
    1000,
    Math.min(
      60_000,
      Number.parseInt(process.env['NOTIFICATION_WORKER_INTERVAL_MS']?.trim() || '5000', 10) || 5000,
    ),
  ),
  notificationMaxRetries: Math.max(
    1,
    Math.min(10, Number.parseInt(process.env['NOTIFICATION_MAX_RETRIES']?.trim() || '5', 10) || 5),
  ),
  notificationUnsubscribeSecret:
    process.env['NOTIFICATION_UNSUBSCRIBE_SECRET']?.trim() || jwtRefreshSecret,
  notificationRealtimeEnabled: parseBoolean(process.env['NOTIFICATION_REALTIME_ENABLED'], true),
  passwordResetExpiry,
  passwordResetExpiryMs: parseDurationToMs(passwordResetExpiry, '15m'),
  emailVerificationExpiry,
  emailVerificationExpiryMs: parseDurationToMs(emailVerificationExpiry, '24h'),
  paymentProvider,
  paymentEnvironment,
  razorpayKeyId,
  razorpayKeySecret,
  razorpayWebhookSecret,
  businessLegalName: process.env['BUSINESS_LEGAL_NAME']?.trim() || 'Aurelia Commerce',
  businessAddress: process.env['BUSINESS_ADDRESS']?.trim() || '',
  businessSupportEmail:
    process.env['BUSINESS_SUPPORT_EMAIL']?.trim() || 'support@aureliacommerce.local',
  businessTaxRegistrationId: process.env['BUSINESS_TAX_REGISTRATION_ID']?.trim() || null,
  orderInvoicePrefix: process.env['ORDER_INVOICE_PREFIX']?.trim() || 'ORD-SUM',
  businessTimezone: process.env['BUSINESS_TIMEZONE']?.trim() || 'Asia/Kolkata',
  analyticsExcludeTestPayments:
    process.env['ANALYTICS_EXCLUDE_TEST_PAYMENTS'] !== undefined
      ? process.env['ANALYTICS_EXCLUDE_TEST_PAYMENTS'].trim().toLowerCase() === 'true'
      : isProduction,
  analyticsCacheTtlMs: Math.max(
    0,
    Math.min(
      300_000,
      Number.parseInt(process.env['ANALYTICS_CACHE_TTL_MS']?.trim() || '45000', 10) || 45_000,
    ),
  ),
  analyticsMaxRangeDays: Math.max(
    7,
    Math.min(
      730,
      Number.parseInt(process.env['ANALYTICS_MAX_RANGE_DAYS']?.trim() || '366', 10) || 366,
    ),
  ),
  analyticsLowStockThreshold: Math.max(
    1,
    Math.min(
      100,
      Number.parseInt(process.env['ANALYTICS_LOW_STOCK_THRESHOLD']?.trim() || '10', 10) || 10,
    ),
  ),
  mediaStorageProvider,
  mediaS3Bucket,
  mediaS3Region,
  mediaCloudCdnBaseUrl: process.env['MEDIA_CLOUD_CDN_BASE_URL']?.trim() || '',
  cloudinaryCloudName,
  cloudinaryApiKey,
  cloudinaryApiSecret,
  cloudinaryFolder,
  mediaMaxProductImages: Math.max(
    1,
    Math.min(
      20,
      Number.parseInt(process.env['MEDIA_MAX_PRODUCT_IMAGES']?.trim() || '10', 10) || 10,
    ),
  ),
  mediaProductImageMaxBytes: Math.max(
    512 * 1024,
    Math.min(
      10 * 1024 * 1024,
      Number.parseInt(process.env['MEDIA_PRODUCT_IMAGE_MAX_BYTES']?.trim() || '5242880', 10) ||
        5_242_880,
    ),
  ),
  shippingDefaultProvider:
    process.env['SHIPPING_DEFAULT_PROVIDER']?.trim().toLowerCase() || 'manual',
  shippingWebhookSecret: process.env['SHIPPING_WEBHOOK_SECRET']?.trim() || '',
  auditRetentionDays: Math.max(
    30,
    Math.min(3650, Number.parseInt(process.env['AUDIT_RETENTION_DAYS']?.trim() || '90', 10) || 90),
  ),
  auditHashSecret: process.env['AUDIT_HASH_SECRET']?.trim() || jwtRefreshSecret,
  securitySuspiciousFailedLoginsThreshold: Math.max(
    3,
    Math.min(
      50,
      Number.parseInt(
        process.env['SECURITY_SUSPICIOUS_FAILED_LOGINS_THRESHOLD']?.trim() || '5',
        10,
      ) || 5,
    ),
  ),
  securitySuspiciousWindowMs: Math.max(
    60_000,
    Math.min(
      3_600_000,
      Number.parseInt(process.env['SECURITY_SUSPICIOUS_WINDOW_MS']?.trim() || '900000', 10) ||
        900_000,
    ),
  ),
  securityRateLimitSpikeThreshold: Math.max(
    3,
    Math.min(
      200,
      Number.parseInt(process.env['SECURITY_RATE_LIMIT_SPIKE_THRESHOLD']?.trim() || '10', 10) || 10,
    ),
  ),
  publicSiteUrl: (() => {
    const rawSite = (
      process.env['PUBLIC_SITE_URL']?.trim() ||
      frontendUrls[0] ||
      APP_DEFAULTS.FRONTEND_URL
    ).replace(/\/+$/, '');
    if (
      isProduction &&
      rawSite.startsWith('http://') &&
      !rawSite.includes('localhost') &&
      !rawSite.includes('127.0.0.1')
    ) {
      return `https://${rawSite.slice('http://'.length)}`;
    }
    return rawSite;
  })(),
  publicCacheTtlMs: Math.max(
    0,
    Math.min(
      600_000,
      process.env['PUBLIC_CACHE_TTL_MS'] !== undefined
        ? Number.parseInt(process.env['PUBLIC_CACHE_TTL_MS'].trim(), 10) || 0
        : 60_000,
    ),
  ),
  sitemapPageSize: Math.max(
    50,
    Math.min(
      50_000,
      Number.parseInt(process.env['SITEMAP_PAGE_SIZE']?.trim() || '1000', 10) || 1000,
    ),
  ),
  slowRequestThresholdMs: Math.max(
    20,
    Math.min(
      10_000,
      Number.parseInt(process.env['SLOW_REQUEST_THRESHOLD_MS']?.trim() || '400', 10) || 400,
    ),
  ),
};
