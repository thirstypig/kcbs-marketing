import { test, expect } from './base.mjs';
import log from '../../review/changelog.json' with { type: 'json' };

const dates = [...new Set(log.map((x) => x.date))];

test('review tools stay in the Nodding panel: tags for it, and nothing at the bottom of the page', async ({ page }) => {
  for (const path of ['/', '/compete/', '/blog/']) {
    await page.goto(path);
    await expect(page.locator('meta[name="nodding-release"]')).toHaveAttribute('content', /^Version \d+( · Build \d+)?$/);
    await expect(page.locator('meta[name="nodding-updated"]')).toHaveAttribute('content', /^\d{4}-\d{2}-\d{2}T.*Z$/);
    await expect(page.locator('meta[name="nodding-changes"]')).toHaveAttribute('content', '/changes/');
    await expect(page.locator('body a[href="/changes/"], body a[href="/questions/"]')).toHaveCount(0);
  }
});

test('/changes/: one caret per date, only the newest open, each opens on click', async ({ page }) => {
  await page.goto('/changes/');
  await expect(page.getByRole('heading', { level: 1, name: "What's changed" })).toBeVisible();
  const groups = page.locator('details.kch-date');
  await expect(groups).toHaveCount(dates.length);
  await expect(groups.first()).toHaveAttribute('open', '');
  for (let i = 1; i < dates.length; i++) await expect(groups.nth(i)).not.toHaveAttribute('open', '');
  const last = groups.last();
  await last.locator('summary').click();
  await expect(last).toHaveAttribute('open', '');
  await expect(last.getByText(log.filter((x) => x.date === dates.at(-1))[0].title)).toBeVisible();
});

test('/changes/: every linked page exists on the review site', async ({ page, request }) => {
  await page.goto('/changes/');
  const paths = [...new Set(log.flatMap((x) => x.pages || []))];
  expect(paths.length).toBeGreaterThan(0);
  for (const p of paths) {
    await expect(page.locator(`main a[href="${p}"], .kch a[href="${p}"]`).first()).toBeAttached();
    expect((await request.get(p)).status(), p).toBe(200);
  }
});

test('/changes/: no entry shows an empty "See:" line, and the old Worker is never asked', async ({ page }) => {
  const asked = [];
  page.on('request', (r) => { if (r.url().includes('/_review/api/')) asked.push(r.url()); });
  await page.goto('/changes/');
  await expect(page.locator('.kch-pages')).toHaveCount(log.filter((x) => x.pages?.length).length);
  await page.waitForLoadState('networkidle');
  expect(asked).toEqual([]);
});

test('the date caret is decoration, not read aloud', async ({ page }) => {
  await page.goto('/changes/');
  const content = await page.locator('details.kch-date > summary').first().evaluate((s) => getComputedStyle(s, '::before').content);
  expect(content).toContain('/');
});
