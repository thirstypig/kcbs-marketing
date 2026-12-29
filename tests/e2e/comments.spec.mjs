import { test, expect } from './base.mjs';
import { ADMIN_HTML } from '../../comments/src/admin-page.js';

// The comments Worker and Cloudflare's human check are both faked here.
const POST = '/blog/3-2-1-ribs/';
async function fake(page, { comments = [], reply = { status: 201, json: { ok: true } } } = {}) {
  const posted = [];
  await page.route('https://challenges.cloudflare.com/**', (r) => r.fulfill({ contentType: 'text/javascript', body: 'window.turnstile={ready:(f)=>f(),render:()=>"w",getResponse:()=>"tok",reset:()=>{}};' }));
  await page.route('**/api/comments*', (r) => {
    if (r.request().method() === 'GET') return r.fulfill({ json: { comments } });
    posted.push(r.request().postDataJSON()); return r.fulfill(reply);
  });
  return posted;
}
test('shows approved comments as plain text', async ({ page }) => {
  await fake(page, { comments: [{ id: '1', name: 'Pat', body: '<b>Great</b> ribs', created_at: '2026-12-29T18:00:00Z' }] });
  await page.goto(POST);
  await expect(page.locator('#kcm-list')).toContainText('<b>Great</b> ribs');
  await expect(page.locator('#kcm-list b')).toHaveCount(0);
});
test('sends a comment and says it is waiting for approval', async ({ page }) => {
  const posted = await fake(page); await page.goto(POST);
  await expect(page.getByText('No comments yet. Be the first.')).toBeVisible();
  const form = page.locator('#kcm-form');
  await form.getByLabel('Name').fill('Pat');
  await form.getByRole('button').click();
  await expect(page.locator('#kcm-msg')).toHaveText('Please enter a valid email address.');
  await form.getByLabel('Email').fill('pat@example.com');
  await form.getByLabel('Comment').fill('Great ribs');
  await form.getByRole('button').click();
  await expect(page.locator('#kcm-msg')).toContainText('once a moderator approves it');
  expect(posted).toEqual([{ page: POST, name: 'Pat', email: 'pat@example.com', body: 'Great ribs', website: '', token: 'tok' }]);
});
test("keeps what you wrote when it can't be sent", async ({ page }) => {
  await fake(page, { reply: { status: 429, json: { error: 'You have sent several comments. Please try again in an hour.' } } });
  await page.goto(POST); const form = page.locator('#kcm-form');
  await form.getByLabel('Name').fill('Pat'); await form.getByLabel('Email').fill('p@example.com'); await form.getByLabel('Comment').fill('Hi');
  await form.getByRole('button').click();
  await expect(page.locator('#kcm-msg')).toContainText('try again in an hour');
  await expect(form.getByLabel('Comment')).toHaveValue('Hi');
});
test('comments are on our own story pages, not on other pages', async ({ page }) => {
  await fake(page); await page.goto('/compete/');
  await expect(page.locator('#comments')).toHaveCount(0);
});
test('moderator approves a comment', async ({ page }) => {
  const done = [];
  await page.route('**/api/comments/admin**', (r) => {
    const u = r.request().url();
    if (u.includes('/list')) return r.fulfill({ json: { moderator: 'mod@example.com', comments: [{ id: '1', page: POST, name: 'Pat', email: 'pat@example.com', body: '<i>Hi</i>', status: 'pending', created_at: '2026-12-29T18:00:00Z' }] } });
    if (u.includes('/decide')) { done.push(r.request().postDataJSON()); return r.fulfill({ json: { ok: true } }); }
    return r.fulfill({ contentType: 'text/html', body: ADMIN_HTML });
  });
  await page.goto('/api/comments/admin');
  await expect(page.getByText('<i>Hi</i>')).toBeVisible();
  await page.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(page.locator('#msg')).toContainText('on the page now');
  expect(done).toEqual([{ id: '1', action: 'approve' }]);
});
