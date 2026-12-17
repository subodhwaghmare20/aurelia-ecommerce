import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { defineConfig } from '@playwright/test';

function resolveChromiumExecutable(): string | undefined {
  const localPlaywrightDir = path.join(process.env['LOCALAPPDATA'] ?? '', 'ms-playwright');
  if (existsSync(localPlaywrightDir)) {
    for (const entry of readdirSync(localPlaywrightDir)) {
      if (entry.startsWith('chromium-')) {
        const candidate = path.join(localPlaywrightDir, entry, 'chrome-win', 'chrome.exe');
        if (existsSync(candidate)) {
          return candidate;
        }
      }
    }
  }
  const systemCandidates = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  ];
  return systemCandidates.find((p) => existsSync(p));
}

const executablePath = resolveChromiumExecutable();

export default defineConfig({
  testDir: '.',
  testMatch: '*.e2e.spec.ts',
  timeout: 60_000,
  expect: {
    timeout: 15_000,
  },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  globalSetup: './global-setup.ts',
  use: {
    baseURL: 'http://localhost:4000',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: {
      ...(executablePath ? { executablePath } : {}),
    },
  },
  webServer: [
    {
      command: 'node dist/server.js',
      cwd: '../backend',
      url: 'http://127.0.0.1:5000/api/v1/health',
      timeout: 30_000,
      reuseExistingServer: !process.env['CI'],
      env: {
        NODE_ENV: 'test',
        PORT: '5000',
      },
    },
    {
      command: 'node dist/frontend/server/server.mjs',
      cwd: '../frontend',
      url: 'http://127.0.0.1:4000/robots.txt',
      timeout: 30_000,
      reuseExistingServer: !process.env['CI'],
      env: {
        PORT: '4000',
        API_ORIGIN: 'http://127.0.0.1:5000',
      },
    },
  ],
});
