// KCBS review site: Review tab (page status, approvals, Preview). Review build only: copied to
// dist/_review/ by scripts/copy-review-assets.mjs and loaded by Layout.astro as a module.
// Talks to the kcbs-review Worker at /_review/api/status (same origin, behind Cloudflare Access).
// Status rules live in ./status.js. Rules: no alert/confirm/prompt; user text via textContent.
import { pageStatus } from './status.js';

if (!window.__kcbsReview) {
  window.__kcbsReview = true;

  const API = '/_review/api';
  const OPEN_KEY = 'kcbs-review-open';
  const PREVIEW_KEY = 'kcbs-preview';
  const html = document.documentElement;

  const threadFor = (path) => {
    let p = decodeURIComponent(path).toLowerCase().replace(/index\.html$/, '');
    if (!p.endsWith('/')) p += '/';
    return p.replace(/\/{2,}/g, '/');
  };
  const thread = threadFor(location.pathname);
  const metaContent = (name) => document.querySelector(`meta[name="${name}"]`)?.getAttribute('content') || null;
  const version = metaContent('kcbs-page-version');
  const approvable = metaContent('kcbs-approvable') === 'true' && !!version;

  let entries = [];
  let me = null; // { email, approver }
  let state = 'loading'; // loading | ready | unavailable
  let mode = null; // null | 'confirm' | 'changes'
  let busy = false;
  let message = '';
  let draft = ''; // the change-request note being typed: survives re-renders and failed saves

  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v);
    }
    for (const k of kids) if (k) n.append(k);
    return n;
  };
  const when = (iso) => {
    const d = new Date(iso);
    return isNaN(d) ? '' : d.toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  };
  const STATE_LABEL = { draft: 'Draft', ready: 'Ready for review', changes: 'Changes requested', approved: 'Approved', changed: 'Changed since approval' };
  const ACTION_LABEL = { ready: 'marked it ready for review', changes: 'requested changes', approve: 'approved it' };
  const short = (v) => (v ? v.slice(0, 7) : '');

  // ---- Preview ------------------------------------------------------------------------
  const setPreview = (on) => {
    html.classList.toggle('kcbs-preview', on);
    try { on ? sessionStorage.setItem(PREVIEW_KEY, '1') : sessionStorage.removeItem(PREVIEW_KEY); } catch {}
  };
  const showTools = el('button', { type: 'button', class: 'krv-show', text: 'Show review tools', onclick: () => setPreview(false) });
  let previewOn = false;
  try { previewOn = sessionStorage.getItem(PREVIEW_KEY) === '1'; } catch {}
  setPreview(previewOn);

  // ---- Elements -----------------------------------------------------------------------
  const root = el('div', { class: 'krv', 'data-review': 'review' });
  const tab = el('button', { type: 'button', class: 'krv-tab', 'aria-controls': 'krv-panel', 'aria-expanded': 'false', text: 'Review' });
  const panel = el('aside', { class: 'krv-panel', id: 'krv-panel', 'aria-label': 'Review this page', tabindex: '-1', hidden: '' });
  const closeBtn = el('button', { type: 'button', class: 'krv-close', 'aria-label': 'Close review', text: '×' });
  const body = el('div', { class: 'krv-body' });
  panel.append(el('div', { class: 'krv-head' }, el('span', { class: 'krv-title', text: 'Review' }), closeBtn), body);
  root.append(tab, panel);
  document.body.append(root, showTools);

  // Sit just under the Feedback tab, whatever its length. On a short screen, drop the status
  // from the label, then if needed move up, so the tab never runs off the bottom.
  let tabLabel = 'Review';
  const placeTab = () => {
    const fb = document.querySelector('.kfb-tab');
    const r = fb?.getBoundingClientRect();
    tab.textContent = tabLabel;
    tab.style.top = r && r.height ? `${Math.round(r.bottom + 8)}px` : '';
    const room = () => window.innerHeight - 8 - tab.getBoundingClientRect().bottom;
    if (room() < 0 || tab.getBoundingClientRect().width > 40) tab.textContent = 'Review';
    if (room() < 0) tab.style.top = `${Math.max(8, window.innerHeight - 8 - tab.getBoundingClientRect().height)}px`;
  };
  const fbTab = document.querySelector('.kfb-tab');
  if (fbTab && 'ResizeObserver' in window) new ResizeObserver(placeTab).observe(fbTab);
  window.addEventListener('resize', placeTab);
  placeTab();

  // ---- Rendering ----------------------------------------------------------------------
  function statusBlock(s) {
    const box = el('div', { class: `krv-state krv-state-${s.state}` },
      el('p', { class: 'krv-label', text: STATE_LABEL[s.state] }));
    const line = (t) => box.append(el('p', { class: 'krv-sub', text: t }));
    if (s.state === 'approved') line(`By ${s.approval.email}, ${when(s.approval.createdAt)} (version ${short(s.approval.version)}).`);
    if (s.state === 'changed') line(`${s.earlierApproval.email} approved an earlier version (${short(s.earlierApproval.version)}) on ${when(s.earlierApproval.createdAt)}. The page has changed since; it needs approving again.`);
    if ((s.state === 'ready' || s.state === 'changes') && s.latest) line(`${s.latest.email}, ${when(s.latest.createdAt)}.`);
    if (s.state === 'changes' && s.latest?.note) box.append(el('p', { class: 'krv-note', text: s.latest.note }));
    if (s.earlierApproval && s.state !== 'changed') line(`Approved earlier, for a previous version, by ${s.earlierApproval.email} on ${when(s.earlierApproval.createdAt)}.`);
    for (const f of s.flags) {
      box.append(el('div', { class: 'krv-flag' },
        el('p', { class: 'krv-flag-title', text: 'Changes requested since approval' }),
        el('p', { class: 'krv-sub', text: `${f.email}, ${when(f.createdAt)}` }),
        f.note ? el('p', { class: 'krv-note', text: f.note }) : null));
    }
    return box;
  }

  function actions(s) {
    const wrap = el('div', { class: 'krv-actions' });
    if (state !== 'ready') return wrap;
    if (mode === 'confirm') {
      wrap.append(el('p', { class: 'krv-sub', text: 'Approve this version of the page as OK for kcbs.us at launch? It publishes nothing. Your email and the time are recorded.' }),
        el('div', { class: 'krv-row' },
          el('button', { type: 'button', class: 'krv-btn krv-primary', text: 'Yes, approve', onclick: () => send({ action: 'approve' }) }),
          el('button', { type: 'button', class: 'krv-btn', text: 'Cancel', onclick: () => { mode = null; render(); } })));
      return wrap;
    }
    if (mode === 'changes') {
      const ta = el('textarea', { id: 'krv-note', rows: '3', maxlength: '2000' });
      ta.value = draft;
      ta.addEventListener('input', () => { draft = ta.value; });
      wrap.append(el('label', { for: 'krv-note', text: 'What needs to change?' }), ta,
        el('div', { class: 'krv-row' },
          el('button', { type: 'button', class: 'krv-btn krv-primary', text: 'Send request', onclick: () => {
            const note = ta.value.trim();
            if (!note) { message = 'Say what needs to change.'; render(); return; }
            send({ action: 'changes', note });
          } }),
          el('button', { type: 'button', class: 'krv-btn', text: 'Cancel', onclick: () => { mode = null; message = ''; draft = ''; render(); } })));
      queueMicrotask(() => ta.focus());
      return wrap;
    }
    const row = el('div', { class: 'krv-row' });
    // Approving again is how an approver clears a "changes requested since approval" flag.
    if (approvable && me?.approver && (s.state !== 'approved' || s.flags.length)) {
      row.append(el('button', { type: 'button', class: 'krv-btn krv-primary', text: s.state === 'approved' ? 'Approve again' : 'Approve this page', onclick: () => { mode = 'confirm'; render(); } }));
    }
    // An approval stands until the page changes, so "ready" would mean nothing on an approved page.
    if (s.state !== 'ready' && s.state !== 'approved') row.append(el('button', { type: 'button', class: 'krv-btn', text: 'Ready for review', onclick: () => send({ action: 'ready' }) }));
    row.append(el('button', { type: 'button', class: 'krv-btn', text: 'Request changes', onclick: () => { mode = 'changes'; message = ''; render(); } }));
    wrap.append(row);
    if (!approvable) wrap.append(el('p', { class: 'krv-sub', text: 'Only the English pages and guides can be approved here.' }));
    else if (me && !me.approver) wrap.append(el('p', { class: 'krv-sub', text: 'Only named approvers can approve.' }));
    return wrap;
  }

  function history() {
    if (!entries.length) return null;
    const ol = el('ol', { class: 'krv-history', 'aria-label': 'History, newest first' });
    for (const e of entries) {
      ol.append(el('li', {},
        el('span', { class: 'krv-sub', text: `${e.email} ${ACTION_LABEL[e.action] || e.action} · ${when(e.createdAt)}${e.version ? ` · version ${short(e.version)}` : ''}` }),
        e.note ? el('p', { class: 'krv-note', text: e.note }) : null));
    }
    return el('div', {}, el('p', { class: 'krv-h', text: 'History' }), ol);
  }

  function render() {
    const open = !panel.hidden;
    tab.setAttribute('aria-expanded', String(open));
    const s = pageStatus(entries, version);
    body.replaceChildren();
    if (state === 'loading') body.append(el('p', { class: 'krv-sub', text: 'Loading status…' }));
    else if (state === 'unavailable') body.append(el('p', { class: 'krv-sub', text: 'Status works only on marketing.thejudgetool.com, after signing in.' }));
    else body.append(statusBlock(s), actions(s));
    if (message) body.append(el('p', { class: 'krv-msg', role: 'status', text: message }));
    body.append(
      el('div', { class: 'krv-row krv-tools' },
        el('button', { type: 'button', class: 'krv-btn', text: 'Preview', onclick: () => setPreview(true) }),
        el('a', { class: 'krv-link', href: '/questions/', text: 'Questions for reviewers →' }),
        el('a', { class: 'krv-link', href: '/changes/', text: "What's changed →" })));
    if (state === 'ready') { const h = history(); if (h) body.append(h); }
    tabLabel = state === 'ready' ? `Review · ${STATE_LABEL[s.state]}` : 'Review';
    placeTab();
  }

  // ---- Data ---------------------------------------------------------------------------
  const getJson = async (path) => {
    const r = await fetch(`${API}${path}`, { credentials: 'same-origin', headers: { accept: 'application/json' } });
    if (!r.ok || !(r.headers.get('content-type') || '').includes('application/json')) throw new Error(String(r.status));
    return r.json();
  };
  async function load() {
    try {
      const [m, st] = await Promise.all([getJson('/me'), getJson(`/status?thread=${encodeURIComponent(thread)}`)]);
      me = m;
      entries = Array.isArray(st?.entries) ? st.entries : [];
      state = 'ready';
    } catch { state = 'unavailable'; }
    render();
  }
  let clearTimer = 0;
  function clearSoon() {
    clearTimeout(clearTimer);
    clearTimer = setTimeout(() => { if (message === 'Saved.') { message = ''; render(); } }, 4000);
  }
  async function send(body) {
    if (busy) return;
    busy = true; message = 'Saving…'; render();
    try {
      const r = await fetch(`${API}/status`, {
        method: 'POST', credentials: 'same-origin',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ thread, ...body, ...(version ? { version } : {}) }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || `Error ${r.status}`);
      // Show it now: KV listings can lag up to a minute behind a write.
      entries = [data.entry, ...entries];
      mode = null; message = 'Saved.'; draft = '';
      clearSoon();
    } catch (err) { message = `Not saved: ${err.message}`; }
    busy = false;
    render();
    // The clicked button was re-rendered away; keep keyboard users in the panel.
    if (!panel.hidden && !panel.contains(document.activeElement)) panel.focus();
  }

  // ---- Open / close -------------------------------------------------------------------
  const setOpen = (open, { focus = true } = {}) => {
    panel.hidden = !open;
    try { localStorage.setItem(OPEN_KEY, open ? '1' : '0'); } catch {}
    render();
    if (open) window.dispatchEvent(new CustomEvent('kcbs-panel-open', { detail: 'review' }));
    if (focus) (open ? closeBtn : tab).focus();
  };
  // One panel at a time: the Feedback panel opening closes this one.
  window.addEventListener('kcbs-panel-open', (e) => { if (e.detail !== 'review' && !panel.hidden) setOpen(false, { focus: false }); });
  tab.addEventListener('click', () => setOpen(panel.hidden));
  closeBtn.addEventListener('click', () => setOpen(false));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) setOpen(false); });

  let startOpen = false;
  try { startOpen = localStorage.getItem(OPEN_KEY) === '1'; } catch {}
  panel.hidden = !startOpen;
  // Both remembered as open (older visits): this one, opened last, wins.
  if (startOpen) window.dispatchEvent(new CustomEvent('kcbs-panel-open', { detail: 'review' }));
  render();
  load();
}
