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

test("every review page links to What's changed and the Questions page", async ({ page }) => {
  await mockWorker(page);
  await page.goto('/judge/');
  const links = page.locator('[data-review="links"]');
  await expect(links.getByRole('link', { name: "What's changed" })).toHaveAttribute('href', '/changes/');
  await expect(links.getByRole('link', { name: 'Questions for reviewers' })).toHaveAttribute('href', '/questions/');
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

// Credit lines: no real entry has `from` yet, so add one to the served page.
async function withCredit(page, thread, comment) {
  await page.route('**/changes/', async (route) => {
    const res = await route.fetch();
    const html = (await res.text()).replace('<ul class="kch-list">',
      `<ul class="kch-list"><li class="kch-entry"><p class="kch-title">Test entry</p><p class="kch-from" data-thread="${thread}" data-comment="${comment}">From a reviewer's comment on Judge</p></li>`);
    await route.fulfill({ response: res, body: html });
  });
}
const jane = { id: 'c1', text: 'Fee is wrong', email: 'jane@kcbs.us', createdAt: '2026-12-19T15:00:00.000Z' };

test('credit: signed in, the comment is found, so the writer and date show', async ({ page }) => {
  await withCredit(page, '/judge/', 'c1');
  await mockWorker(page, { comments: { '/judge/': [jane] } });
  await page.goto('/changes/');
  await expect(page.locator('.kch-from').first()).toHaveText("From jane@kcbs.us's comment, Dec 19");
});

test('credit: unknown comment id or no Worker, so it stays "a reviewer"', async ({ page }) => {
  await withCredit(page, '/judge/', 'gone');
  await mockWorker(page, { comments: { '/judge/': [jane] } });
  await page.goto('/changes/');
  await page.waitForTimeout(300);
  await expect(page.locator('.kch-from').first()).toHaveText("From a reviewer's comment on Judge");

  const p2 = await page.context().newPage();
  await withCredit(p2, '/judge/', 'c1');
  await mockWorker(p2, { available: false });
  await p2.goto('/changes/');
  await p2.waitForTimeout(300);
  await expect(p2.locator('.kch-from').first()).toHaveText("From a reviewer's comment on Judge");
});

test('credit: an email with markup is shown as text', async ({ page }) => {
  await withCredit(page, '/judge/', 'c1');
  await mockWorker(page, { comments: { '/judge/': [{ ...jane, email: '<b>x</b>@kcbs.us' }] } });
  await page.goto('/changes/');
  await expect(page.locator('.kch-from').first()).toHaveText("From <b>x</b>@kcbs.us's comment, Dec 19");
  await expect(page.locator('.kch-from b')).toHaveCount(0);
});

test.describe('in Tokyo', () => {
  test.use({ timezoneId: 'Asia/Tokyo' });
  test('credit: the date is the Kansas City date, wherever the reader is', async ({ page }) => {
    await withCredit(page, '/judge/', 'c1');
    // 10:30 pm on Dec 19 in Kansas City is already Dec 20 in Tokyo.
    await mockWorker(page, { comments: { '/judge/': [{ ...jane, createdAt: '2026-12-20T04:30:00.000Z' }] } });
    await page.goto('/changes/');
    await expect(page.locator('.kch-from').first()).toHaveText("From jane@kcbs.us's comment, Dec 19");
  });
});

test('credit: a malformed Worker reply raises no error', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await withCredit(page, '/judge/', 'c1');
  await page.route('**/_review/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"comments":{}}' }));
  await page.goto('/changes/');
  await page.waitForTimeout(300);
  await expect(page.locator('.kch-from').first()).toHaveText("From a reviewer's comment on Judge");
  expect(errors).toEqual([]);
});

test('the date caret is decoration, not read aloud', async ({ page }) => {
  await mockWorker(page);
  await page.goto('/changes/');
  const content = await page.locator('details.kch-date > summary').first().evaluate((s) => getComputedStyle(s, '::before').content);
  expect(content).toContain('/');
});
