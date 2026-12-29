// Browser tests for the review tools. They run against the REVIEW build served locally,
// with the kcbs-review Worker mocked (page.route): tests never touch the real Worker.
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30_000,
  use: { baseURL: 'http://127.0.0.1:4329', ...devices['Desktop Chrome'] },
  webServer: {
    command: 'COMMENTS=on npm run build:review && python3 scripts/serve-dist.py 4329 dist',
    url: 'http://127.0.0.1:4329/',
    reuseExistingServer: false,
    stdout: 'ignore',
    timeout: 120_000,
  },
});
