import { test, expect } from '@playwright/test';

// Pages imported from the design prototype (scripts/import-prototype.mjs), review build.
test.beforeEach(async ({ page }) => {
  await page.route('**/_review/api/**', (r) => r.fulfill({ contentType: 'application/json', body: '{"comments":[]}' }));
});

test('language picker keeps you on the same page, and translations carry a banner', async ({ page }) => {
  await page.goto('/compete/');
  await page.locator('details.langpick summary').click();
  await page.getByRole('link', { name: 'Deutsch' }).click();
  await expect(page).toHaveURL(/\/de\/compete\/$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await expect(page.getByText('Unreviewed translation (Deutsch)')).toBeVisible();
  await expect(page.locator('a.tab[aria-current="page"]')).toHaveAttribute('href', '/de/compete/');
});

test('site search finds a guide and opens it at its real address', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-search-open]').first().click();
  await page.locator('.sp-input').fill('table captain');
  const first = page.locator('.sp-results a').first();
  await expect(first).toBeVisible();
  const href = await first.getAttribute('href');
  expect(href).toMatch(/^\/(guides|blog|[a-z-]+)\/[a-z0-9-]*\/?$/);
  await first.click();
  await expect(page).toHaveURL(new RegExp(href.replace(/\//g, '\\/') + '$'));
});

test('blog lists the prototype posts and our own drafts; posts are marked DRAFT', async ({ page }) => {
  await page.goto('/blog/');
  await expect(page.getByText('Showing 97 of 97 posts')).toBeVisible();
  await expect(page.getByText('More drafts: 2026 Bullsheet stories and adapted articles')).toBeVisible();
  await page.goto('/blog/3-2-1-ribs/');
  await expect(page.getByText('DRAFT, review site only. Not approved for public use.')).toBeVisible();
});

test('photos on the home page all load', async ({ page }) => {
  await page.goto('/');
  for (const img of await page.locator('main img').all()) {
    await img.scrollIntoViewIfNeeded();
    await expect.poll(() => img.evaluate((i) => i.complete && i.naturalWidth > 0)).toBe(true);
  }
});
