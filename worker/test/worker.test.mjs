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
beforeEach(() => { _resetCertCache(); env = { COMMENTS: kv(), ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD, SITE_ORIGIN: ORIGIN, APPROVERS: ' JimmyChang316@gmail.com , boss@kcbs.us' }; });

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
  assert.deepEqual(await r.json(), { email: 'reviewer@example.com', approver: false });
});

test('me reports approver (APPROVERS with spaces and capitals still matches)', async () => {
  const r = await req('/_review/api/me', { tok: await token({ email: 'jimmychang316@gmail.com' }) });
  assert.deepEqual(await r.json(), { email: 'jimmychang316@gmail.com', approver: true });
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

// ---- Page status -------------------------------------------------------------------

const V = '0123456789abcdef';
const approverTok = () => token({ email: 'JimmyChang316@gmail.com' });

test('status: anyone can mark ready and request changes', async () => {
  let r = await req('/_review/api/status', { method: 'POST', body: { thread: '/judge/', action: 'ready' } });
  assert.equal(r.status, 201);
  assert.equal((await r.json()).entry.email, 'reviewer@example.com');
  r = await req('/_review/api/status', { method: 'POST', body: { thread: '/judge/', action: 'changes', note: ' Fix fee ' } });
  assert.equal(r.status, 201);
  const e = (await r.json()).entry;
  assert.equal(e.note, 'Fix fee');
  assert.equal(e.action, 'changes');
  assert.equal(e.thread, '/judge/');
  assert.ok(e.id && e.createdAt);
});

test('status: only approvers approve', async () => {
  let r = await req('/_review/api/status', { method: 'POST', body: { thread: '/judge/', action: 'approve', version: V } });
  assert.equal(r.status, 403);
  assert.equal(env.COMMENTS.m.size, 0);
  r = await req('/_review/api/status', { method: 'POST', body: { thread: '/judge/', action: 'approve', version: V }, tok: await approverTok() });
  assert.equal(r.status, 201);
  const e = (await r.json()).entry;
  assert.equal(e.email, 'jimmychang316@gmail.com');
  assert.equal(e.version, V);
});

test('status: approve needs a valid version', async () => {
  const tok = await approverTok();
  for (const version of [undefined, 'XYZ', '0123456789ABCDEF', '0123456789abcde']) {
    const r = await req('/_review/api/status', { method: 'POST', body: { thread: '/judge/', action: 'approve', version }, tok });
    assert.equal(r.status, 400, String(version));
  }
  assert.equal(env.COMMENTS.m.size, 0);
});

test('status: author comes from the token, never the body', async () => {
  const r = await req('/_review/api/status', { method: 'POST', body: { thread: '/judge/', action: 'ready', email: 'faker@x.com' } });
  assert.equal((await r.json()).entry.email, 'reviewer@example.com');
});

test('status: bad input refused', async () => {
  const bad = [
    [{ thread: '/judge/', action: 'publish' }, 400],
    [{ thread: '/judge/', action: 'changes', note: 'x'.repeat(MAX_TEXT + 1) }, 400],
    [{ thread: '/judge/', action: 'changes', note: 5 }, 400],
    [{ thread: '../x', action: 'ready' }, 400],
    [{ thread: '/judge/', action: 'ready', version: 'nothex' }, 400],
  ];
  for (const [body, status] of bad) assert.equal((await req('/_review/api/status', { method: 'POST', body })).status, status, JSON.stringify(body).slice(0, 60));
  assert.equal((await req('/_review/api/status', { method: 'POST', body: { thread: '/judge/', action: 'ready' }, origin: 'https://evil.example' })).status, 403);
  assert.equal((await req('/_review/api/status?thread=nope')).status, 400);
  assert.equal(env.COMMENTS.m.size, 0);
});

test('status: newest first, one key per entry, separate from comments', async () => {
  for (const action of ['ready', 'changes', 'ready']) {
    await req('/_review/api/status', { method: 'POST', body: { thread: '/judge/', action, note: action } });
    await new Promise((r) => setTimeout(r, 3));
  }
  const { entries } = await (await req('/_review/api/status?thread=/judge/')).json();
  assert.deepEqual(entries.map((e) => e.action), ['ready', 'changes', 'ready']);
  assert.ok(entries[0].createdAt > entries[2].createdAt);
  assert.equal(env.COMMENTS.m.size, 3);
  assert.ok([...env.COMMENTS.m.keys()].every((k) => k.startsWith('s:/judge/:')));
  assert.deepEqual((await (await req('/_review/api/comments?thread=/judge/')).json()).comments, []);
});

test('status: a flood of ready clicks can neither bury nor block an approval', async () => {
  const tok = await approverTok();
  await req('/_review/api/status', { method: 'POST', body: { thread: '/judge/', action: 'approve', version: V }, tok });
  for (let i = 0; i < MAX_PER_THREAD; i++) {
    const ms = Date.UTC(2027, 0, 1, 0, 0, 0, i);
    env.COMMENTS.m.set(`s:/judge/:${newestFirst(ms)}:r${i}`, JSON.stringify({ id: `r${i}`, thread: '/judge/', action: 'ready', email: 'x@y.z', createdAt: new Date(ms).toISOString() }));
  }
  assert.equal((await req('/_review/api/status', { method: 'POST', body: { thread: '/judge/', action: 'ready' } })).status, 409);
  let { entries } = await (await req('/_review/api/status?thread=/judge/')).json();
  assert.ok(entries.some((e) => e.action === 'approve'), 'approval still listed');
  const r = await req('/_review/api/status', { method: 'POST', body: { thread: '/judge/', action: 'approve', version: V }, tok });
  assert.equal(r.status, 201, 'approver not blocked by the cap');
  ({ entries } = await (await req('/_review/api/status?thread=/judge/')).json());
  assert.equal(entries.filter((e) => e.action === 'approve').length, 2);
  assert.ok(entries[0].createdAt >= entries[1].createdAt, 'still newest first');
});

// ---- Answers to reviewer questions ------------------------------------------------------

const answer = (body, opts) => req('/_review/api/answers', { method: 'POST', body, ...opts });

test('answers: post then list, author from the token not the body', async () => {
  let r = await answer({ thread: '/advertisers/', question: 'ads-launch', choice: 'wait', comment: '  board first  ', email: 'x@evil.com' });
  assert.equal(r.status, 201);
  const a = (await r.json()).answer;
  assert.equal(a.email, 'reviewer@example.com');
  assert.equal(a.comment, 'board first');
  r = await answer({ thread: '/advertisers/', question: 'ads-launch', choice: 'launch' }, { tok: await token({ email: 'b@kcbs.us' }) });
  assert.equal(r.status, 201);
  assert.ok(!('comment' in (await r.json()).answer));
  const { answers } = await (await req('/_review/api/answers?thread=/advertisers/')).json();
  assert.deepEqual(answers.map((x) => x.email), ['b@kcbs.us', 'reviewer@example.com']);
  assert.ok([...env.COMMENTS.m.keys()].every((k) => k.startsWith('q:/advertisers/:')));
});

test('answers: bad input refused, nothing stored', async () => {
  const ok = { thread: '/advertisers/', question: 'ads-launch', choice: 'wait' };
  for (const bad of [{ ...ok, thread: 'nope' }, { ...ok, question: 'Ads Launch' }, { ...ok, choice: '' }, { ...ok, choice: 'other' },
    { ...ok, choice: 'other', comment: '   ' }, { ...ok, comment: 'x'.repeat(MAX_TEXT + 1) }, { ...ok, comment: 5 }])
    assert.equal((await answer(bad)).status, 400, JSON.stringify(bad).slice(0, 80));
  assert.equal((await answer(ok, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await req('/_review/api/answers?thread=/advertisers/', { tok: 'junk' })).status, 401);
  assert.equal(env.COMMENTS.m.size, 0);
  assert.equal((await answer({ ...ok, choice: 'other', comment: 'Ask the board' })).status, 201);
});

test('answers: a full page refuses more (409)', async () => {
  for (let i = 0; i < MAX_PER_THREAD; i++) env.COMMENTS.m.set(`q:/blog/:${newestFirst(Date.UTC(2026, 11, 18, 0, 0, 0, i))}:id${i}`, JSON.stringify({ id: `id${i}` }));
  assert.equal((await answer({ thread: '/blog/', question: 'blog-credit', choice: 'keep' })).status, 409);
});

test('answers: two saved close together are both kept, even with stale KV reads', async () => {
  env.COMMENTS = kv({ stale: true });
  await answer({ thread: '/blog/', question: 'blog-credit', choice: 'keep' });
  await answer({ thread: '/blog/', question: 'blog-credit', choice: 'editor' });
  const { answers } = await (await req('/_review/api/answers?thread=/blog/')).json();
  assert.deepEqual(answers.map((a) => a.choice).sort(), ['editor', 'keep']);
});

test('read-only (after the move to Nodding): every write is refused and nothing is stored; reads still work', async () => {
  await req('/_review/api/comments', { method: 'POST', body: { thread: '/', text: 'before' } });
  env.READ_ONLY = 'true';
  const before = env.COMMENTS.m.size;
  for (const [path, body] of [
    ['/_review/api/comments', { thread: '/', text: 'after' }],
    ['/_review/api/status', { thread: '/', action: 'ready' }],
    ['/_review/api/answers', { thread: '/advertisers/', question: 'ads-launch', choice: 'wait' }],
  ]) {
    const r = await req(path, { method: 'POST', body });
    assert.equal(r.status, 403);
    assert.match((await r.json()).error, /read-only/);
  }
  assert.equal(env.COMMENTS.m.size, before);
  const list = await (await req('/_review/api/comments?thread=/')).json();
  assert.deepEqual(list.comments.map((c) => c.text), ['before']);
});
