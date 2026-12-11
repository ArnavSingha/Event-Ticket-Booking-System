import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from '@playwright/test';

function resolveChromiumExecutable(): string | undefined {
  if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH) {
    return process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  }
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
    const cached = path.join(
      process.env.LOCALAPPDATA,
      'ms-playwright',
      'chromium-1255',
      'chrome-win64',
      'chrome.exe',
    );
    if (fs.existsSync(cached)) {
      return cached;
    }
  }
  return undefined;
}

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 45_000,
  reporter: [['list']],
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:5173',
    headless: true,
    launchOptions: {
      executablePath: resolveChromiumExecutable(),
    },
  },
});
