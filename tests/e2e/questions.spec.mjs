import { test, expect } from '@playwright/test';

// Multiple-choice reviewer questions, in the Feedback panel and on /questions/. Worker mocked.
const ME = 'reviewer@example.com';
async function mockWorker(page, { answers = [], available = true } = {}) {
  const posts = [];
  await page.route('**/_review/api/**', async (route) => {
    const req = route.request();
    if (!available) return route.fulfill({ status: 404, contentType: 'text/html', body: '<h1>Not found</h1>' });
    const url = new URL(req.url());
    const send = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname.endsWith('/me')) return send({ email: ME, approver: false });
    if (url.pathname.endsWith('/answers')) {
      if (req.method() === 'POST') {
        const body = req.postDataJSON();
        posts.push(body);
        return send({ answer: { id: `n${posts.length}`, ...body, email: ME, createdAt: '2026-12-18T16:00:00Z' } }, 201);
      }
      return send({ answers: answers.filter((a) => a.thread === url.searchParams.get('thread')) });
    }
    if (url.pathname.endsWith('/status')) return send({ entries: [] });
    return send({ comments: [] });
  });
  return posts;
}
const ans = (email, question, choice, h, extra = {}) => ({ id: `${email}${h}`, thread: '/advertisers/', question, choice, email, createdAt: `2026-12-18T1${h}:00:00Z`, ...extra });
const openFeedback = async (page) => { await page.getByRole('button', { name: /^Feedback/ }).click(); return page.getByRole('region', { name: 'Questions for you' }); };
const question = (scope, text) => scope.getByRole('group', { name: text });
const LAUNCH = 'Should the new site sell sponsor spots at launch, or wait until after launch?';

test('Feedback panel: questions show their choices, Suggested labeled, nothing ticked', async ({ page }) => {
  await mockWorker(page);
  await page.goto('/advertisers/');
  await expect(page.getByRole('button', { name: 'Feedback (0) · 6 questions' })).toBeVisible();
  const qs = await openFeedback(page);
  await expect(qs.getByRole('group')).toHaveCount(6);
  const q = question(qs, LAUNCH);
  await expect(q.getByRole('radio')).toHaveCount(4);
  await expect(q.getByRole('radio', { name: /^Wait until after launch/ })).toBeVisible();
  await expect(q.locator('label', { hasText: 'Wait until after launch' }).getByText('Suggested')).toBeVisible();
  await expect(q.getByRole('radio', { name: 'Something else (say in the comment)' })).toBeVisible();
  await expect(qs.getByRole('radio', { checked: true })).toHaveCount(0);
  await expect(q.getByText('No answers yet.')).toBeVisible();
});

test('Feedback panel: saving an answer posts it and shows it at once, as you', async ({ page }) => {
  const posts = await mockWorker(page);
  await page.goto('/advertisers/');
  const q = question(await openFeedback(page), LAUNCH);
  await q.getByRole('radio', { name: 'Sell at launch' }).check();
  await q.getByLabel('Comment (optional)').fill('x');
  await q.getByRole('button', { name: 'Save answer' }).click();
  await expect.poll(() => posts.length).toBe(1);
  expect(posts[0]).toEqual({ thread: '/advertisers/', question: 'ads-launch', choice: 'launch', comment: 'x' });
  await expect(q.getByText('Sell at launch: 1')).toBeVisible();
  await expect(q.getByText(`${ME} (you)`)).toBeVisible();
  await expect(q.getByText('Saved.')).toBeVisible();
});

test('Feedback panel: latest answer per person counts; earlier ones listed; mine pre-filled', async ({ page }) => {
  await mockWorker(page, { answers: [ans(ME, 'ads-launch', 'wait', 3, { comment: 'changed my mind' }), ans(ME, 'ads-launch', 'launch', 2), ans('other@kcbs.us', 'ads-launch', 'launch', 1)] });
  await page.goto('/advertisers/');
  const q = question(await openFeedback(page), LAUNCH);
  await expect(q.getByText('Sell at launch: 1 · Wait until after launch: 1')).toBeVisible();
  await expect(q.getByRole('radio', { name: /^Wait until after launch/ })).toBeChecked();
  await expect(q.getByLabel('Comment (optional)')).toHaveValue('changed my mind');
  const earlier = q.getByRole('list', { name: 'Earlier answers' });
  await expect(earlier.getByRole('listitem')).toHaveCount(1);
  await expect(earlier).toContainText('Sell at launch');
});

test('Feedback panel: "Something else" needs a comment; nothing is sent without one', async ({ page }) => {
  const posts = await mockWorker(page);
  await page.goto('/advertisers/');
  const q = question(await openFeedback(page), LAUNCH);
  await q.getByRole('button', { name: 'Save answer' }).click();
  await expect(q.getByText('Pick an answer first.')).toBeVisible();
  await q.getByRole('radio', { name: 'Something else (say in the comment)' }).check();
  await q.getByRole('button', { name: 'Save answer' }).click();
  await expect(q.getByText('Say what in the comment.')).toBeVisible();
  expect(posts).toHaveLength(0);
});

test('Feedback panel: answers to an old question or a removed choice are set aside, not counted', async ({ page }) => {
  await mockWorker(page, { answers: [ans('a@kcbs.us', 'ads-launch', 'gone', 2), ans('b@kcbs.us', 'old-q', 'yes', 1), ans('c@kcbs.us', 'ads-launch', 'wait', 1)] });
  await page.goto('/advertisers/');
  const qs = await openFeedback(page);
  const q = question(qs, LAUNCH);
  await expect(q.getByText('Wait until after launch: 1')).toBeVisible();
  await expect(q.getByRole('list', { name: 'Answers to an earlier version of this question' })).toContainText('a@kcbs.us');
  await expect(qs.getByRole('list', { name: 'Answers to earlier questions' })).toContainText('b@kcbs.us');
});

test('Feedback panel: Worker unreachable, questions show read-only', async ({ page }) => {
  await mockWorker(page, { available: false });
  await page.goto('/advertisers/');
  const q = question(await openFeedback(page), LAUNCH);
  await expect(q.getByRole('radio', { name: 'Sell at launch' })).toBeDisabled();
  await expect(q.getByRole('button', { name: 'Save answer' })).toBeDisabled();
  await expect(page.getByText('Answers work only on marketing.thejudgetool.com, after signing in.').first()).toBeVisible();
});

test('answer text is shown as text, never as HTML', async ({ page }) => {
  await mockWorker(page, { answers: [ans('x@kcbs.us', 'ads-launch', 'wait', 1, { comment: '<img src=x onerror="window.__xss=1">' })] });
  await page.goto('/advertisers/');
  const q = question(await openFeedback(page), LAUNCH);
  await expect(q.getByText('<img src=x onerror="window.__xss=1">', { exact: false })).toBeVisible();
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
});

// ---- Questions page ------------------------------------------------------------------
import data from '../../review/questions.json' with { type: 'json' };

test('Questions page: every question, grouped under a link to its page', async ({ page }) => {
  await mockWorker(page);
  await page.goto('/questions/');
  for (const [path, qs] of Object.entries(data)) {
    const section = page.locator(`section[data-thread="${path}"]`);
    await expect(section.locator(`h2 a[href="${path}"]`)).toBeVisible();
    for (const q of qs) await expect(section.getByRole('group', { name: q.text })).toBeVisible();
  }
  await expect(page.locator('section[data-thread]').getByRole('group')).toHaveCount(8);
});

test('Questions page: saving posts with that page as the thread; existing answers show who gave them', async ({ page }) => {
  const posts = await mockWorker(page, { answers: [{ ...ans('a@kcbs.us', 'blog-credit', 'keep', 1), thread: '/blog/' }] });
  await page.goto('/questions/');
  const q = page.getByRole('group', { name: /^Bullsheet photos are credited/ });
  await expect(q.getByText('a@kcbs.us')).toBeVisible();
  await q.getByRole('radio', { name: 'Ask the Bullsheet editor' }).check();
  await q.getByRole('button', { name: 'Save answer' }).click();
  await expect.poll(() => posts.length).toBe(1);
  expect(posts[0]).toEqual({ thread: '/blog/', question: 'blog-credit', choice: 'editor' });
  await expect(q.getByText(`Keep "Photo: The Bullsheet, month year": 1 · Ask the Bullsheet editor: 1`)).toBeVisible();
});

test('Questions page: Worker unreachable, questions show read-only', async ({ page }) => {
  await mockWorker(page, { available: false });
  await page.goto('/questions/');
  await expect(page.locator('section[data-thread]').getByRole('group')).toHaveCount(8);
  await expect(page.getByRole('radio').first()).toBeDisabled();
  await expect(page.getByText('Answers work only on marketing.thejudgetool.com, after signing in.').first()).toBeVisible();
});

// ---- Final review fixes --------------------------------------------------------------

test('saving the same answer again sends nothing and says so', async ({ page }) => {
  const posts = await mockWorker(page, { answers: [ans(ME, 'ads-launch', 'wait', 1, { comment: 'board first' })] });
  await page.goto('/advertisers/');
  const q = question(await openFeedback(page), LAUNCH);
  await q.getByRole('button', { name: 'Save answer' }).click();
  await expect(q.getByText('Already saved.')).toBeVisible();
  expect(posts).toHaveLength(0);
  await q.getByLabel('Comment (optional)').fill('board first, then vote');
  await q.getByRole('button', { name: 'Save answer' }).click();
  await expect.poll(() => posts.length).toBe(1);
});

test('answers show the time, not just the date', async ({ page }) => {
  await mockWorker(page, { answers: [ans('x@kcbs.us', 'ads-launch', 'wait', 4)] });
  await page.goto('/advertisers/');
  const q = question(await openFeedback(page), LAUNCH);
  await expect(q.getByRole('list', { name: 'Answers' })).toContainText(/\d{1,2}:\d{2}/);
});

test('a question with no answers shows no stray text, and says when and why it was asked', async ({ page }) => {
  await mockWorker(page);
  await page.goto('/questions/');
  const q = question(page.locator('section[data-thread]'), LAUNCH);
  await expect(q.getByText('No answers yet.')).toBeVisible();
  await expect(q).not.toContainText('null');
  await expect(q.getByText('Asked December 18, 2026')).toBeVisible();
  await expect(q.getByText(/^Why we ask: /)).toBeVisible();
});

test('after Save, focus stays on the question', async ({ page }) => {
  await mockWorker(page);
  await page.goto('/questions/');
  const q = question(page.locator('section[data-thread]'), LAUNCH);
  await q.getByRole('radio', { name: /^Sell at launch/ }).check();
  await q.getByRole('button', { name: 'Save answer' }).click();
  await expect(q.getByText('Saved.')).toBeVisible();
  expect(await q.evaluate((f) => f.contains(document.activeElement))).toBe(true);
});

test('/questions/ keeps the question list and says so when questions.json fails', async ({ page }) => {
  await mockWorker(page);
  await page.route('**/_review/questions.json', (r) => r.fulfill({ status: 500, body: 'oops' }));
  await page.goto('/questions/');
  const first = page.locator('section[data-thread]').first();
  await expect(first.getByRole('listitem').first()).toBeVisible();
  await expect(page.getByText("The answer forms couldn't load. Reload the page to try again.").first()).toBeVisible();
});
