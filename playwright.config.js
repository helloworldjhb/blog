import { defineConfig } from '@playwright/test';

const viewports = [
  { name: 'chrome-320', viewport: { width: 320, height: 720 } },
  { name: 'chrome-375', viewport: { width: 375, height: 812 } },
  { name: 'chrome-768', viewport: { width: 768, height: 1024 } },
  { name: 'chrome-1440', viewport: { width: 1440, height: 900 } }
];

export default defineConfig({
  testDir: './test/visual',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 2 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  snapshotPathTemplate: '{testDir}/__screenshots__/{arg}-{projectName}{ext}',
  expect: {
    timeout: 10_000,
    toHaveScreenshot: {
      animations: 'disabled',
      caret: 'hide',
      maxDiffPixelRatio: 0.01
    }
  },
  use: {
    baseURL: 'http://127.0.0.1:4173',
    browserName: 'chromium',
    headless: true,
    colorScheme: 'light',
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    trace: 'retain-on-failure'
  },
  webServer: {
    command: 'node scripts/visual-server.js',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: false,
    timeout: 30_000
  },
  projects: viewports.map(({ name, viewport }) => ({ name, use: { viewport } }))
});
