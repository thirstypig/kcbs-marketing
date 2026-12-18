import { test, expect } from '@playwright/test';

// A fake kcbs-review Worker. Records every POST so tests can check what was sent.
async function mockWorker(page, { comments = [], available = true } = {}) {
  const posts = [];
  await page.route('**/_review/api/**', async (route) => {
    const req = route.request();
    if (!available) return route.fulfill({ status: 404, contentType: 'text/html', body: '<h1>Not found</h1>' });
    if (req.method() === 'POST') {
      const body = req.postDataJSON();
      posts.push(body);
      const c = { id: `c${posts.length}`, email: 'reviewer@example.com', createdAt: '2026-12-18T15:00:00Z', text: body.text,
        ...(body.layout ? { xPercent: body.xPercent, yPercent: body.yPercent, layout: body.layout } : {}) };
      return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ comment: c }) });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ comments }) });
  });
  return posts;
}

const existing = [
  { id: 'a', email: 'jimmy@example.com', createdAt: '2026-12-18T14:00:00Z', text: 'Desktop pin', xPercent: 30, yPercent: 10, layout: 'desktop' },
  { id: 'b', email: 'jimmy@example.com', createdAt: '2026-12-18T13:00:00Z', text: '<img src=x onerror="window.__xss=1">plain' },
];

test('collapsed tab shows the count; panel starts closed', async ({ page }) => {
  await mockWorker(page, { comments: existing });
  await page.goto('/compete/');
  const tab = page.getByRole('button', { name: 'Feedback (2)' });
  await expect(tab).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Feedback on this page' })).toBeHidden();
});

test('comment text is shown as text, never as HTML', async ({ page }) => {
  await mockWorker(page, { comments: existing });
  await page.goto('/compete/');
  await page.getByRole('button', { name: /Feedback/ }).click();
  await expect(page.getByText('<img src=x onerror="window.__xss=1">plain')).toBeVisible();
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
});

test('posting a comment sends the page thread and shows it', async ({ page }) => {
  const posts = await mockWorker(page);
  await page.goto('/compete/');
  await page.getByRole('button', { name: /Feedback/ }).click();
  await page.getByLabel('Comment on this page').fill('  Make the hero photo bigger  ');
  await page.getByRole('button', { name: 'Add comment' }).click();
  await expect(page.locator('.kfb-list')).toContainText('Make the hero photo bigger');
  expect(posts).toEqual([{ thread: '/compete/', text: 'Make the hero photo bigger' }]);
  await expect(page.getByRole('button', { name: 'Feedback (1)' })).toBeVisible();
});

test('open state is remembered across pages', async ({ page }) => {
  await mockWorker(page);
  await page.goto('/compete/');
  await page.getByRole('button', { name: /Feedback/ }).click();
  await page.goto('/judge/');
  await expect(page.getByRole('complementary', { name: 'Feedback on this page' })).toBeVisible();
});

test('placing a pin on a link does not navigate, and saves position + layout', async ({ page }) => {
  const posts = await mockWorker(page);
  await page.goto('/compete/');
  await page.getByRole('button', { name: /Feedback/ }).click();
  await page.getByRole('button', { name: 'Pin on page' }).click();
  await expect(page.getByText('Click the spot you want to comment on')).toBeVisible();
  await page.locator('nav a.tab', { hasText: 'Judge' }).click();
  await expect(page).toHaveURL(/\/compete\/$/);
  await page.getByLabel('Comment on this spot').fill('Rename this tab?');
  await page.getByRole('button', { name: 'Save pin' }).click();
  await expect(page.getByRole('button', { name: /^Pin 1: comment by/ })).toBeVisible();
  expect(posts).toHaveLength(1);
  expect(posts[0]).toMatchObject({ thread: '/compete/', text: 'Rename this tab?', layout: 'desktop' });
  expect(posts[0].xPercent).toBeGreaterThan(0);
  expect(posts[0].yPercent).toBeGreaterThanOrEqual(0);
});

test('Esc cancels pin placement', async ({ page }) => {
  const posts = await mockWorker(page);
  await page.goto('/compete/');
  await page.getByRole('button', { name: /Feedback/ }).click();
  await page.getByRole('button', { name: 'Pin on page' }).click();
  await page.keyboard.press('Escape');
  await page.locator('nav a.tab', { hasText: 'Judge' }).click();
  await expect(page).toHaveURL(/\/judge\/$/);
  expect(posts).toHaveLength(0);
});

test('desktop pins are hidden on a phone, with a note', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await mockWorker(page, { comments: existing });
  await page.goto('/compete/');
  await expect(page.locator('.kfb-layer .kfb-pin')).toHaveCount(0);
  await page.getByRole('button', { name: /Feedback/ }).click();
  await expect(page.getByText('1 pin placed on desktop')).toBeVisible();
});

test('desktop pin shows on desktop and opens its comment', async ({ page }) => {
  await mockWorker(page, { comments: existing });
  await page.goto('/compete/');
  await page.getByRole('button', { name: /^Pin 1: comment by/ }).click();
  await expect(page.getByRole('dialog', { name: 'Pinned comment' })).toContainText('Desktop pin');
});

test('without the Worker (localhost, pages.dev) it says where comments work', async ({ page }) => {
  await mockWorker(page, { available: false });
  await page.goto('/compete/');
  await page.getByRole('button', { name: 'Feedback' }).click();
  await expect(page.getByText('Comments work only on marketing.thejudgetool.com')).toBeVisible();
  await expect(page.getByLabel('Comment on this page')).toBeHidden();
});

test('thread ids: one per page path', async ({ page }) => {
  await mockWorker(page);
  await page.goto('/');
  const ids = await page.evaluate(() => ['/', '/compete', '/Compete/', '/guides/kcbs-scoring/index.html', '//judge//'].map(window.__kcbsThreadFor));
  expect(ids).toEqual(['/', '/compete/', '/compete/', '/guides/kcbs-scoring/', '/judge/']);
});

test('on a phone the panel steps aside while placing a pin, then returns', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  const posts = await mockWorker(page);
  await page.goto('/compete/');
  await page.getByRole('button', { name: /Feedback/ }).click();
  const panel = page.getByRole('complementary', { name: 'Feedback on this page' });
  await page.getByRole('button', { name: 'Pin on page' }).click();
  await expect(panel).toBeHidden();
  await page.mouse.click(120, 400);
  await page.getByLabel('Comment on this spot').fill('Phone pin');
  await page.getByRole('button', { name: 'Save pin' }).click();
  await expect(panel).toBeVisible();
  expect(posts[0]).toMatchObject({ text: 'Phone pin', layout: 'phone' });
});

test('questions for the page appear in the panel, and Answer starts a "Q<n>: " comment', async ({ page }) => {
  const posts = await mockWorker(page);
  await page.goto('/advertisers/');
  const tab = page.getByRole('button', { name: 'Feedback (0) · 5 questions' });
  await expect(tab).toBeVisible();
  await tab.click();
  const qs = page.getByRole('region', { name: 'Questions for you' });
  await expect(qs.getByRole('listitem')).toHaveCount(5);
  await qs.getByRole('button', { name: 'Answer Q2' }).click();
  const box = page.getByLabel('Comment on this page');
  await expect(box).toHaveValue('Q2: ');
  await box.pressSequentially('Home page and contest calendar');
  await page.getByRole('button', { name: 'Add comment' }).click();
  await expect.poll(() => posts.length).toBe(1);
  expect(posts[0]).toEqual({ thread: '/advertisers/', text: 'Q2: Home page and contest calendar' });
});

test('pages without questions show no questions box', async ({ page }) => {
  await mockWorker(page);
  await page.goto('/compete/');
  await page.getByRole('button', { name: 'Feedback (0)' }).click();
  await expect(page.getByRole('region', { name: 'Questions for you' })).toBeHidden();
});

test('advertisers page lists every advertiser with its ad images', async ({ page }) => {
  await mockWorker(page);
  await page.goto('/advertisers/');
  await expect(page.getByRole('heading', { level: 1, name: 'Advertisers in the Bullsheet' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 3 })).toHaveCount(14);
  const imgs = page.locator('img[src^="/_review/ad-images/"]');
  await expect(imgs).toHaveCount(19);
  for (const img of await imgs.all()) {
    await img.scrollIntoViewIfNeeded();
    await expect.poll(() => img.evaluate((i) => i.complete && i.naturalWidth > 0)).toBe(true);
  }
});
