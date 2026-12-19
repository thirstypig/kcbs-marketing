// KCBS review site: multiple-choice answers to reviewer questions. Review build only.
// Used by the Feedback panel (feedback.js) and the Questions page (questions-page.js), so both
// show the same answers. Answers are stored by the kcbs-review Worker (/_review/api/answers);
// who answered comes from the Access sign-in, never from this page.
// Rules: no alert/confirm/prompt; all user text is set with textContent.
import { tally, orphanedQuestions } from '/_review/questions-lib.js';

const API = '/_review/api';
export const UNAVAILABLE = 'Answers work only on marketing.thejudgetool.com, after signing in.';

const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false) continue;
    if (k === 'text') n.textContent = v;
    else if (k === 'class') n.className = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (v === true) n.setAttribute(k, '');
    else n.setAttribute(k, v);
  }
  n.append(...kids.filter(Boolean));
  return n;
};
// "2026-12-18" -> "December 18, 2026" (a calendar date, so no time zone shift).
const askedOn = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const when = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }); };

async function getJson(path) {
  const r = await fetch(`${API}${path}`, { credentials: 'same-origin', headers: { accept: 'application/json' } });
  if (!r.ok || !(r.headers.get('content-type') || '').includes('application/json')) throw new Error(String(r.status));
  return r.json();
}

// Renders `questions` (from questionsFor) into `container`, with everyone's answers for `thread`.
export async function mountQuestions(container, { thread, questions }) {
  let me = null;
  let answers = [];
  let available = true;
  try {
    const [who, list] = await Promise.all([getJson('/me'), getJson(`/answers?thread=${encodeURIComponent(thread)}`)]);
    me = who.email || null;
    answers = Array.isArray(list.answers) ? list.answers : [];
  } catch { available = false; }

  const labelOf = (q, id) => q.choices.find((c) => c.id === id)?.label || id;
  const row = (q, a) => {
    const li = el('li', { class: 'kqa-row' }, el('strong', { text: `${a.email}${a.email === me ? ' (you)' : ''}` }));
    li.append(document.createTextNode(` · ${q ? labelOf(q, a.choice) : a.choice}`));
    if (a.comment) li.append(document.createTextNode(` · "${a.comment}"`));
    li.append(document.createTextNode(` · ${when(a.createdAt)}`));
    return li;
  };
  const list = (name, items) => el('ul', { class: 'kqa-list', 'aria-label': name }, ...items);

  function renderQuestion(q, fs) {
    const t = tally(q, answers);
    const mine = t.current.find((a) => a.email === me);
    const idBase = `kqa-${q.id}`;
    const msg = el('p', { class: 'kqa-msg', role: 'status' });
    const choices = q.choices.map((c) => {
      const input = el('input', { type: 'radio', name: idBase, value: c.id, disabled: !available, checked: mine?.choice === c.id });
      return el('label', { class: 'kqa-choice' }, input, el('span', { text: c.label }), c.suggested ? el('span', { class: 'kqa-sugg', text: 'Suggested' }) : null);
    });
    const comment = el('textarea', { id: `${idBase}-comment`, rows: '2', maxlength: '2000', disabled: !available });
    comment.value = mine?.comment || '';
    const save = el('button', { type: 'button', class: 'kfb-btn kqa-save', text: 'Save answer', disabled: !available });
    save.addEventListener('click', async () => {
      const picked = fs.querySelector(`input[name="${idBase}"]:checked`);
      if (!picked) { msg.textContent = 'Pick an answer first.'; return; }
      const text = comment.value.trim();
      if (picked.value === 'other' && !text) { msg.textContent = 'Say what in the comment.'; comment.focus(); return; }
      if (mine && mine.choice === picked.value && (mine.comment || '') === text) { msg.textContent = 'Already saved.'; return; }
      save.disabled = true;
      msg.textContent = 'Saving…';
      try {
        const r = await fetch(`${API}/answers`, {
          method: 'POST', credentials: 'same-origin',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify({ thread, question: q.id, choice: picked.value, ...(text ? { comment: text } : {}) }),
        });
        const data = (r.headers.get('content-type') || '').includes('application/json') ? await r.json() : {};
        if (!r.ok || !data.answer) throw new Error(data.error || `Error ${r.status}`);
        // KV listings can lag a minute: show the saved answer now instead of fetching again.
        answers = [data.answer, ...answers];
        renderQuestion(q, fs);
        fs.querySelector('.kqa-msg').textContent = 'Saved.';
        fs.querySelector('.kqa-save').focus(); // the old button is gone; keep keyboard users in place
      } catch (e) {
        // Keep the pick and the typed comment so nothing is lost.
        msg.textContent = `Not saved: ${e.message}`;
        save.disabled = false;
      }
    });

    const counts = q.choices.filter((c) => t.counts[c.id]).map((c) => `${c.label}: ${t.counts[c.id]}`).join(' · ');
    // filter(Boolean): replaceChildren would print a null as the text "null".
    fs.replaceChildren(...[
      el('legend', { class: 'kqa-text', text: q.text }),
      q.asked ? el('p', { class: 'kqa-asked', text: `Asked ${askedOn(q.asked)}` }) : null,
      q.why ? el('p', { class: 'kqa-why', text: `Why we ask: ${q.why}` }) : null,
      el('div', { class: 'kqa-choices' }, ...choices),
      el('label', { class: 'kqa-clabel', for: comment.id, text: 'Comment (optional)' }), comment,
      el('div', { class: 'kqa-actions' }, save, msg),
      el('p', { class: 'kqa-counts', text: available ? counts || 'No answers yet.' : '' }),
      t.current.length ? list('Answers', t.current.map((a) => row(q, a))) : null,
      t.earlier.length ? el('p', { class: 'kqa-sub', text: 'Earlier answers' }) : null,
      t.earlier.length ? list('Earlier answers', t.earlier.map((a) => row(q, a))) : null,
      t.orphaned.length ? el('p', { class: 'kqa-sub', text: 'Answers to an earlier version of this question' }) : null,
      t.orphaned.length ? list('Answers to an earlier version of this question', t.orphaned.map((a) => row(null, a))) : null,
    ].filter(Boolean));
  }

  container.replaceChildren();
  if (!available) container.append(el('p', { class: 'kqa-status', role: 'status', text: UNAVAILABLE }));
  for (const q of questions) {
    const fs = el('fieldset', { class: 'kqa-q' });
    container.append(fs);
    renderQuestion(q, fs);
  }
  const old = orphanedQuestions(questions, answers);
  if (old.length) {
    container.append(el('p', { class: 'kqa-sub', text: 'Answers to earlier questions' }),
      list('Answers to earlier questions', old.map((a) => { const li = row(null, a); li.prepend(document.createTextNode(`${a.question}: `)); return li; })));
  }
}
