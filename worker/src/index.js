// kcbs-review Worker: comments and pins for the KCBS review site.
//
// Runs on the route marketing.thejudgetool.com/_review/api/*, which sits behind
// Cloudflare Access (email one-time code). Every request carries the Access login token
// (Cf-Access-Jwt-Assertion); this Worker verifies it itself and takes the reviewer's
// email from it, so a comment's author can't be faked from the browser.
//
//   GET  /_review/api/me                    -> { email, approver }
//   GET  /_review/api/comments?thread=/x/   -> { comments: [...] }  newest first
//   POST /_review/api/comments              <- { thread, text, xPercent?, yPercent?, layout? }
//   GET  /_review/api/status?thread=/x/     -> { entries: [...] }   newest first
//   POST /_review/api/status                <- { thread, action, version?, note? }
//        action: ready | changes | approve. Only emails in APPROVERS may approve;
//        approve needs the page version (16 hex). Entries are never edited or deleted.
//   GET  /_review/api/answers?thread=/x/    -> { answers: [...] }   newest first
//   POST /_review/api/answers               <- { thread, question, choice, comment? }
//        Answers to reviewer questions (review/questions.json). Each person's newest answer
//        counts; the browser works that out. Choice "other" needs a comment.
//
// Storage: KV namespace bound as COMMENTS. One key per comment:
//   "c:<thread>:<newestFirst>:<id>" -> JSON comment
//   "s:<thread>:<newestFirst>:<id>" -> JSON status entry: ready / changes (same append-only pattern)
//   "a:<thread>:<newestFirst>:<id>" -> JSON approval. Kept apart, and outside the per-page cap,
//        so a flood of ready/changes clicks can neither push an approval out of the list nor
//        stop an approver from approving. Only named approvers can write here.
//   "q:<thread>:<newestFirst>:<id>" -> JSON answer to a reviewer question (append-only, capped)
// <newestFirst> is a reverse timestamp, so KV's alphabetical listing returns newest first.
// Never one shared list per page: KV reads can be up to ~60 s stale, so read-modify-write
// of a list silently loses comments saved close together (this happened, 2026-12-18).
// Legacy keys "comments:<thread>" (a JSON array, first deploy only) are still read.
// Settings (wrangler.toml [vars]): ACCESS_TEAM_DOMAIN, ACCESS_AUD, SITE_ORIGIN,
// APPROVERS (comma-separated emails, case-insensitive).

export const API = '/_review/api';
export const MAX_TEXT = 2000;
export const MAX_PER_THREAD = 200; // soft cap: KV listing can lag, so reads are capped too
export const LAYOUTS = ['desktop', 'phone'];

// A thread is a site path: lowercase letters, digits and hyphens, slash-separated,
// starting and ending with "/". Anything else is refused, so a request can never read
// or write a KV key other than a page's comment list.
const THREAD_RE = /^\/(?:[a-z0-9-]{1,80}\/){0,6}$/;
export const validThread = (t) => typeof t === 'string' && THREAD_RE.test(t);
export const legacyKey = (t) => `comments:${t}`;
export const commentPrefix = (t) => `c:${t}:`;  // thread ids never contain ":"
export const statusPrefix = (t) => `s:${t}:`;
export const approvalPrefix = (t) => `a:${t}:`;
export const answerPrefix = (t) => `q:${t}:`;
export const ACTIONS = ['ready', 'changes', 'approve'];
const ID_RE = /^[a-z0-9-]{1,40}$/; // question and choice ids, as in review/questions-lib.js
const VERSION_RE = /^[0-9a-f]{16}$/;

export const isApprover = (email, env) =>
  String(env.APPROVERS || '').split(',').map((a) => a.trim().toLowerCase()).filter(Boolean).includes(email);
const NEWEST_FIRST_BASE = 9_999_999_999_999; // ms; good until the year 2286
export const newestFirst = (ms) => String(NEWEST_FIRST_BASE - ms).padStart(13, '0');

// One listing call: keys list newest first, so this is always the newest MAX_PER_THREAD,
// and never more reads than that, however many keys rapid posting manages to create.
async function listNewest(kv, prefix) {
  const page = await kv.list({ prefix, limit: MAX_PER_THREAD });
  return (await Promise.all(page.keys.map((k) => kv.get(k.name, 'json')))).filter(Boolean);
}

async function listComments(kv, thread) {
  const items = await listNewest(kv, commentPrefix(thread));
  const legacy = (await kv.get(legacyKey(thread), 'json')) || [];
  const seen = new Set(items.map((c) => c.id));
  return [...items, ...legacy.filter((c) => !seen.has(c.id))]
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
}

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

// Checks a new comment. Returns { comment } or { error }.
export function validateComment(input) {
  if (!input || typeof input !== 'object') return { error: 'body must be a JSON object' };
  const { thread, text, xPercent, yPercent, layout } = input;
  if (!validThread(thread)) return { error: 'bad thread' };
  if (typeof text !== 'string') return { error: 'text required' };
  const clean = text.trim();
  if (!clean) return { error: 'text is empty' };
  if (clean.length > MAX_TEXT) return { error: `text longer than ${MAX_TEXT} characters` };
  const comment = { text: clean };
  const hasPin = xPercent !== undefined || yPercent !== undefined;
  if (hasPin) {
    const ok = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 100;
    if (!ok(xPercent) || !ok(yPercent)) return { error: 'pin position must be 0-100' };
    if (!LAYOUTS.includes(layout)) return { error: 'pin layout must be desktop or phone' };
    comment.xPercent = Math.round(xPercent * 100) / 100;
    comment.yPercent = Math.round(yPercent * 100) / 100;
    comment.layout = layout;
  }
  return { comment };
}

// Checks a status entry. Returns { entry } or { error }. Approver rights are checked by the caller.
export function validateStatus(input) {
  if (!input || typeof input !== 'object') return { error: 'body must be a JSON object' };
  const { thread, action, version, note } = input;
  if (!validThread(thread)) return { error: 'bad thread' };
  if (!ACTIONS.includes(action)) return { error: 'action must be ready, changes or approve' };
  if (version !== undefined && !(typeof version === 'string' && VERSION_RE.test(version))) return { error: 'bad version' };
  if (action === 'approve' && version === undefined) return { error: 'approve needs the page version' };
  const entry = { thread, action };
  if (version !== undefined) entry.version = version;
  if (note !== undefined) {
    if (typeof note !== 'string') return { error: 'note must be text' };
    const clean = note.trim();
    if (clean.length > MAX_TEXT) return { error: `note longer than ${MAX_TEXT} characters` };
    if (clean) entry.note = clean;
  }
  return { entry };
}

// Checks an answer. Returns { answer } or { error }. The Worker doesn't read questions.json;
// the page ignores answers to ids it doesn't know.
export function validateAnswer(input) {
  if (!input || typeof input !== 'object') return { error: 'body must be a JSON object' };
  const { thread, question, choice, comment } = input;
  if (!validThread(thread)) return { error: 'bad thread' };
  if (typeof question !== 'string' || !ID_RE.test(question)) return { error: 'bad question' };
  if (typeof choice !== 'string' || !ID_RE.test(choice)) return { error: 'bad choice' };
  const answer = { thread, question, choice };
  if (comment !== undefined) {
    if (typeof comment !== 'string') return { error: 'comment must be text' };
    const clean = comment.trim();
    if (clean.length > MAX_TEXT) return { error: `comment longer than ${MAX_TEXT} characters` };
    if (clean) answer.comment = clean;
  }
  if (choice === 'other' && !answer.comment) return { error: 'say what in the comment' };
  return { answer };
}

// ---- Access token check -------------------------------------------------------------

const b64urlBytes = (s) => {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
};
const b64urlJson = (s) => JSON.parse(new TextDecoder().decode(b64urlBytes(s)));

let certCache = { at: 0, keys: [] };
async function accessKeys(teamDomain, fetchImpl) {
  if (Date.now() - certCache.at < 10 * 60 * 1000 && certCache.keys.length) return certCache.keys;
  const r = await fetchImpl(`https://${teamDomain}/cdn-cgi/access/certs`);
  if (!r.ok) throw new Error(`certs ${r.status}`);
  certCache = { at: Date.now(), keys: (await r.json()).keys || [] };
  return certCache.keys;
}
export const _resetCertCache = () => { certCache = { at: 0, keys: [] }; };

// Returns the verified email, or null.
export async function verifyAccess(token, env, fetchImpl = fetch, now = Date.now() / 1000) {
  if (!token || token.split('.').length !== 3) return null;
  const [h, p, s] = token.split('.');
  let header, payload;
  try { header = b64urlJson(h); payload = b64urlJson(p); } catch { return null; }
  if (header.alg !== 'RS256') return null;
  const jwk = (await accessKeys(env.ACCESS_TEAM_DOMAIN, fetchImpl)).find((k) => k.kid === header.kid);
  if (!jwk) return null;
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlBytes(s), new TextEncoder().encode(`${h}.${p}`));
  if (!ok) return null;
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!aud.includes(env.ACCESS_AUD)) return null;
  if (payload.iss !== `https://${env.ACCESS_TEAM_DOMAIN}`) return null;
  if (typeof payload.exp !== 'number' || payload.exp < now) return null;
  if (typeof payload.nbf === 'number' && payload.nbf > now + 60) return null;
  return typeof payload.email === 'string' && payload.email ? payload.email.toLowerCase() : null;
}

// ---- Requests -----------------------------------------------------------------------

export async function handle(request, env, fetchImpl = fetch) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith(`${API}/`)) return json({ error: 'not found' }, 404);

  const email = await verifyAccess(request.headers.get('cf-access-jwt-assertion'), env, fetchImpl);
  if (!email) return json({ error: 'sign in required' }, 401);

  // Read-only since the move to Nodding (2026-12-21): reads still work, every write is refused.
  if (env.READ_ONLY === 'true' && request.method !== 'GET') return json({ error: 'read-only: reviews have moved to Nodding' }, 403);

  const route = url.pathname.slice(API.length);
  if (route === '/me' && request.method === 'GET') return json({ email, approver: isApprover(email, env) });

  if (route === '/status') return handleStatus(request, env, url, email);
  if (route === '/answers') return handleAnswers(request, env, url, email);
  if (route !== '/comments') return json({ error: 'not found' }, 404);

  if (request.method === 'GET') {
    const thread = url.searchParams.get('thread');
    if (!validThread(thread)) return json({ error: 'bad thread' }, 400);
    return json({ comments: await listComments(env.COMMENTS, thread) });
  }

  if (request.method === 'POST') {
    const { body, refusal } = await readPost(request, env);
    if (refusal) return refusal;
    const { comment, error } = validateComment(body);
    if (error) return json({ error }, 400);
    const existing = await env.COMMENTS.list({ prefix: commentPrefix(body.thread), limit: MAX_PER_THREAD });
    if (existing.keys.length >= MAX_PER_THREAD) return json({ error: 'this page has too many comments' }, 409);
    const saved = { id: crypto.randomUUID(), ...comment, email, createdAt: new Date().toISOString() };
    await env.COMMENTS.put(`${commentPrefix(body.thread)}${newestFirst(Date.parse(saved.createdAt))}:${saved.id}`, JSON.stringify(saved));
    return json({ comment: saved }, 201);
  }

  return json({ error: 'method not allowed' }, 405);
}

// Same-origin JSON POST body, or a refusal response.
async function readPost(request, env) {
  // Same-origin only: blocks another site from posting with a reviewer's login.
  if (request.headers.get('origin') !== env.SITE_ORIGIN) return { refusal: json({ error: 'wrong origin' }, 403) };
  if (!(request.headers.get('content-type') || '').startsWith('application/json')) return { refusal: json({ error: 'send JSON' }, 415) };
  const raw = await request.text();
  if (raw.length > 8192) return { refusal: json({ error: 'too large' }, 413) };
  try { return { body: JSON.parse(raw) }; } catch { return { refusal: json({ error: 'bad JSON' }, 400) }; }
}

async function handleStatus(request, env, url, email) {
  if (request.method === 'GET') {
    const thread = url.searchParams.get('thread');
    if (!validThread(thread)) return json({ error: 'bad thread' }, 400);
    const [marks, approvals] = await Promise.all([
      listNewest(env.COMMENTS, statusPrefix(thread)), listNewest(env.COMMENTS, approvalPrefix(thread))]);
    const entries = [...marks, ...approvals].sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
    return json({ entries });
  }
  if (request.method === 'POST') {
    const { body, refusal } = await readPost(request, env);
    if (refusal) return refusal;
    const { entry, error } = validateStatus(body);
    if (error) return json({ error }, 400);
    const approve = entry.action === 'approve';
    if (approve && !isApprover(email, env)) return json({ error: 'only named approvers can approve' }, 403);
    const prefix = (approve ? approvalPrefix : statusPrefix)(entry.thread);
    if (!approve) {
      const existing = await env.COMMENTS.list({ prefix, limit: MAX_PER_THREAD });
      if (existing.keys.length >= MAX_PER_THREAD) return json({ error: 'this page has too many status entries' }, 409);
    }
    const saved = { id: crypto.randomUUID(), ...entry, email, createdAt: new Date().toISOString() };
    await env.COMMENTS.put(`${prefix}${newestFirst(Date.parse(saved.createdAt))}:${saved.id}`, JSON.stringify(saved));
    return json({ entry: saved }, 201);
  }
  return json({ error: 'method not allowed' }, 405);
}

async function handleAnswers(request, env, url, email) {
  if (request.method === 'GET') {
    const thread = url.searchParams.get('thread');
    if (!validThread(thread)) return json({ error: 'bad thread' }, 400);
    const answers = (await listNewest(env.COMMENTS, answerPrefix(thread)))
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
    return json({ answers });
  }
  if (request.method === 'POST') {
    const { body, refusal } = await readPost(request, env);
    if (refusal) return refusal;
    const { answer, error } = validateAnswer(body);
    if (error) return json({ error }, 400);
    const prefix = answerPrefix(answer.thread);
    const existing = await env.COMMENTS.list({ prefix, limit: MAX_PER_THREAD });
    if (existing.keys.length >= MAX_PER_THREAD) return json({ error: 'this page has too many answers' }, 409);
    const saved = { id: crypto.randomUUID(), ...answer, email, createdAt: new Date().toISOString() };
    await env.COMMENTS.put(`${prefix}${newestFirst(Date.parse(saved.createdAt))}:${saved.id}`, JSON.stringify(saved));
    return json({ answer: saved }, 201);
  }
  return json({ error: 'method not allowed' }, 405);
}

export default { fetch: (request, env) => handle(request, env) };
