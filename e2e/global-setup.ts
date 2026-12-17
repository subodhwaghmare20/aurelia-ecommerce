import { execSync } from 'node:child_process';
import path from 'node:path';

export default async function globalSetup(): Promise<void> {
  const backendDir = path.resolve(__dirname, '../backend');
  execSync('npx tsx src/seeds/catalog.seed.ts', {
    cwd: backendDir,
    stdio: 'inherit',
    env: {
      ...process.env,
      NODE_ENV: 'test',
    },
  });
}
