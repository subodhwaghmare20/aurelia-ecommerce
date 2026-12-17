import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { corsConfig } from './config/cors.config';
import { envConfig } from './config/env.config';
import { errorMiddleware } from './middlewares/error.middleware';
import { notFoundMiddleware } from './middlewares/not-found.middleware';
import { requestLogger } from './middlewares/request-logger.middleware';
import { rejectNoSqlOperators } from './middlewares/security.middleware';
import { createWebhookRouter } from './features/payments/routes/webhook.routes';
import { seoController } from './features/seo/controllers/seo.controller';
import { createApiRouter } from './routes';
import { asyncHandler } from './utils/async-handler.util';
import { localStorageProvider } from './storage/local-storage.provider';

export function createApp(): Express {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', envConfig.trustProxyHops);

  const cdnOrigin = (() => {
    if (!envConfig.mediaCloudCdnBaseUrl) return null;
    try {
      return new URL(envConfig.mediaCloudCdnBaseUrl).origin;
    } catch {
      return null;
    }
  })();

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      frameguard: { action: 'deny' },
      hsts:
        envConfig.isProduction && envConfig.cookieSecure
          ? { maxAge: 31536000, includeSubDomains: true }
          : false,
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", 'https://checkout.razorpay.com'],
          frameSrc: ["'self'", 'https://api.razorpay.com', 'https://checkout.razorpay.com'],
          connectSrc: [
            "'self'",
            'https://api.razorpay.com',
            'https://lumberjack.razorpay.com',
            ...envConfig.frontendUrls,
          ],
          imgSrc: ["'self'", 'data:', 'blob:', 'https:', ...(cdnOrigin ? [cdnOrigin] : [])],
          styleSrc: ["'self'", "'unsafe-inline'"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          frameAncestors: ["'none'"],
        },
      },
    }),
  );
  app.use(cors(corsConfig));
  app.use(cookieParser());
  // Razorpay webhooks require the exact raw Buffer body prior to express.json()
  app.use(`/api/${envConfig.apiVersion}/webhooks`, createWebhookRouter());
  app.use(express.json({ limit: '256kb' }));
  app.use(express.urlencoded({ extended: true, limit: '256kb' }));
  app.use(rejectNoSqlOperators);
  app.use(requestLogger);

  app.use(
    '/uploads',
    express.static(localStorageProvider.getBaseUploadDir(), {
      dotfiles: 'deny',
      index: false,
      maxAge: '1h',
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Content-Security-Policy', "default-src 'none'");
      },
    }),
  );

  app.use(
    [
      `/api/${envConfig.apiVersion}/auth`,
      `/api/${envConfig.apiVersion}/users`,
      `/api/${envConfig.apiVersion}/admin`,
      `/api/${envConfig.apiVersion}/cart`,
      `/api/${envConfig.apiVersion}/checkout`,
      `/api/${envConfig.apiVersion}/orders`,
      `/api/${envConfig.apiVersion}/payments`,
      `/api/${envConfig.apiVersion}/coupons`,
      `/api/${envConfig.apiVersion}/support`,
      `/api/${envConfig.apiVersion}/returns`,
      `/api/${envConfig.apiVersion}/refunds`,
      `/api/${envConfig.apiVersion}/reviews`,
      `/api/${envConfig.apiVersion}/questions`,
      `/api/${envConfig.apiVersion}/notifications`,
    ],
    (_req, res, next) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.setHeader('Pragma', 'no-cache');
      next();
    },
  );

  app.get('/robots.txt', seoController.getRobotsTxt);
  app.get('/sitemap.xml', asyncHandler(seoController.getSitemapIndex));
  app.get('/sitemaps/:segment', asyncHandler(seoController.getSitemapSegment));

  app.use(
    [
      `/api/${envConfig.apiVersion}/products`,
      `/api/${envConfig.apiVersion}/categories`,
      `/api/${envConfig.apiVersion}/brands`,
      `/api/${envConfig.apiVersion}/promotions`,
    ],
    (req, res, next) => {
      if (req.method === 'GET') {
        res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=120');
      }
      next();
    },
  );

  app.use(`/api/${envConfig.apiVersion}`, createApiRouter());

  app.use(notFoundMiddleware);
  app.use(errorMiddleware);

  return app;
}
