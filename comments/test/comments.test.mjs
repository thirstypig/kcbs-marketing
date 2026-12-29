// Unit tests for the kcbs-comments Worker: a real SQLite database in memory stands in for D1,
// and Cloudflare's sign-in keys and human check are made up here. Nothing real is contacted.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { handle, validPage, _resetCerts, MAX_BODY, MAX_PER_HOUR } from '../src/index.js';

const ORIGIN = 'https://marketing.thejudgetool.com', TEAM = 'team.example.com', AUD = 'aud-1', PAGE = '/blog/3-2-1-ribs/';
const alg = { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' };
const good = await crypto.subtle.generateKey(alg, true, ['sign', 'verify']);
const other = await crypto.subtle.generateKey(alg, true, ['sign', 'verify']);
const jwk = { ...(await crypto.subtle.exportKey('jwk', good.publicKey)), kid: 'k1' };
const b64 = (s) => Buffer.from(s).toString('base64url');
async function token(claims = {}, key = good.privateKey) {
  const s = Math.floor(Date.now() / 1000);
  const head = `${b64(JSON.stringify({ alg: 'RS256', kid: 'k1' }))}.${b64(JSON.stringify({ aud: [AUD], iss: `https://${TEAM}`, email: 'Mod@Example.com', exp: s + 600, ...claims }))}`;
  return `${head}.${b64(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(head))))}`;
}
function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  const prepare = (sql) => {
    const st = db.prepare(sql); let args = [];
    const o = {
      bind: (...a) => { args = a; return o; },
      all: async () => ({ results: st.all(...args) }),
      first: async () => st.get(...args) ?? null,
      run: async () => ({ meta: { changes: Number(st.run(...args).changes) } }),
    };
    return o;
  };
  return { db, prepare, batch: async (l) => { for (const s of l) await s.run(); } };
}
let env, human, mails;
const fetchImpl = async (url, init) => {
  if (url === `https://${TEAM}/cdn-cgi/access/certs`) return Response.json({ keys: [jwk] });
  if (url === 'https://challenges.cloudflare.com/turnstile/v0/siteverify') return Response.json({ success: human });
  if (url === 'https://api.resend.com/emails') { mails.push(init.body); return Response.json({}); }
  throw new Error(`unexpected call to ${url}`);
};
beforeEach(() => {
  _resetCerts(); human = true; mails = [];
  env = { DB: d1(), SITE_ORIGIN: ORIGIN, ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD, MODERATORS: 'mod@example.com', TURNSTILE_SECRET: 's', HASH_KEY: 'h' };
});
const call = (path, { method = 'GET', body, tok, origin = ORIGIN, ip = '203.0.113.7', now } = {}) => handle(new Request(ORIGIN + path, {
  method, body: body === undefined ? undefined : JSON.stringify(body),
  headers: { 'cf-connecting-ip': ip, ...(tok ? { 'cf-access-jwt-assertion': tok } : {}), ...(method === 'POST' ? { origin, 'content-type': 'application/json' } : {}) },
}), env, { fetchImpl, now });
const write = (over = {}, opts = {}) => call('/api/comments', { method: 'POST', body: { page: PAGE, name: 'Pat', email: 'pat@example.com', body: 'Great ribs', website: '', token: 't', ...over }, ...opts });
const shown = async () => (await (await call(`/api/comments?page=${PAGE}`)).json()).comments;
const queue = async (status = 'pending') => (await (await call(`/api/comments/admin/list?status=${status}`, { tok: await token() })).json()).comments;
const decide = async (id, action, opts = {}) => call('/api/comments/admin/decide', { method: 'POST', body: { id, action }, tok: await token(), ...opts });

test('a comment waits for approval, then shows without the email', async () => {
  assert.equal((await write()).status, 201);
  assert.deepEqual(await shown(), []);
  const [c] = await queue();
  assert.equal(c.email, 'pat@example.com');
  assert.equal((await decide(c.id, 'approve')).status, 200);
  const [pub] = await shown();
  assert.deepEqual(Object.keys(pub).sort(), ['body', 'created_at', 'id', 'name']);
  assert.equal((await queue('approved'))[0].decided_by, 'mod@example.com');
});
test('an approved comment can be taken down or deleted', async () => {
  await write(); const [c] = await queue();
  await decide(c.id, 'approve'); await decide(c.id, 'reject');
  assert.deepEqual(await shown(), []);
  await decide(c.id, 'delete');
  assert.deepEqual(await queue('rejected'), []);
  assert.equal((await decide(c.id, 'approve')).status, 404);
});
test('moderation needs a real sign-in and a listed moderator', async () => {
  await write(); const [c] = await queue(), past = Math.floor(Date.now() / 1000) - 5;
  const bad = [undefined, 'junk', 'a.b.c', await token({ email: 'reader@example.com' }), await token({ aud: ['x'] }), await token({ iss: 'https://evil.example' }), await token({ exp: past }), await token({}, other.privateKey)];
  for (const tok of bad) {
    for (const p of ['', '/', '/list']) assert.equal((await call(`/api/comments/admin${p}`, { tok })).status, 403);
    assert.equal((await decide(c.id, 'approve', { tok })).status, 403);
  }
  env.MODERATORS = ''; assert.equal((await decide(c.id, 'approve')).status, 403);
  assert.deepEqual(await shown(), []);
});
test("another website can't post or approve", async () => {
  assert.equal((await write({}, { origin: 'https://evil.example' })).status, 403);
  await write(); const [c] = await queue();
  assert.equal((await decide(c.id, 'approve', { origin: 'https://evil.example' })).status, 403);
});
test('bots: failed human check, missing check, hidden field', async () => {
  human = false; assert.equal((await write()).status, 403);
  human = true; assert.equal((await write({ token: '' })).status, 403);
  assert.equal((await write({ website: 'http://spam.example' })).status, 201); // told yes, nothing saved
  assert.deepEqual(await queue(), []);
});
test('closed, not open, when a secret is missing', async () => {
  for (const k of ['TURNSTILE_SECRET', 'HASH_KEY']) { const keep = env[k]; env[k] = ''; assert.equal((await write()).status, 503); env[k] = keep; }
});
test('hourly limit per sender, and no IP address is stored', async () => {
  const now = Date.now();
  for (let i = 0; i < MAX_PER_HOUR; i++) assert.equal((await write({}, { now })).status, 201);
  assert.equal((await write({}, { now })).status, 429);
  assert.equal((await write({}, { now, ip: '198.51.100.1' })).status, 201);
  assert.ok(!JSON.stringify(env.DB.db.prepare('SELECT * FROM attempts').all()).includes('203.0.113'));
  assert.equal((await write({}, { now: now + 3_600_001 })).status, 201);
});
test('checks what people type', async () => {
  for (const over of [{ name: ' ' }, { name: 'x'.repeat(61) }, { email: 'nope' }, { email: 'a@b' }, { body: '' }, { body: 'x'.repeat(MAX_BODY + 1) }, { page: '/join/' }, { page: 5 }, { name: {} }]) assert.equal((await write(over)).status, 400);
  assert.ok(validPage('/de/blog/x/')); assert.ok(!validPage('/blog/')); assert.ok(!validPage('/blog/../x/'));
  assert.equal((await call('/api/comments?page=/join/')).status, 400);
  assert.equal((await call('/api/comments', { method: 'DELETE' })).status, 405);
});
test('quotes and code in a comment are stored as plain text', async () => {
  const body = `<img src=x onerror=alert(1)> '); DROP TABLE comments;--`;
  await write({ body }); assert.equal((await queue())[0].body, body);
});
test("one email when the queue starts filling, without the commenter's details", async () => {
  Object.assign(env, { RESEND_API_KEY: 'k', NOTIFY_FROM: 'a@x.co', NOTIFY_TO: 'mod@example.com' });
  await write(); await new Promise((r) => setTimeout(r, 20));
  await write(); await new Promise((r) => setTimeout(r, 20));
  assert.equal(mails.length, 1); assert.ok(!mails[0].includes('pat@example.com'));
});
test('the moderator page is locked down', async () => {
  const r = await call('/api/comments/admin', { tok: await token() }), html = await r.text();
  assert.match(r.headers.get('content-security-policy'), /default-src 'none'/); assert.ok(!html.includes('NONCE'));
});
