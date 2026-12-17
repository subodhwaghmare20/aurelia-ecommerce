import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const BACKEND_URL = 'http://127.0.0.1:5000/api/v1';

function provisionQaAccountRole(email: string, role: 'customer' | 'super_admin'): void {
  const backendDir = path.resolve(__dirname, '../backend');
  const tsxCli = path.resolve(backendDir, 'node_modules/tsx/dist/cli.mjs');
  const script = `
    import mongoose from 'mongoose';
    import { databaseConfig } from './src/config/database.config';
    import { UserModel } from './src/modules/users/models/user.model';
    async function run() {
      await mongoose.connect(databaseConfig.uri, databaseConfig.options);
      await UserModel.updateOne(
        { email: process.argv[1] },
        { $set: { emailVerified: true, roles: [process.argv[2]], activatedAt: new Date() } }
      ).exec();
      await mongoose.disconnect();
    }
    run().catch((e) => { console.error(e); process.exit(1); });
  `;
  execFileSync(process.execPath, [tsxCli, '-e', script, email, role], {
    cwd: backendDir,
    env: { ...process.env, NODE_ENV: 'test' },
    stdio: 'inherit',
  });
}

test.describe('Module 24 End-to-End Storefront, SSR, Admin, Responsive & A11y QA Suite', () => {
  test('verifies JS-disabled SSR HTML, SEO metadata, structured data, sitemap, and 404 handling', async ({
    browser,
    request,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();

    await page.goto('http://localhost:4000/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('h1')).toBeVisible();
    expect(await page.title()).toContain('Aurelia Commerce');
    expect(await page.locator('link[rel="canonical"]').getAttribute('href')).toContain(
      'http://localhost:4000/',
    );
    expect(await page.locator('script[data-ld-id="organization-ld"]').count()).toBe(1);
    expect(await page.locator('script[data-ld-id="website-ld"]').count()).toBe(1);

    const pdpRes = await page.goto(
      'http://localhost:4000/products/sony-wh-900-pro-anc-headphones',
      {
        waitUntil: 'domcontentloaded',
      },
    );
    expect(pdpRes?.status()).toBe(200);
    await expect(page.locator('h1')).toContainText('WH-900 Pro');
    const pdpLdRaw = await page.locator('script[data-ld-id="product-ld"]').textContent();
    expect(pdpLdRaw).toContain('"@type":"Product"');
    expect(pdpLdRaw).toContain('SNY-WH900-BLK');

    const missingPdpRes = await page.goto('http://localhost:4000/products/nonexistent-qa-slug', {
      waitUntil: 'domcontentloaded',
    });
    expect(missingPdpRes?.status()).toBe(404);
    expect(await page.locator('meta[name="robots"]').getAttribute('content')).toBe(
      'noindex, nofollow',
    );

    const sitemapRes = await request.get('http://localhost:4000/sitemaps/products-1.xml');
    expect(sitemapRes.status()).toBe(200);
    const sitemapXml = await sitemapRes.text();
    expect(sitemapXml).toContain('/products/sony-wh-900-pro-anc-headphones');
    expect(sitemapXml).not.toContain('sony-upcoming-8k-cinema-draft');

    await context.close();
  });

  test('executes full customer shopping, auth, cart, address, and admin verification workflows', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const ts = Date.now();
    const custEmail = `e2e-cust-${ts}@qa.local`;
    const adminEmail = `e2e-admin-${ts}@qa.local`;
    const password = 'E2e!StrongPassword9';

    // Seed isolated customer & super_admin accounts via backend auth register + test verifier
    const regCust = await page.request.post(`${BACKEND_URL}/auth/register`, {
      data: {
        firstName: 'E2E',
        lastName: 'Customer',
        email: custEmail,
        mobileNumber: `+9193${String(ts).slice(-8)}`,
        password,
        confirmPassword: password,
        acceptedTerms: true,
      },
    });
    expect(regCust.status()).toBe(201);
    provisionQaAccountRole(custEmail, 'customer');

    const regAdmin = await page.request.post(`${BACKEND_URL}/auth/register`, {
      data: {
        firstName: 'E2E',
        lastName: 'Admin',
        email: adminEmail,
        mobileNumber: `+9192${String(ts).slice(-8)}`,
        password,
        confirmPassword: password,
        acceptedTerms: true,
      },
    });
    expect(regAdmin.status()).toBe(201);
    provisionQaAccountRole(adminEmail, 'super_admin');

    // 1. Storefront Home -> Category -> Search -> Product -> Cart
    await page.goto('http://localhost:4000/');
    await expect(page.locator('#shop-by-category')).toBeVisible();
    await page.goto('http://localhost:4000/products/category/electronics');
    await expect(page.locator('h1')).toContainText('Electronics');

    await page.goto('http://localhost:4000/search?q=WH-900');
    await expect(page.locator('app-product-card').first()).toBeVisible();

    await page.goto('http://localhost:4000/products/sony-wh-900-pro-anc-headphones');
    await expect(page.locator('h1')).toContainText('WH-900 Pro');
    const addToCartBtn = page.getByRole('button', { name: /add to cart/i }).first();
    await addToCartBtn.click();

    await page.goto('http://localhost:4000/cart');
    await expect(page.locator('body')).toContainText('WH-900 Pro');

    // 2. Customer signs in via UI Login page
    await page.goto('http://localhost:4000/login');
    await page.locator('input[type="text"], input[type="email"]').first().fill(custEmail);
    await page.locator('input[type="password"]').first().fill(password);
    await page.getByRole('button', { name: /sign in/i }).click();
    await page.waitForURL((url) => !url.pathname.startsWith('/login'));

    // Customer accesses Account & Addresses, cannot access Admin
    await page.goto('http://localhost:4000/account/addresses');
    await expect(page.locator('main')).toBeVisible();

    const adminBlockedRes = await page.request.get('http://localhost:4000/admin/dashboard');
    expect([302, 401, 403]).toContain(adminBlockedRes.status());
    const adminBlockedBody = await adminBlockedRes.text();
    expect(adminBlockedBody).not.toContain('Deep Commerce Analytics');

    // Sign out customer cleanly via UI
    await page.goto('http://localhost:4000/');
    await page.getByRole('button', { name: /sign out/i }).click();

    // 3. Super-admin signs in and accesses Dashboard, Analytics (System & Cache), Products & Audit Logs
    await page.goto('http://localhost:4000/login');
    await page.locator('input[type="text"], input[type="email"]').first().fill(adminEmail);
    await page.locator('input[type="password"]').first().fill(password);
    await page.getByRole('button', { name: /sign in/i }).click();
    await page.waitForURL((url) => !url.pathname.startsWith('/login'));

    await page.goto('http://localhost:4000/admin/dashboard');
    await expect(page.locator('.admin-shell')).toBeVisible();

    await page.goto('http://localhost:4000/admin/analytics?tab=performance');
    await expect(page.locator('body')).toContainText('Public Catalog & Sitemap Cache');

    await page.goto('http://localhost:4000/admin/products');
    await expect(page.locator('.admin-shell')).toBeVisible();

    await page.goto('http://localhost:4000/admin/security/audit-logs');
    await expect(page.locator('.admin-shell')).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  test('verifies responsive layout zero overflow and accessibility landmarks from 320px to 1600px', async ({
    page,
  }) => {
    const viewports = [
      { width: 320, height: 568 },
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1280, height: 800 },
      { width: 1600, height: 900 },
    ];

    for (const vp of viewports) {
      await page.setViewportSize(vp);
      for (const routePath of ['/', '/products', '/cart', '/login']) {
        await page.goto(`http://localhost:4000${routePath}`, { waitUntil: 'networkidle' });

        const metrics = await page.evaluate(() => {
          const docEl = document.documentElement;
          const imgs = Array.from(document.querySelectorAll('img')).filter((img) => {
            const style = window.getComputedStyle(img);
            return style.display !== 'none' && style.visibility !== 'hidden';
          });
          const missingAltCount = imgs.filter((img) => !img.hasAttribute('alt')).length;
          return {
            scrollWidth: docEl.scrollWidth,
            clientWidth: docEl.clientWidth,
            hasMain: Boolean(document.querySelector('main')),
            hasHeader: Boolean(document.querySelector('header')),
            hasNav: Boolean(document.querySelector('nav')),
            missingAltCount,
          };
        });

        expect(
          metrics.scrollWidth,
          `Horizontal overflow on ${routePath} at ${vp.width}x${vp.height}`,
        ).toBeLessThanOrEqual(metrics.clientWidth + 1);
        expect(metrics.hasMain).toBe(true);
        expect(metrics.hasHeader).toBe(true);
        expect(metrics.missingAltCount).toBe(0);
      }
    }

    // Keyboard Tab activates skip link cleanly on desktop
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('http://localhost:4000/');
    await page.keyboard.press('Tab');
    const activeClass = await page.evaluate(() => document.activeElement?.className ?? '');
    expect(activeClass).toContain('skip-link');
  });
});
