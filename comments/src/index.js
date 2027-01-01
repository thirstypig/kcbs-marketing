// kcbs-comments Worker: comments under blog posts, approved by a person before they show.
//
//   GET  /api/comments?page=/blog/x/   -> { comments: [{ id, name, body, created_at }] }  approved only
//   POST /api/comments                 <- { page, name, email, body, website, token }     always waits for approval
//   GET  /api/comments/admin           -> the moderators' page
//   GET  /api/comments/admin/list?status=pending|approved|rejected
//   POST /api/comments/admin/decide    <- { id, action: approve | reject | delete }
//
// /admin needs a Cloudflare Access sign-in, checked here, AND an email listed in MODERATORS.
// The site's Access rule must cover /api/comments/admin* wherever this runs.
import { ADMIN_HTML } from './admin-page.js';

export const API = '/api/comments';
export const MAX_BODY = 3000;
export const MAX_PER_HOUR = 5;
const HOUR = 3_600_000;
const PAGE_RE = /^\/(?:(?:de|ja|es)\/)?blog\/[a-z0-9-]{1,120}\/$/;
const EMAIL_RE = /^[^\s@<>"]{1,64}@[^\s@<>"]{1,190}\.[^\s@<>".]{2,}$/;
const STATUSES = ['pending', 'approved', 'rejected'];

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
});

export const validPage = (p) => typeof p === 'string' && PAGE_RE.test(p);

// Control characters out (line breaks stay in the comment itself).
const tidy = (s, oneLine) => (typeof s === 'string' ? s : '')
  .replace(oneLine ? /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]+/g : /[\u0000-\u0009\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]+/g, ' ').trim();

export function validate(input) {
  if (!input || typeof input !== 'object') return { error: 'Something went wrong. Please try again.' };
  if (!validPage(input.page)) return { error: 'Comments are not open on this page.' };
  const name = tidy(input.name, true), email = tidy(input.email, true).toLowerCase(), body = tidy(input.body, false).replace(/\n{3,}/g, '\n\n');
  if (!name || name.length > 60) return { error: 'Please enter your name (up to 60 characters).' };
  if (!EMAIL_RE.test(email)) return { error: 'Please enter a valid email address.' };
  if (!body) return { error: 'Please write a comment.' };
  if (body.length > MAX_BODY) return { error: `Please keep your comment under ${MAX_BODY} characters.` };
  return { comment: { page: input.page, name, email, body } };
}

// ---- Sign-in check for moderators (same method as the review site's old Worker) ----------
const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const part = (s) => JSON.parse(new TextDecoder().decode(bytes(s)));
let certs = { at: 0, keys: [] };
export const _resetCerts = () => { certs = { at: 0, keys: [] }; };

export async function moderator(request, env, fetchImpl, now = Date.now()) {
  try {
    const [h, p, s, extra] = (request.headers.get('cf-access-jwt-assertion') || '').split('.');
    if (!h || !p || !s || extra !== undefined || !env.ACCESS_AUD || !env.ACCESS_TEAM_DOMAIN) return null;
    const head = part(h), claims = part(p);
    if (head.alg !== 'RS256') return null;
    if (now - certs.at > 600_000 || !certs.keys.some((k) => k.kid === head.kid)) {
      const r = await fetchImpl(`https://${env.ACCESS_TEAM_DOMAIN}/cdn-cgi/access/certs`);
      if (!r.ok) return null;
      certs = { at: now, keys: (await r.json()).keys || [] };
    }
    const jwk = certs.keys.find((k) => k.kid === head.kid);
    if (!jwk) return null;
    const alg = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
    const key = await crypto.subtle.importKey('jwk', jwk, alg, false, ['verify']);
    if (!(await crypto.subtle.verify(alg.name, key, bytes(s), new TextEncoder().encode(`${h}.${p}`)))) return null;
    const secs = now / 1000;
    if (![].concat(claims.aud).includes(env.ACCESS_AUD) || claims.iss !== `https://${env.ACCESS_TEAM_DOMAIN}`) return null;
    if (typeof claims.exp !== 'number' || claims.exp < secs || (typeof claims.nbf === 'number' && claims.nbf > secs + 60)) return null;
    const email = String(claims.email || '').toLowerCase();
    const allowed = String(env.MODERATORS || '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
    return email && allowed.includes(email) ? email : null;
  } catch { return null; }
}

// ---- Spam checks ---------------------------------------------------------------------------
async function isHuman(token, ip, env, fetchImpl) {
  if (!env.TURNSTILE_SECRET || typeof token !== 'string' || !token || token.length > 2048) return false;
  try {
    const r = await fetchImpl('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ secret: env.TURNSTILE_SECRET, response: token, ...(ip ? { remoteip: ip } : {}) }),
    });
    return r.ok && (await r.json()).success === true;
  } catch { return false; }
}

async function hashIp(ip, env) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.HASH_KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(ip)));
  return [...sig.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Records this try and says whether the sender is over the hourly limit.
async function overLimit(who, env, now) {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM attempts WHERE at < ?').bind(now - HOUR),
    env.DB.prepare('INSERT INTO attempts (who, at) VALUES (?, ?)').bind(who, now),
  ]);
  const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM attempts WHERE who = ?').bind(who).first();
  return n > MAX_PER_HOUR;
}

async function readJson(request, env) {
  if (request.headers.get('origin') !== env.SITE_ORIGIN) return { refusal: json({ error: 'wrong origin' }, 403) };
  if (!(request.headers.get('content-type') || '').startsWith('application/json')) return { refusal: json({ error: 'send JSON' }, 415) };
  const raw = await request.text();
  if (raw.length > 20_000) return { refusal: json({ error: 'That comment is too long.' }, 413) };
  try { return { body: JSON.parse(raw) }; } catch { return { refusal: json({ error: 'bad JSON' }, 400) }; }
}

// One email when the queue goes from empty to waiting, so a burst can't flood the inbox.
async function notify(env, fetchImpl, page) {
  if (!env.RESEND_API_KEY || !env.NOTIFY_FROM || !env.NOTIFY_TO) return;
  const { n } = await env.DB.prepare("SELECT COUNT(*) AS n FROM comments WHERE status = 'pending'").first();
  if (n !== 1) return;
  await fetchImpl('https://api.resend.com/emails', {
    method: 'POST', headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      from: env.NOTIFY_FROM, to: env.NOTIFY_TO.split(',').map((s) => s.trim()), subject: 'A blog comment is waiting for approval',
      text: `Someone commented on ${page}\n\nApprove or reject it: ${env.SITE_ORIGIN}${API}/admin`,
    }),
  });
}

// ---- Requests ------------------------------------------------------------------------------
export async function handle(request, env, { fetchImpl = fetch, now = Date.now(), waitUntil = (p) => p } = {}) {
  const url = new URL(request.url);
  if (url.pathname === `${API}/admin` || url.pathname.startsWith(`${API}/admin/`)) return admin(request, env, url, fetchImpl, now);
  if (url.pathname !== API) return json({ error: 'not found' }, 404);

  if (request.method === 'GET') {
    const page = url.searchParams.get('page');
    if (!validPage(page)) return json({ error: 'bad page' }, 400);
    const { results } = await env.DB.prepare("SELECT id, name, body, created_at FROM comments WHERE page = ? AND status = 'approved' ORDER BY created_at LIMIT 500").bind(page).all();
    return json({ comments: results });
  }
  if (request.method !== 'POST') return json({ error: 'method not allowed' }, 405);

  const { body, refusal } = await readJson(request, env);
  if (refusal) return refusal;
  if (body?.website) return json({ ok: true }, 201); // hidden field: only bots fill it in. Say yes, save nothing.
  const { comment, error } = validate(body);
  if (error) return json({ error }, 400);
  if (!env.TURNSTILE_SECRET || !env.HASH_KEY) return json({ error: 'Comments are closed right now.' }, 503);
  const ip = request.headers.get('cf-connecting-ip') || '';
  if (await overLimit(await hashIp(ip, env), env, now)) return json({ error: 'You have sent several comments. Please try again in an hour.' }, 429);
  if (!(await isHuman(body.token, ip, env, fetchImpl))) return json({ error: "The human check didn't go through. Please try it again." }, 403);

  await env.DB.prepare('INSERT INTO comments (id, page, name, email, body, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), comment.page, comment.name, comment.email, comment.body, new Date(now).toISOString()).run();
  waitUntil(notify(env, fetchImpl, comment.page).catch(() => {}));
  return json({ ok: true }, 201);
}

async function admin(request, env, url, fetchImpl, now) {
  const who = await moderator(request, env, fetchImpl, now);
  if (!who) return json({ error: 'Moderators only. Sign in with a moderator email.' }, 403);
  const route = url.pathname.slice(`${API}/admin`.length);

  if ((route === '' || route === '/') && request.method === 'GET') {
    const nonce = crypto.randomUUID();
    return new Response(ADMIN_HTML.replaceAll('NONCE', nonce), { headers: {
      'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
      'content-security-policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
    } });
  }
  if (route === '/list' && request.method === 'GET') {
    const status = url.searchParams.get('status') || 'pending';
    if (!STATUSES.includes(status)) return json({ error: 'bad status' }, 400);
    const { results } = await env.DB.prepare(`SELECT id, page, name, email, body, status, created_at, decided_by FROM comments WHERE status = ? ORDER BY created_at ${status === 'pending' ? 'ASC' : 'DESC'} LIMIT 200`).bind(status).all();
    return json({ comments: results, moderator: who });
  }
  if (route === '/decide' && request.method === 'POST') {
    const { body, refusal } = await readJson(request, env);
    if (refusal) return refusal;
    const { id, action } = body || {};
    if (typeof id !== 'string' || !['approve', 'reject', 'delete'].includes(action)) return json({ error: 'bad request' }, 400);
    const done = action === 'delete'
      ? await env.DB.prepare('DELETE FROM comments WHERE id = ?').bind(id).run()
      : await env.DB.prepare('UPDATE comments SET status = ?, decided_at = ?, decided_by = ? WHERE id = ?')
        .bind(action === 'approve' ? 'approved' : 'rejected', new Date(now).toISOString(), who, id).run();
    return done.meta.changes ? json({ ok: true }) : json({ error: 'That comment is gone.' }, 404);
  }
  return json({ error: 'not found' }, 404);
}

export default {
  fetch: (request, env, ctx) => handle(request, env, { waitUntil: (p) => ctx.waitUntil(p) })
    .catch(() => json({ error: 'Something went wrong. Please try again.' }, 500)),
};
