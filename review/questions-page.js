// KCBS review site: fills the Questions page (/questions/) with the answers given so far.
// Answers are Feedback comments that start "Q<n>: " on the question's page. Review build only.
// Comment text is always set with textContent.
(() => {
  const items = [...document.querySelectorAll('[data-thread][data-q]')];
  const threads = [...new Set(items.map((li) => li.dataset.thread))];
  const status = document.querySelector('.kq-status');
  const when = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }); };

  async function fill(thread) {
    const r = await fetch(`/_review/api/comments?thread=${encodeURIComponent(thread)}`, { credentials: 'same-origin', headers: { accept: 'application/json' } });
    if (!r.ok || !(r.headers.get('content-type') || '').includes('application/json')) throw new Error(String(r.status));
    const comments = (await r.json()).comments || [];
    for (const li of items.filter((x) => x.dataset.thread === thread)) {
      const ul = li.querySelector('.kq-answers');
      ul.replaceChildren();
      const mine = comments.filter((c) => new RegExp(`^\\s*Q${li.dataset.q}\\s*:`, 'i').test(c.text || ''));
      if (!mine.length) { const n = document.createElement('li'); n.textContent = 'No answers yet.'; ul.append(n); }
      for (const c of mine) {
        const n = document.createElement('li');
        n.style.margin = '4px 0';
        const who = document.createElement('strong');
        who.textContent = `${c.email} · ${when(c.createdAt)}: `;
        n.append(who, document.createTextNode(c.text.replace(/^\s*Q\d+\s*:\s*/i, '')));
        ul.append(n);
      }
    }
  }
  Promise.all(threads.map(fill)).catch(() => {
    if (status) status.textContent = 'Answers show only on marketing.thejudgetool.com, after signing in.';
  });
})();
