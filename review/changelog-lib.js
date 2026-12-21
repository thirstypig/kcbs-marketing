// KCBS review site: rules for the change log (review/changelog.json), shown at /changes/.
// Pure functions, used by the review build (file check) and the unit tests.
//
// Entry: { date: "YYYY-MM-DD" (Kansas City date), title, details?, pages?: ["/path/"],
//          from?: { thread: "/path/", comment: "<comment id>" }, prs?: [number] }
// `from` names the reviewer comment that led to the change (its page and id). The page says only
// "From a reviewer's comment on <page>": the repo is public, so never store who wrote it.

const PATH_RE = /^\/(?:[a-z0-9-]{1,80}\/){0,6}$/; // page paths, as the Worker accepts them
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (d) => { if (typeof d !== 'string' || !DATE_RE.test(d)) return false; const t = new Date(`${d}T12:00:00Z`); return !isNaN(t) && t.toISOString().startsWith(d); };

export function checkChangelog(entries) {
  if (!Array.isArray(entries)) return ['the change log must be a list'];
  const errs = [];
  entries.forEach((x, i) => {
    const where = `entry ${i + 1}`;
    if (!x || typeof x !== 'object') { errs.push(`${where}: not an object`); return; }
    if (!validDate(x.date)) errs.push(`${where}: date must be YYYY-MM-DD`);
    if (typeof x.title !== 'string' || !x.title.trim()) errs.push(`${where}: title is empty`);
    if (x.details !== undefined && (typeof x.details !== 'string' || !x.details.trim())) errs.push(`${where}: details must be text`);
    if (x.pages !== undefined && !(Array.isArray(x.pages) && x.pages.every((p) => typeof p === 'string' && PATH_RE.test(p)))) errs.push(`${where}: pages must be paths like "/judge/"`);
    if (x.from !== undefined && !(x.from && typeof x.from.thread === 'string' && PATH_RE.test(x.from.thread) && typeof x.from.comment === 'string' && x.from.comment.trim())) errs.push(`${where}: from needs a page path and a comment id`);
    if (x.prs !== undefined && !(Array.isArray(x.prs) && x.prs.every((n) => Number.isInteger(n) && n > 0))) errs.push(`${where}: prs must be pull request numbers`);
  });
  return errs;
}

// Groups by date, newest date first; entries keep their file order within a date.
export function byDate(entries) {
  const groups = new Map();
  for (const x of entries) { if (!groups.has(x.date)) groups.set(x.date, []); groups.get(x.date).push(x); }
  return [...groups].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([date, list]) => ({ date, entries: list }));
}
