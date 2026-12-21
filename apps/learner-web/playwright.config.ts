import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

const preview = 'http://localhost:4174';
const external = process.env.PLAYWRIGHT_BASE_URL;

export default defineConfig({
  testDir: './e2e',
  // Each viewport signs in with the same three fixtures. Keycloak blocks simultaneous logins.
  workers: process.env.LEARNER_AUTH_E2E === 'isolated' ? 1 : undefined,
  outputDir: join(tmpdir(), 'lyreo-learner-playwright'),
  reporter: 'list',
  forbidOnly: Boolean(process.env.CI),
  webServer: external ? undefined : {
    command: 'pnpm run preview',
    url: preview,
  },
  use: {
    baseURL: external || preview,
    browserName: 'chromium',
    locale: 'en-US',
    colorScheme: 'light',
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'laptop', use: { viewport: { width: 1280, height: 720 }, colorScheme: 'dark' } },
    { name: 'tablet', use: { viewport: { width: 768, height: 1024 }, hasTouch: true } },
    {
      name: 'phone',
      use: {
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        colorScheme: 'dark',
        reducedMotion: 'reduce',
      },
    },
  ],
});
