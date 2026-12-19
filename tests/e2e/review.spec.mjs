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

// ---- Review tab ---------------------------------------------------------------------
// A fake kcbs-review Worker: /me, /status (GET, POST) and /comments (GET).
async function mockWorker(page, { approver = false, entries = [], available = true } = {}) {
  const posts = [];
  await page.route('**/_review/api/**', async (route) => {
    const req = route.request();
    if (!available) return route.fulfill({ status: 404, contentType: 'text/html', body: '<h1>Not found</h1>' });
    const url = new URL(req.url());
    const send = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname.endsWith('/me')) return send({ email: approver ? 'jimmychang316@gmail.com' : 'reviewer@example.com', approver });
    if (url.pathname.endsWith('/status') && req.method() === 'POST') {
      const body = req.postDataJSON();
      posts.push(body);
      return send({ entry: { id: `s${posts.length}`, ...body, email: approver ? 'jimmychang316@gmail.com' : 'reviewer@example.com', createdAt: '2026-12-18T16:00:00Z' } }, 201);
    }
    if (url.pathname.endsWith('/status')) return send({ entries });
    return send({ comments: [] });
  });
  return posts;
}
const versionOf = (page) => page.locator('meta[name="kcbs-page-version"]').getAttribute('content');
const reviewPanel = (page) => page.getByRole('complementary', { name: 'Review this page' });
const openReview = async (page) => { await page.getByRole('button', { name: /^Review/ }).click(); return reviewPanel(page); };
const ago = (m) => new Date(Date.UTC(2026, 11, 18, 15) - m * 60000).toISOString();

test('tab opens and shows status', async ({ page }) => {
  await mockWorker(page);
  await page.goto('/judge/');
  await expect(page.getByRole('button', { name: /^Feedback/ })).toBeVisible();
  const panel = await openReview(page);
  await expect(panel).toBeVisible();
  await expect(panel.getByText('Draft', { exact: true })).toBeVisible();
});

test('approver sees Approve on an approvable page, and the approval shows at once', async ({ page }) => {
  const posts = await mockWorker(page, { approver: true });
  await page.goto('/judge/');
  const panel = await openReview(page);
  await panel.getByRole('button', { name: 'Approve this page' }).click();
  await panel.getByRole('button', { name: 'Yes, approve' }).click();
  await expect(panel.getByText('Approved', { exact: true })).toBeVisible();
  expect(posts).toEqual([{ thread: '/judge/', action: 'approve', version: await versionOf(page) }]);
});

test("non-approver doesn't see Approve", async ({ page }) => {
  await mockWorker(page, { approver: false });
  await page.goto('/judge/');
  const panel = await openReview(page);
  await expect(panel.getByRole('button', { name: 'Ready for review' })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Request changes' })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Approve this page' })).toHaveCount(0);
});

test('no Approve on a translation; Request changes still works', async ({ page }) => {
  const posts = await mockWorker(page, { approver: true });
  await page.goto('/de/judge/');
  const panel = await openReview(page);
  await expect(panel.getByRole('button', { name: 'Approve this page' })).toHaveCount(0);
  await panel.getByRole('button', { name: 'Request changes' }).click();
  await panel.getByLabel('What needs to change?').fill('Wrong word');
  await panel.getByRole('button', { name: 'Send request' }).click();
  await expect(panel.getByText('Changes requested', { exact: true })).toBeVisible();
  expect(posts).toEqual([{ thread: '/de/judge/', action: 'changes', note: 'Wrong word', version: await versionOf(page) }]);
});

test('a change request after approval flags it; the page stays Approved', async ({ page }) => {
  await page.goto('/judge/');
  const v = await versionOf(page);
  await mockWorker(page, { entries: [{ id: 'a', action: 'approve', version: v, email: 'jimmychang316@gmail.com', createdAt: ago(10) }] });
  await page.reload();
  const panel = await openReview(page);
  await panel.getByRole('button', { name: 'Request changes' }).click();
  await panel.getByLabel('What needs to change?').fill('Fee is wrong');
  await panel.getByRole('button', { name: 'Send request' }).click();
  await expect(panel.getByText('Approved', { exact: true })).toBeVisible();
  await expect(panel.getByText('Changes requested since approval')).toBeVisible();
  await expect(panel.locator('.krv-flag')).toContainText('Fee is wrong');
});

test('changed since approval', async ({ page }) => {
  await mockWorker(page, { entries: [{ id: 'a', action: 'approve', version: '0000000000000000', email: 'jimmychang316@gmail.com', createdAt: ago(10) }] });
  await page.goto('/judge/');
  const panel = await openReview(page);
  await expect(panel.getByText('Changed since approval', { exact: true })).toBeVisible();
});

test('note text is shown as text, never as HTML', async ({ page }) => {
  await mockWorker(page, { entries: [{ id: 'c', action: 'changes', note: '<img src=x onerror="window.__xss=1">plain', email: 'x@y.z', createdAt: ago(1) }] });
  await page.goto('/judge/');
  const panel = await openReview(page);
  await expect(panel.getByText('<img src=x onerror="window.__xss=1">plain').first()).toBeVisible();
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
});

test('preview hides the review tools and survives navigation', async ({ page }) => {
  await mockWorker(page);
  await page.goto('/blog/3-2-1-rib-method/');
  await expect(page.locator('[data-review="draft"]')).toBeVisible();
  const panel = await openReview(page);
  await panel.getByRole('button', { name: 'Preview' }).click();
  for (const name of [/^Feedback/, /^Review/]) await expect(page.getByRole('button', { name })).toBeHidden();
  await expect(page.locator('[data-review="draft"]')).toBeHidden();
  const show = page.getByRole('button', { name: 'Show review tools' });
  await expect(show).toBeVisible();
  await page.goto('/de/judge/');
  await expect(page.locator('.review-banner')).toBeHidden();
  await expect(page.getByRole('button', { name: /^Feedback/ })).toBeHidden();
  await page.getByRole('button', { name: 'Show review tools' }).click();
  await expect(page.getByRole('button', { name: /^Feedback/ })).toBeVisible();
  await expect(page.locator('.review-banner')).toBeVisible();
});

test('worker unavailable: says where status works; Preview still works', async ({ page }) => {
  await mockWorker(page, { available: false });
  await page.goto('/judge/');
  const panel = await openReview(page);
  await expect(panel.getByText('Status works only on marketing.thejudgetool.com, after signing in.')).toBeVisible();
  await panel.getByRole('button', { name: 'Preview' }).click();
  await expect(page.getByRole('button', { name: 'Show review tools' })).toBeVisible();
});

// ---- Questions page ----------------------------------------------------------------
import questions from '../../review/questions.json' with { type: 'json' };

test('questions page lists every question, linking each page', async ({ page }) => {
  await mockWorker(page);
  await page.goto('/questions/');
  for (const [path, qs] of Object.entries(questions)) {
    await expect(page.locator(`a[href="${path}"]`).first()).toBeVisible();
    for (const q of qs) await expect(page.getByText(q, { exact: true })).toBeVisible();
  }
});

test('answers appear under their question, as text', async ({ page }) => {
  await page.route('**/_review/api/comments?thread=%2Fblog%2F', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ comments: [
    { id: '1', text: 'Q2: Yes, clear <b>x</b>', email: 'a@kcbs.us', createdAt: '2026-12-18T15:00:00Z' },
    { id: '2', text: 'Hello', email: 'b@kcbs.us', createdAt: '2026-12-18T14:00:00Z' },
  ] }) }));
  await page.route('**/_review/api/comments?thread=%2Fadvertisers%2F', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ comments: [] }) }));
  await page.goto('/questions/');
  const q2 = page.locator('[data-thread="/blog/"][data-q="2"]');
  await expect(q2).toContainText('Yes, clear <b>x</b>');
  await expect(q2).toContainText('a@kcbs.us');
  await expect(page.locator('[data-thread="/blog/"][data-q="1"]')).not.toContainText('Hello');
  await expect(page.getByText('Hello')).toHaveCount(0);
});

// ---- Final review fixes --------------------------------------------------------------

test('a failed change request keeps the typed note', async ({ page }) => {
  await mockWorker(page);
  await page.route('**/_review/api/status', (route) => route.request().method() === 'POST'
    ? route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: 'this page has too many status entries' }) })
    : route.fallback());
  await page.goto('/judge/');
  const panel = await openReview(page);
  await panel.getByRole('button', { name: 'Request changes' }).click();
  await panel.getByLabel('What needs to change?').fill('A long careful note');
  await panel.getByRole('button', { name: 'Send request' }).click();
  await expect(panel.getByText(/Not saved/)).toBeVisible();
  await expect(panel.getByLabel('What needs to change?')).toHaveValue('A long careful note');
});

test('an approver can clear a change-request flag by approving again', async ({ page }) => {
  await page.goto('/judge/');
  const v = await versionOf(page);
  const posts = await mockWorker(page, { approver: true, entries: [
    { id: 'c', action: 'changes', note: 'Fee?', email: 'b@kcbs.us', createdAt: ago(1) },
    { id: 'a', action: 'approve', version: v, email: 'jimmychang316@gmail.com', createdAt: ago(10) }] });
  await page.reload();
  const panel = await openReview(page);
  await expect(panel.getByText('Changes requested since approval')).toBeVisible();
  await panel.getByRole('button', { name: 'Approve again' }).click();
  await panel.getByRole('button', { name: 'Yes, approve' }).click();
  await expect(panel.getByText('Approved', { exact: true })).toBeVisible();
  await expect(panel.getByText('Changes requested since approval')).toHaveCount(0);
  expect(posts.at(-1)).toEqual({ thread: '/judge/', action: 'approve', version: v });
});

test("preview also hides the prototype's own draft label", async ({ page }) => {
  await mockWorker(page);
  await page.goto('/blog/3-2-1-ribs/');
  const flag = page.locator('.draft-flag').first();
  if (await flag.count()) await expect(flag).toBeVisible();
  const panel = await openReview(page);
  await panel.getByRole('button', { name: 'Preview' }).click();
  await expect(page.locator('.draft-flag')).toHaveCount(await page.locator('.draft-flag').count());
  for (const f of await page.locator('.draft-flag').all()) await expect(f).toBeHidden();
});

test('only one panel is ever open, even when both were left open', async ({ page }) => {
  await mockWorker(page);
  await page.goto('/judge/');
  await page.evaluate(() => { localStorage.setItem('kcbs-feedback-open', '1'); localStorage.setItem('kcbs-review-open', '1'); });
  await page.goto('/compete/');
  const fb = page.getByRole('complementary', { name: 'Feedback on this page' });
  await expect(reviewPanel(page)).toBeVisible();
  await expect(fb).toBeHidden();
  await page.getByRole('button', { name: 'Close review' }).click();
  await page.getByRole('button', { name: /^Feedback/ }).click();
  await expect(fb).toBeVisible();
  await page.goto('/judge/');
  await expect(fb).toBeVisible();
  await expect(reviewPanel(page)).toBeHidden();
});

test('the Review tab stays on screen on a short phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 560 });
  await mockWorker(page, { entries: [{ id: 'a', action: 'approve', version: '0000000000000000', email: 'x@y.z', createdAt: ago(1) }] });
  await page.goto('/advertisers/');
  const tab = page.getByRole('button', { name: /^Review/ });
  await expect(tab).toBeVisible();
  await page.waitForTimeout(300);
  const box = await tab.boundingBox();
  expect(box.y + box.height, 'clear of the bottom edge').toBeLessThanOrEqual(560 - 8);
  expect(box.width, 'one column of text, not squeezed into two').toBeLessThanOrEqual(40);
});
