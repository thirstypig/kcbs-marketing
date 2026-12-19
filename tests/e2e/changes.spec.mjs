import { test, expect } from '@playwright/test';
import log from '../../review/changelog.json' with { type: 'json' };

async function mockWorker(page, { comments = {}, available = true } = {}) {
  await page.route('**/_review/api/**', async (route) => {
    if (!available) return route.fulfill({ status: 404, contentType: 'text/html', body: '<h1>Not found</h1>' });
    const url = new URL(route.request().url());
    const send = (body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname.endsWith('/me')) return send({ email: 'reviewer@example.com', approver: false });
    if (url.pathname.endsWith('/status')) return send({ entries: [] });
    if (url.pathname.endsWith('/answers')) return send({ answers: [] });
    return send({ comments: comments[url.searchParams.get('thread')] || [] });
  });
}
const dates = [...new Set(log.map((x) => x.date))];

test("the Review tab links to What's changed", async ({ page }) => {
  await mockWorker(page);
  await page.goto('/judge/');
  await page.getByRole('button', { name: /^Review/ }).click();
  const link = page.getByRole('complementary', { name: 'Review this page' }).getByRole('link', { name: "What's changed →" });
  await expect(link).toHaveAttribute('href', '/changes/');
});

test('/changes/: one caret per date, only the newest open, each opens on click', async ({ page }) => {
  await mockWorker(page);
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
  await mockWorker(page);
  await page.goto('/changes/');
  const paths = [...new Set(log.flatMap((x) => x.pages || []))];
  expect(paths.length).toBeGreaterThan(0);
  for (const p of paths) {
    await expect(page.locator(`main a[href="${p}"], .kch a[href="${p}"]`).first()).toBeAttached();
    expect((await request.get(p)).status(), p).toBe(200);
  }
});
