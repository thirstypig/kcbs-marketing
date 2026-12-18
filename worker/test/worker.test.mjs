// Unit tests for the kcbs-review Worker. Never touch the real Worker or KV:
// KV is an in-memory Map and Access's signing keys are made up here.
//   node --test worker/test
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { handle, validThread, validateComment, verifyAccess, _resetCertCache, MAX_TEXT, MAX_PER_THREAD, legacyKey, newestFirst } from '../src/index.js';

const ORIGIN = 'https://marketing.thejudgetool.com';
const TEAM = 'kcbs-review.cloudflareaccess.com';
const AUD = 'test-aud-123';

const { publicKey, privateKey } = await crypto.subtle.generateKey(
  { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
  true, ['sign', 'verify'],
);
const jwk = { ...(await crypto.subtle.exportKey('jwk', publicKey)), kid: 'k1' };
const fakeFetch = async (url) => {
  assert.equal(url, `https://${TEAM}/cdn-cgi/access/certs`);
  return new Response(JSON.stringify({ keys: [jwk] }));
};

const b64url = (buf) => Buffer.from(buf).toString('base64url');
async function token(claims = {}, { key = privateKey, kid = 'k1' } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const h = b64url(JSON.stringify({ alg: 'RS256', kid }));
  const p = b64url(JSON.stringify({ aud: [AUD], iss: `https://${TEAM}`, email: 'Reviewer@Example.com', exp: now + 600, iat: now, ...claims }));
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${h}.${p}`));
  return `${h}.${p}.${b64url(sig)}`;
}

// In-memory KV. With stale: true it behaves like real KV's edge cache: once a key has been
// read, later reads return that first-read value (up to ~60 s old in real life), even after
// a write. Keys never read before return their current value.
function kv({ stale = false } = {}) {
  const m = new Map();
  const cached = new Map();
  const parse = (v, t) => (v == null ? null : t === 'json' ? JSON.parse(v) : v);
  return {
    m,
    get: async function (k, t) {
      this.gets++;
      if (!stale) return parse(m.get(k), t);
      if (!cached.has(k)) cached.set(k, m.get(k));
      return parse(cached.get(k), t);
    },
    put: async (k, v) => { m.set(k, v); },
    gets: 0,
    list: async ({ prefix = '', limit = 1000 } = {}) => ({ keys: [...m.keys()].filter((k) => k.startsWith(prefix)).sort().slice(0, limit).map((name) => ({ name })), list_complete: true }),
  };
}
let env;
beforeEach(() => { _resetCertCache(); env = { COMMENTS: kv(), ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD, SITE_ORIGIN: ORIGIN }; });

const req = async (path, { method = 'GET', body, tok, origin = ORIGIN, type = 'application/json' } = {}) => {
  const headers = { 'cf-access-jwt-assertion': tok ?? (await token()) };
  if (method === 'POST') { headers.origin = origin; headers['content-type'] = type; }
  return handle(new Request(`${ORIGIN}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env, fakeFetch);
};

test('thread ids: only site paths are accepted', () => {
  for (const t of ['/', '/compete/', '/guides/kcbs-scoring/', '/blog/a-b-1/']) assert.ok(validThread(t), t);
  for (const t of ['', 'compete', '/compete', '/Compete/', '/../', '/a b/', '/x/?y', 'comments:/', '/%2e%2e/', '//', null, 5, '/a/b/c/d/e/f/g/'])
    assert.ok(!validThread(t), String(t));
});

test('comment validation', () => {
  assert.equal(validateComment({ thread: '/', text: '   ' }).error, 'text is empty');
  assert.ok(validateComment({ thread: '/', text: 'x'.repeat(MAX_TEXT + 1) }).error);
  assert.equal(validateComment({ thread: '/x', text: 'hi' }).error, 'bad thread');
  assert.deepEqual(validateComment({ thread: '/', text: '  hi  ' }).comment, { text: 'hi' });
  assert.ok(validateComment({ thread: '/', text: 'hi', xPercent: 101, yPercent: 5, layout: 'phone' }).error);
  assert.ok(validateComment({ thread: '/', text: 'hi', xPercent: 5, yPercent: 5 }).error, 'pin needs layout');
  assert.ok(validateComment({ thread: '/', text: 'hi', xPercent: 5, yPercent: 5, layout: 'tablet' }).error);
  assert.deepEqual(validateComment({ thread: '/', text: 'hi', xPercent: 12.3456, yPercent: 0, layout: 'desktop' }).comment,
    { text: 'hi', xPercent: 12.35, yPercent: 0, layout: 'desktop' });
});

test('access token: valid one gives the lowercased email', async () => {
  assert.equal(await verifyAccess(await token(), env, fakeFetch), 'reviewer@example.com');
});

test('access token: rejects forged, expired, wrong audience, wrong issuer, unknown key', async () => {
  const other = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign']);
  const bad = [
    await token({}, { key: other.privateKey }),
    await token({ exp: Math.floor(Date.now() / 1000) - 5 }),
    await token({ aud: ['someone-else'] }),
    await token({ iss: 'https://evil.cloudflareaccess.com' }),
    await token({}, { kid: 'nope' }),
    'not.a.token', '', undefined,
  ];
  for (const t of bad) assert.equal(await verifyAccess(t, env, fakeFetch), null);
});

test('no token or bad token: 401, nothing stored', async () => {
  const r = await req('/_review/api/comments', { method: 'POST', body: { thread: '/', text: 'hi' }, tok: 'x.y.z' });
  assert.equal(r.status, 401);
  assert.equal(env.COMMENTS.m.size, 0);
});

test('me returns the signed-in email', async () => {
  const r = await req('/_review/api/me');
  assert.deepEqual(await r.json(), { email: 'reviewer@example.com' });
});

test('post then list: newest first, author from the token not the body', async () => {
  let r = await req('/_review/api/comments', { method: 'POST', body: { thread: '/compete/', text: 'first', email: 'faker@x.com' } });
  assert.equal(r.status, 201);
  const first = (await r.json()).comment;
  assert.equal(first.email, 'reviewer@example.com');
  r = await req('/_review/api/comments', { method: 'POST', body: { thread: '/compete/', text: 'second', xPercent: 50, yPercent: 20, layout: 'phone' } });
  assert.equal(r.status, 201);
  r = await req('/_review/api/comments?thread=/compete/');
  const { comments } = await r.json();
  assert.deepEqual(comments.map((c) => c.text), ['second', 'first']);
  assert.equal(comments[0].layout, 'phone');
  assert.ok(comments[0].id && comments[0].createdAt);
  assert.equal(env.COMMENTS.m.size, 2);
  assert.ok([...env.COMMENTS.m.keys()].every((k) => k.startsWith('c:/compete/:')));
});

test('threads are separate', async () => {
  await req('/_review/api/comments', { method: 'POST', body: { thread: '/judge/', text: 'a' } });
  const r = await req('/_review/api/comments?thread=/compete/');
  assert.deepEqual((await r.json()).comments, []);
});

test('bad requests are refused', async () => {
  assert.equal((await req('/_review/api/comments?thread=comments:x')).status, 400);
  assert.equal((await req('/_review/api/comments', { method: 'POST', body: { thread: '/', text: 'hi' }, origin: 'https://evil.example' })).status, 403);
  assert.equal((await req('/_review/api/comments', { method: 'POST', body: { thread: '/', text: 'hi' }, type: 'text/plain' })).status, 415);
  assert.equal((await req('/_review/api/comments', { method: 'POST', body: { thread: '/', text: '' } })).status, 400);
  assert.equal((await req('/_review/api/comments', { method: 'DELETE' })).status, 405);
  assert.equal((await req('/_review/api/other')).status, 404);
  assert.equal(env.COMMENTS.m.size, 0);
});

test('two comments saved close together are both kept, even with stale KV reads', async () => {
  env.COMMENTS = kv({ stale: true });
  await req('/_review/api/comments', { method: 'POST', body: { thread: '/compete/', text: 'comment' } });
  await req('/_review/api/comments', { method: 'POST', body: { thread: '/compete/', text: 'pin', xPercent: 10, yPercent: 10, layout: 'desktop' } });
  const { comments } = await (await req('/_review/api/comments?thread=/compete/')).json();
  assert.deepEqual(comments.map((c) => c.text).sort(), ['comment', 'pin']);
});

test('comments saved by the first version (one list per page) are still shown', async () => {
  env.COMMENTS.m.set(legacyKey('/compete/'), JSON.stringify([{ id: 'old', text: 'old pin', email: 'a@b.c', createdAt: '2026-12-18T08:00:00.000Z', xPercent: 1, yPercent: 2, layout: 'desktop' }]));
  await req('/_review/api/comments', { method: 'POST', body: { thread: '/compete/', text: 'new' } });
  const { comments } = await (await req('/_review/api/comments?thread=/compete/')).json();
  assert.deepEqual(comments.map((c) => c.text), ['new', 'old pin']);
});

test('reads are capped: an over-full page loads only the newest comments', async () => {
  const N = MAX_PER_THREAD * 4; // well past the cap, as if lagging listings let rapid posts through
  for (let i = 0; i < N; i++) {
    const ms = Date.UTC(2026, 11, 18, 0, 0, 0, i * 10);
    env.COMMENTS.m.set(`c:/compete/:${newestFirst(ms)}:id${i}`, JSON.stringify({ id: `id${i}`, text: `n${i}`, email: 'a@b.c', createdAt: new Date(ms).toISOString() }));
  }
  env.COMMENTS.gets = 0;
  const { comments } = await (await req('/_review/api/comments?thread=/compete/')).json();
  assert.equal(comments.length, MAX_PER_THREAD);
  assert.equal(comments[0].text, `n${N - 1}`, 'newest first');
  assert.equal(comments.at(-1).text, `n${N - MAX_PER_THREAD}`, 'exactly the newest MAX_PER_THREAD');
  assert.ok(env.COMMENTS.gets <= MAX_PER_THREAD + 1, `gets: ${env.COMMENTS.gets}`);
  assert.equal((await req('/_review/api/comments', { method: 'POST', body: { thread: '/compete/', text: 'one more' } })).status, 409);
});

test('newest-first keys sort newest first', () => {
  const a = newestFirst(Date.UTC(2026, 0, 1)), b = newestFirst(Date.UTC(2027, 0, 1));
  assert.equal(a.length, 13); assert.equal(b.length, 13);
  assert.ok(b < a);
});
