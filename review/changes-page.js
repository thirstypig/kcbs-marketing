// KCBS review site: /changes/ page. Fills in who wrote the reviewer comment that led to a change.
// The change log (review/changelog.json) stores only the page and comment id, because the repo is
// public; the email comes from the Worker, behind sign-in. Anything missing keeps the generic line.
const API = '/_review/api';
// Kansas City dates, like the rest of the change log, wherever the reader is.
const day = (iso) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/Chicago' });

async function commentsFor(thread) {
  try {
    const r = await fetch(`${API}/comments?thread=${encodeURIComponent(thread)}`, { credentials: 'same-origin' });
    if (!r.ok || !(r.headers.get('content-type') || '').includes('application/json')) return [];
    const list = (await r.json())?.comments;
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}

const credits = [...document.querySelectorAll('.kch-from[data-thread][data-comment]')];
const threads = [...new Set(credits.map((p) => p.dataset.thread))];
const lists = new Map(await Promise.all(threads.map(async (t) => [t, await commentsFor(t)])));
for (const p of credits) {
  const c = (lists.get(p.dataset.thread) || []).find((x) => x && x.id === p.dataset.comment);
  if (c && typeof c.email === 'string' && c.email && c.createdAt) p.textContent = `From ${c.email}'s comment, ${day(c.createdAt)}`;
}
