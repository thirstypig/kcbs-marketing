// KCBS review site: rules for reviewer questions (review/questions.json) and their answers.
// Pure functions, no DOM: used by the review build (file check), the Feedback panel and the
// Questions page (via /_review/questions-lib.js), and the unit tests.
//
// File format: { "<page path>": [ { id, text, choices: [ { id, label, suggested? } ] } ] }
// Ids are permanent: answers are stored against them. Rewording keeps the id; a question or
// choice that now MEANS something else gets a new id, so old answers aren't counted toward it.

export const ID_RE = /^[a-z0-9-]{1,40}$/;
const THREAD_RE = /^\/(?:[a-z0-9-]{1,80}\/){0,6}$/; // page paths, as the Worker accepts them
export const OTHER = Object.freeze({ id: 'other', label: 'Something else (say in the comment)' });

// Every problem in the file, as messages. Empty means valid.
const validDate = (d) => {
  if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const t = new Date(`${d}T12:00:00Z`);
  return !isNaN(t) && t.toISOString().startsWith(d);
};

export function checkQuestions(data) {
  const errs = [];
  if (!data || typeof data !== 'object' || Array.isArray(data)) return ['the file must be an object of page paths'];
  const seen = new Set();
  for (const [page, list] of Object.entries(data)) {
    if (!THREAD_RE.test(page)) errs.push(`"${page}": page path must start and end with "/", lowercase`);
    if (!Array.isArray(list)) { errs.push(`${page}: must be a list of questions`); continue; }
    list.forEach((q, i) => {
      const where = `${page} question ${i + 1}`;
      if (!q || typeof q !== 'object') { errs.push(`${where}: not an object`); return; }
      if (typeof q.id !== 'string' || !ID_RE.test(q.id)) errs.push(`${where}: id must be lowercase letters, digits, hyphens`);
      else if (seen.has(q.id)) errs.push(`${where}: duplicate id "${q.id}"`);
      else seen.add(q.id);
      if (typeof q.text !== 'string' || !q.text.trim()) errs.push(`${where}: text is empty`);
      if (!validDate(q.asked)) errs.push(`${where}: asked must be the date asked, YYYY-MM-DD`);
      if (typeof q.why !== 'string' || !q.why.trim()) errs.push(`${where}: why is empty (say why we ask)`);
      const choices = Array.isArray(q.choices) ? q.choices : [];
      if (choices.length < 2 || choices.length > 4) errs.push(`${where}: needs 2 to 4 choices`);
      const ids = new Set();
      for (const c of choices) {
        if (!c || typeof c.id !== 'string' || !ID_RE.test(c.id)) { errs.push(`${where}: bad choice id`); continue; }
        if (c.id === OTHER.id) errs.push(`${where}: choice id "other" is added automatically`);
        if (ids.has(c.id)) errs.push(`${where}: duplicate choice id "${c.id}"`);
        ids.add(c.id);
        if (typeof c.label !== 'string' || !c.label.trim()) errs.push(`${where}: choice "${c.id}" has no label`);
        if (c.suggested !== undefined && c.suggested !== true) errs.push(`${where}: choice "${c.id}": suggested must be true or left out`);
      }
      if (choices.filter((c) => c && c.suggested === true).length > 1) errs.push(`${where}: at most one suggested choice`);
    });
  }
  return errs;
}

// The page's questions, each with "Something else" as its last choice. Never changes `data`.
export function questionsFor(data, thread) {
  const list = data && Array.isArray(data[thread]) ? data[thread] : [];
  return list.map((q) => ({ ...q, choices: [...q.choices, OTHER] }));
}

const newestFirst = (a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0);

// One question's answers: each person's newest answer counts; older ones are history.
export function tally(question, answers) {
  const mine = answers.filter((a) => a && a.question === question.id).sort(newestFirst);
  const known = new Set(question.choices.map((c) => c.id));
  const current = [], earlier = [], orphaned = [], latestSeen = new Set(), counts = {};
  for (const a of mine) {
    if (latestSeen.has(a.email)) { earlier.push(a); continue; } // history, whatever their latest points to
    latestSeen.add(a.email);
    if (known.has(a.choice)) { current.push(a); counts[a.choice] = (counts[a.choice] || 0) + 1; }
    else orphaned.push(a);
  }
  return { current, counts, earlier, orphaned };
}

// Answers to question ids that are no longer on this page.
export function orphanedQuestions(questions, answers) {
  const ids = new Set(questions.map((q) => q.id));
  return answers.filter((a) => a && !ids.has(a.question)).sort(newestFirst);
}
