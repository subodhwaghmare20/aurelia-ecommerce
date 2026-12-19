import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import express from 'express';
import { join } from 'node:path';
import { environment } from './environments/environment';

const browserDistFolder = join(import.meta.dirname, '../browser');

const app = express();
const angularApp = new AngularNodeAppEngine();

app.disable('x-powered-by');
app.set('trust proxy', 1);

function resolveBackendApiOrigin(): string {
  const override = process.env['API_ORIGIN']?.trim();
  if (override) {
    return override.replace(/\/+$/, '');
  }
  try {
    return new URL(environment.apiBaseUrl).origin;
  } catch {
    return 'http://127.0.0.1:5000';
  }
}

const BACKEND_ORIGIN = resolveBackendApiOrigin();

function isPrivateOrAuthPath(path: string): boolean {
  return (
    path.startsWith('/login') ||
    path.startsWith('/register') ||
    path.startsWith('/verify-email') ||
    path.startsWith('/forgot-password') ||
    path.startsWith('/reset-password') ||
    path.startsWith('/unsubscribe') ||
    path.startsWith('/cart') ||
    path.startsWith('/checkout') ||
    path.startsWith('/order-confirmation') ||
    path.startsWith('/account') ||
    path.startsWith('/admin') ||
    path.startsWith('/unauthorized') ||
    path.startsWith('/not-found')
  );
}

function isSearchOrUtilityPath(path: string): boolean {
  return path.startsWith('/search') || path.startsWith('/compare');
}

function buildFallbackRobotsTxt(req: express.Request): string {
  const host = req.get('x-forwarded-host') || req.get('host') || 'localhost:4000';
  const proto = req.get('x-forwarded-proto') || req.protocol || 'http';
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /account',
    'Disallow: /cart',
    'Disallow: /checkout',
    'Disallow: /order-confirmation',
    'Disallow: /login',
    'Disallow: /register',
    'Disallow: /forgot-password',
    'Disallow: /reset-password',
    'Disallow: /verify-email',
    'Disallow: /unsubscribe',
    'Disallow: /search',
    'Disallow: /compare',
    'Disallow: /unauthorized',
    'Disallow: /api/',
    `Sitemap: ${proto}://${host}/sitemap.xml`,
  ].join('\n');
}

async function proxySeoDocument(
  req: express.Request,
  res: express.Response,
  upstreamPath: string,
  expectedContentType: string,
  fallbackBody?: string,
): Promise<void> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3000);
  try {
    const host = req.get('x-forwarded-host') || req.get('host') || '';
    const proto = req.get('x-forwarded-proto') || req.protocol || 'http';
    const upstream = await fetch(`${BACKEND_ORIGIN}${upstreamPath}`, {
      headers: {
        ...(host ? { 'x-forwarded-host': host } : {}),
        'x-forwarded-proto': proto,
      },
      signal: controller.signal,
    });
    const body = await upstream.text();
    res.setHeader('Content-Type', upstream.headers.get('content-type') ?? expectedContentType);
    res.setHeader(
      'Cache-Control',
      upstream.headers.get('cache-control') ?? 'public, max-age=300, stale-while-revalidate=600',
    );
    res.status(upstream.status).send(body);
  } catch {
    if (fallbackBody !== undefined) {
      res.setHeader('Content-Type', expectedContentType);
      res.setHeader('Cache-Control', 'public, max-age=60');
      res.status(200).send(fallbackBody);
      return;
    }
    res.setHeader('Content-Type', expectedContentType);
    res
      .status(503)
      .send('<?xml version="1.0" encoding="UTF-8"?><!-- Sitemap upstream unavailable -->');
  } finally {
    clearTimeout(timeout);
  }
}

const ENABLE_API_PROXY = process.env['ENABLE_API_PROXY']?.trim().toLowerCase() === 'true';

async function readIncomingBody(req: express.Request): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

app.get('/health', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, private');
  res.status(200).json({
    success: true,
    data: {
      service: 'frontend-ssr',
      status: 'running',
      timestamp: new Date().toISOString(),
    },
  });
});

app.use(['/api', '/uploads'], async (req, res, next) => {
  if (!ENABLE_API_PROXY) {
    next();
    return;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 55_000);
  try {
    const method = req.method.toUpperCase();
    const forwardHeaders = new Headers();
    const skipReqHeaders = new Set([
      'host',
      'connection',
      'content-length',
      'accept-encoding',
      'transfer-encoding',
    ]);
    for (const [key, val] of Object.entries(req.headers)) {
      const lower = key.toLowerCase();
      if (skipReqHeaders.has(lower) || val === undefined) {
        continue;
      }
      if (Array.isArray(val)) {
        for (const item of val) forwardHeaders.append(key, item);
      } else {
        forwardHeaders.set(key, val);
      }
    }

    const hostHeader = req.get('x-forwarded-host') || req.get('host') || '';
    if (hostHeader) {
      forwardHeaders.set('x-forwarded-host', hostHeader);
    }
    forwardHeaders.set(
      'x-forwarded-proto',
      req.get('x-forwarded-proto') || req.protocol || 'https',
    );

    const hasBody = method !== 'GET' && method !== 'HEAD';
    const rawBody = hasBody ? await readIncomingBody(req) : undefined;

    const upstream = await fetch(`${BACKEND_ORIGIN}${req.originalUrl}`, {
      method,
      headers: forwardHeaders,
      ...(hasBody && rawBody && rawBody.length > 0 ? { body: new Uint8Array(rawBody) } : {}),
      redirect: 'manual',
      signal: controller.signal,
    });

    const skipResHeaders = new Set([
      'content-encoding',
      'content-length',
      'transfer-encoding',
      'connection',
      'keep-alive',
      'set-cookie',
    ]);
    upstream.headers.forEach((value, key) => {
      if (!skipResHeaders.has(key.toLowerCase())) {
        res.setHeader(key, value);
      }
    });

    const setCookies = upstream.headers.getSetCookie?.() ?? [];
    for (const cookieStr of setCookies) {
      res.append('Set-Cookie', cookieStr);
    }

    const payload = Buffer.from(await upstream.arrayBuffer());
    res.status(upstream.status).send(payload);
  } catch {
    if (!res.headersSent) {
      res.status(502).json({
        success: false,
        message: 'Backend service is waking up or temporarily unreachable. Please retry.',
      });
    }
  } finally {
    clearTimeout(timeout);
  }
});

app.use(['/api', '/uploads'], async (req, res, next) => {
  if (!ENABLE_API_PROXY) {
    next();
    return;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 55_000);
  try {
    const method = req.method.toUpperCase();
    const forwardHeaders = new Headers();
    const skipReqHeaders = new Set([
      'host',
      'connection',
      'content-length',
      'accept-encoding',
      'transfer-encoding',
    ]);
    for (const [key, val] of Object.entries(req.headers)) {
      const lower = key.toLowerCase();
      if (skipReqHeaders.has(lower) || val === undefined) {
        continue;
      }
      if (Array.isArray(val)) {
        for (const item of val) forwardHeaders.append(key, item);
      } else {
        forwardHeaders.set(key, val);
      }
    }

    const hostHeader = req.get('x-forwarded-host') || req.get('host') || '';
    if (hostHeader) {
      forwardHeaders.set('x-forwarded-host', hostHeader);
    }
    forwardHeaders.set('x-forwarded-proto', req.get('x-forwarded-proto') || req.protocol || 'https');

    const hasBody = method !== 'GET' && method !== 'HEAD';
    const rawBody = hasBody ? await readIncomingBody(req) : undefined;

    const upstream = await fetch(`${BACKEND_ORIGIN}${req.originalUrl}`, {
      method,
      headers: forwardHeaders,
      ...(hasBody && rawBody && rawBody.length > 0 ? { body: new Uint8Array(rawBody) } : {}),
      redirect: 'manual',
      signal: controller.signal,
    });

    const skipResHeaders = new Set([
      'content-encoding',
      'content-length',
      'transfer-encoding',
      'connection',
      'keep-alive',
      'set-cookie',
    ]);
    upstream.headers.forEach((value, key) => {
      if (!skipResHeaders.has(key.toLowerCase())) {
        res.setHeader(key, value);
      }
    });

    const setCookies = upstream.headers.getSetCookie?.() ?? [];
    for (const cookieStr of setCookies) {
      res.append('Set-Cookie', cookieStr);
    }

    const payload = Buffer.from(await upstream.arrayBuffer());
    res.status(upstream.status).send(payload);
  } catch {
    if (!res.headersSent) {
      res.status(502).json({
        success: false,
        message: 'Backend service is waking up or temporarily unreachable. Please retry.',
      });
    }
  } finally {
    clearTimeout(timeout);
  }
});

app.get('/robots.txt', (req, res) => {
  void proxySeoDocument(
    req,
    res,
    '/robots.txt',
    'text/plain; charset=utf-8',
    buildFallbackRobotsTxt(req),
  );
});

app.get('/sitemap.xml', (req, res) => {
  void proxySeoDocument(req, res, '/sitemap.xml', 'application/xml; charset=utf-8');
});

app.get('/sitemaps/:segment', (req, res) => {
  const segment = req.params['segment'] ?? '';
  if (!/^[a-z0-9-]+\.xml$/i.test(segment)) {
    res.status(404).type('text/plain').send('Not Found');
    return;
  }
  void proxySeoDocument(req, res, `/sitemaps/${segment}`, 'application/xml; charset=utf-8');
});

/**
 * Serve static files from /browser
 */
app.use(
  express.static(browserDistFolder, {
    maxAge: '1y',
    index: false,
    redirect: false,
  }),
);

/**
 * Handle all other requests by rendering the Angular application.
 */
app.use((req, res, next) => {
  const ssrStartNs = process.hrtime.bigint();
  const cookieHeader = req.headers.cookie ?? '';
  const hasAuthCookie =
    cookieHeader.includes('aurelia_access_token=') ||
    cookieHeader.includes('aurelia_refresh_token=') ||
    cookieHeader.includes('aurelia_guest_cart=');
  const isPrivatePage = isPrivateOrAuthPath(req.path);
  const isNoIndexFollowPage = isSearchOrUtilityPath(req.path);

  res.setHeader('Vary', 'Cookie');
  if (hasAuthCookie || isPrivatePage) {
    res.setHeader('Cache-Control', 'no-store, private');
  }
  if (isPrivatePage) {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  } else if (isNoIndexFollowPage) {
    res.setHeader('X-Robots-Tag', 'noindex, follow');
  }

  angularApp
    .handle(req)
    .then((response) => {
      if (!response) {
        next();
        return;
      }

      const durationMs = Number(process.hrtime.bigint() - ssrStartNs) / 1_000_000;
      const headers = new Headers(response.headers);
      headers.set('Vary', 'Cookie');
      headers.set('Server-Timing', `ssr;dur=${durationMs.toFixed(1)}`);
      headers.set('X-Content-Type-Options', 'nosniff');
      headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
      headers.set('X-Frame-Options', 'DENY');

      if (response.status >= 400 || isPrivatePage) {
        headers.set('X-Robots-Tag', 'noindex, nofollow');
      } else if (isNoIndexFollowPage) {
        headers.set('X-Robots-Tag', 'noindex, follow');
      }

      if (hasAuthCookie || isPrivatePage || response.status >= 400) {
        headers.set('Cache-Control', 'no-store, private');
      } else if (req.method === 'GET' && response.status === 200) {
        headers.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=120');
      }

      const securedResponse = new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
      void writeResponseToNodeResponse(securedResponse, res);
    })
    .catch(next);
});

/**
 * Start the server if this module is the main entry point, or it is ran via PM2.
 * The server listens on the port defined by the `PORT` environment variable, or defaults to 4000.
 */
if (isMainModule(import.meta.url) || process.env['pm_id']) {
  const port = process.env['PORT'] || 4000;
  const server = app.listen(port, (error) => {
    if (error) {
      throw error;
    }

    console.log(`Node Express SSR server listening on http://localhost:${port}`);
  });

  let shuttingDown = false;
  const gracefulStop = (signal: string): void => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    console.log(`[SSR] Received ${signal}. Closing SSR HTTP server...`);
    server.close(() => {
      console.log('[SSR] SSR HTTP server closed cleanly.');
      process.exit(0);
    });
  };

  process.on('SIGINT', () => gracefulStop('SIGINT'));
  process.on('SIGTERM', () => gracefulStop('SIGTERM'));
}

/**
 * Request handler used by the Angular CLI (for dev-server and during build) or Firebase Cloud Functions.
 */
export const reqHandler = createNodeRequestHandler(app);
