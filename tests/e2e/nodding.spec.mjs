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

// /questions/ asks Nodding, whose server decides which questions a person gets. This stands in for it.
const mockNodding = (page, { signedIn = true, questions = [], fail } = {}) => page.addInitScript((o) => {
  window.nodding = {
    signedIn: () => o.signedIn,
    signIn: () => { window.signInOpened = true; },
    me: async () => ({ email: 'pat@example.com', name: 'Pat', role: 'approver' }),
    questions: async () => { if (o.fail) throw Object.assign(new Error('no'), { status: o.fail }); return o.questions; },
  };
}, { signedIn, questions, fail });
const q = (n, page, more = {}) => ({ slug: `q${n}`, page, text: `Test question ${n}?`, why: 'A test reason.', asked_on: '2026-12-18', round: null, answers: [], ...more });

test('the Questions page lists the reviewer\'s own questions, by page', async ({ page }) => {
  await mockNodding(page, { questions: [
    ...[1, 2, 3, 4].map((n) => q(n, '/advertisers/')),
    q(5, '/', { round: { name: 'Round 1', due_on: '2027-01-15' }, answers: [{ author: { email: 'Pat@example.com' } }] }),
    q(6, 'javascript:alert(1)', { text: '<img src=x onerror="window.hacked=1">' }),
  ] });
  await page.goto('/questions/');
  const ads = page.locator('section[data-questions-for="/advertisers/"]');
  await expect(ads.locator('li')).toHaveCount(4);
  const answer = ads.getByRole('link', { name: 'Answer these questions' });
  await expect(answer).toHaveCount(2); // above and below a long list
  for (const a of await answer.all()) await expect(a).toHaveAttribute('href', '/advertisers/?nodding=questions&nodding-at=%2Fadvertisers%2F');
  await expect(ads.getByText('Asked Friday, December 18, 2026')).toHaveCount(4);
  const home = page.locator('section[data-questions-for="/"]');
  await expect(home.getByText('You answered this · Due Friday, January 15, 2027')).toHaveCount(1);
  await expect(home.getByText('<img src=x')).toHaveCount(1); // shown as text, never run
  expect(await page.evaluate(() => window.hacked)).toBeUndefined();
});

test('the Questions page shows nothing to someone with no questions, signed out, or on an error', async ({ page }) => {
  await mockNodding(page);
  await page.goto('/questions/');
  await expect(page.getByText('No questions for you right now.')).toBeVisible();
  await expect(page.locator('#kq-list li')).toHaveCount(0);

  for (const [opts, words] of [[{ signedIn: false, questions: [q(1, '/')] }, 'Sign in to see the questions meant for you.'],
    [{ fail: 401 }, 'Sign in to see the questions meant for you.'], [{ fail: 500 }, "Your questions didn't load."]]) {
    const p = await page.context().newPage();
    await mockNodding(p, opts);
    await p.goto('/questions/');
    await expect(p.getByText(words)).toBeVisible();
    await expect(p.locator('#kq-list li')).toHaveCount(0);
    await p.close();
  }
});

test('signing out clears the list, and the sign-in button opens Nodding\'s sign-in', async ({ page }) => {
  await mockNodding(page, { questions: [q(1, '/')] });
  await page.goto('/questions/');
  await expect(page.locator('#kq-list li')).toHaveCount(1);
  await page.evaluate(() => document.dispatchEvent(new CustomEvent('nodding:signedout')));
  await expect(page.locator('#kq-list li')).toHaveCount(0);
  await page.getByRole('button', { name: 'Sign in to see your questions' }).click();
  expect(await page.evaluate(() => window.signInOpened)).toBe(true);
});

test('no question text is built into the site', async ({ request }) => {
  const html = await (await request.get('/questions/')).text();
  expect(html).not.toContain('Why we ask');
  expect(html).not.toContain('sponsor spots at launch');
  expect((await request.get('/_review/questions.json')).status()).toBe(404);
});
