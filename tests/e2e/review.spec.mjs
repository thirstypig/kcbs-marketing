import { test, expect } from '@playwright/test';

// Review tab tests. Review build served locally; the kcbs-review Worker is mocked.
const meta = (page, name) => page.locator(`meta[name="${name}"]`);

test('approvable pages carry a version', async ({ page }) => {
  for (const path of ['/judge/', '/guides/']) {
    await page.goto(path);
    await expect(meta(page, 'kcbs-page-version')).toHaveAttribute('content', /^[0-9a-f]{16}$/);
    await expect(meta(page, 'kcbs-approvable')).toHaveAttribute('content', 'true');
  }
});

test('translations and posts are not approvable', async ({ page }) => {
  for (const path of ['/de/', '/blog/3-2-1-ribs/']) {
    await page.goto(path);
    await expect(meta(page, 'kcbs-page-version')).toHaveAttribute('content', /^[0-9a-f]{16}$/);
    await expect(meta(page, 'kcbs-approvable')).toHaveCount(0);
  }
  await page.goto('/blog/3-2-1-rib-method/');
  await expect(meta(page, 'kcbs-page-version')).toHaveCount(0);
  await expect(meta(page, 'kcbs-approvable')).toHaveCount(0);
});
