import { test, expect } from './base.mjs';

// The review tools now come from Nodding (one script tag). These tests run against the review
// build served locally; base.mjs keeps every test from contacting Nodding itself.
const NODDING = 'https://nodding.pasadenaworks.com/v1/nodding.js';
const meta = (page, name) => page.locator(`meta[name="${name}"]`);

test('every review page loads Nodding for this site, and not the old review kit', async ({ page }) => {
  const requested = [];
  page.on('request', (r) => requested.push(r.url()));
  for (const path of ['/', '/judge/', '/de/', '/questions/', '/changes/']) {
    await page.goto(path);
    const tag = page.locator(`script[src="${NODDING}"]`);
    await expect(tag).toHaveCount(1);
    await expect(tag).toHaveAttribute('data-site', 'judgetool-marketing');
  }
  expect(requested.some((u) => u.startsWith(NODDING))).toBe(true);
  expect(requested.filter((u) => /\/_review\/(feedback|review)\.(js|css)/.test(u))).toEqual([]);
});

test('pages carry their version, so an approval goes stale when the page changes', async ({ page }) => {
  for (const path of ['/judge/', '/guides/', '/de/', '/blog/3-2-1-ribs/']) {
    await page.goto(path);
    await expect(meta(page, 'nodding-version')).toHaveAttribute('content', /^[0-9a-f]{16}$/);
  }
  await expect(meta(page, 'kcbs-page-version')).toHaveCount(0);
  await page.goto('/blog/3-2-1-rib-method/');
  await expect(meta(page, 'nodding-version')).toHaveCount(0);
});

test('the Questions page lists every question and links to the page where it is answered', async ({ page }) => {
  await page.goto('/questions/');
  const ads = page.locator('section[data-questions-for="/advertisers/"]');
  await expect(ads.locator('li')).toHaveCount(6);
  const answer = ads.getByRole('link', { name: 'Answer on the Advertisers page' });
  await expect(answer).toHaveCount(2); // above and below a long list
  for (const a of await answer.all()) await expect(a).toHaveAttribute('href', '/advertisers/');
  await expect(page.locator('section[data-questions-for="/blog/"] li')).toHaveCount(1);
  await expect(ads.getByText('Asked Friday, December 18, 2026')).toHaveCount(6);
  await expect(ads.getByText('Why we ask:')).toHaveCount(6);
  await expect(page.locator('[data-review="questions"] :is(form, input, button)')).toHaveCount(0);
});
