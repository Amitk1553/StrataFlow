import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests', workers: 1,
  use: { baseURL: process.env.FRONTEND_TEST_URL || 'http://localhost:3001',
    channel: process.env.CHROME_CHANNEL || undefined }
});
