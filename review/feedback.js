// KCBS review site: Feedback tab (comments + pins). Review build only: copied to
// dist/_review/ by scripts/copy-review-assets.mjs and loaded by Layout.astro when REVIEW.
// Talks to the kcbs-review Worker at /_review/api (same origin, behind Cloudflare Access).
// Rules: no alert/confirm/prompt; comment text is always set with textContent.
(() => {
  if (window.__kcbsFeedback) return;
  window.__kcbsFeedback = true;

  const API = '/_review/api';
  const OPEN_KEY = 'kcbs-feedback-open';
  const PHONE_MAX = 860; // matches the site's mobile breakpoint in global.css

  // One comment list per page; pins remember the layout they were placed on.
  const threadFor = (path) => {
    let p = decodeURIComponent(path).toLowerCase().replace(/index\.html$/, '');
    if (!p.endsWith('/')) p += '/';
    return p.replace(/\/{2,}/g, '/');
  };
  const layoutNow = () => (window.innerWidth <= PHONE_MAX ? 'phone' : 'desktop');
  window.__kcbsThreadFor = threadFor; // exposed for tests

  const thread = threadFor(location.pathname);
  let comments = [];
  let state = 'loading'; // loading | ready | unavailable
  let placing = false;
  let questions = []; // questions for reviewers on this page, from /_review/questions.json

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
    return isNaN(d) ? '' : d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  };

  // ---- Elements ----------------------------------------------------------------------
  const root = el('div', { class: 'kfb', 'data-review': 'feedback' });
  const tab = el('button', { class: 'kfb-tab', type: 'button', 'aria-expanded': 'false', 'aria-controls': 'kfb-panel' });
  const panel = el('aside', { class: 'kfb-panel', id: 'kfb-panel', 'aria-label': 'Feedback on this page', hidden: '' });
  const status = el('p', { class: 'kfb-status', role: 'status' });
  const list = el('ol', { class: 'kfb-list', 'aria-label': 'Comments, newest first' });
  const textarea = el('textarea', { id: 'kfb-text', rows: '3', maxlength: '2000' });
  const addBtn = el('button', { type: 'submit', class: 'kfb-btn kfb-primary', text: 'Add comment' });
  const pinBtn = el('button', { type: 'button', class: 'kfb-btn', text: 'Pin on page' });
  const formMsg = el('p', { class: 'kfb-msg', 'aria-live': 'polite' });
  const form = el('form', { class: 'kfb-form' },
    el('label', { for: 'kfb-text', text: 'Comment on this page' }), textarea,
    el('div', { class: 'kfb-row' }, addBtn, pinBtn), formMsg);
  const closeBtn = el('button', { type: 'button', class: 'kfb-close', 'aria-label': 'Close feedback', text: '×' });
  const qBox = el('section', { class: 'kfb-qs', 'aria-label': 'Questions for you', hidden: '' });
  panel.append(el('div', { class: 'kfb-head' }, el('span', { class: 'kfb-title', text: 'Feedback' }), closeBtn), status, qBox, form, list);

  const layer = el('div', { class: 'kfb-layer', 'aria-hidden': 'false' });
  const hint = el('div', { class: 'kfb-hint', role: 'status', hidden: '' });
  root.append(tab, panel, hint);
  document.body.append(layer, root);

  // ---- Rendering ---------------------------------------------------------------------
  const pins = () => comments.filter((c) => typeof c.xPercent === 'number');

  function render() {
    const qs = questions.length ? ` · ${questions.length} question${questions.length > 1 ? 's' : ''}` : '';
    tab.textContent = (state === 'ready' ? `Feedback (${comments.length})` : 'Feedback') + qs;
    const open = !panel.hidden;
    tab.setAttribute('aria-expanded', String(open));
    list.replaceChildren();
    if (state === 'loading') status.textContent = 'Loading comments…';
    else if (state === 'unavailable') status.textContent = 'Comments work only on marketing.thejudgetool.com, after signing in.';
    else {
      const away = pins().filter((c) => c.layout !== layoutNow()).length;
      const other = layoutNow() === 'phone' ? 'desktop' : 'phone';
      status.textContent = comments.length ? (away ? `${away} pin${away > 1 ? 's' : ''} placed on ${other}: open this page on ${other} to see ${away > 1 ? 'them' : 'it'}.` : '') : 'No comments yet.';
    }
    form.hidden = state !== 'ready';
    const pinNo = new Map(pins().slice().reverse().map((c, i) => [c.id, i + 1]));
    for (const c of comments) {
      const meta = el('span', { class: 'kfb-meta', text: `${c.email || 'unknown'} · ${when(c.createdAt)}` });
      const item = el('li', { class: 'kfb-item' }, meta, el('p', { class: 'kfb-text', text: c.text }));
      if (pinNo.has(c.id)) {
        const label = c.layout === layoutNow() ? `Pin ${pinNo.get(c.id)}` : `Pin ${pinNo.get(c.id)} (${c.layout})`;
        item.prepend(el('span', { class: 'kfb-pinlabel', text: label }));
      }
      list.append(item);
    }
    drawPins(pinNo);
  }

  function drawPins(pinNo) {
    layer.style.height = '0';
    layer.style.height = `${document.documentElement.scrollHeight}px`;
    const keep = [...layer.querySelectorAll('.kfb-pop, .kfb-pin-new')]; // an open popup survives a redraw
    layer.replaceChildren(...keep);
    for (const c of pins()) {
      if (c.layout !== layoutNow()) continue;
      const b = el('button', { type: 'button', class: 'kfb-pin', 'aria-label': `Pin ${pinNo.get(c.id)}: comment by ${c.email}`, text: String(pinNo.get(c.id)) });
      b.style.left = `${c.xPercent}%`;
      b.style.top = `${c.yPercent}%`;
      b.addEventListener('click', (e) => { e.stopPropagation(); showPopup(c, b); });
      layer.append(b);
    }
  }

  let popup = null;
  // While a pin is being placed or written, the panel steps aside so the page is visible
  // (on a phone the panel covers the whole screen).
  const away = (on) => root.classList.toggle('kfb-away', on);
  const closePopup = () => { popup?.remove(); popup = null; away(placing); };
  function placePopup(node, xPct, yPct) {
    layer.append(node);
    node.style.left = `min(${xPct}%, calc(100% - 300px))`;
    node.style.top = `calc(${yPct}% + 18px)`;
  }
  function showPopup(c, anchor) {
    closePopup();
    popup = el('div', { class: 'kfb-pop', role: 'dialog', 'aria-label': 'Pinned comment' },
      el('span', { class: 'kfb-meta', text: `${c.email} · ${when(c.createdAt)}` }),
      el('p', { class: 'kfb-text', text: c.text }),
      el('button', { type: 'button', class: 'kfb-btn', text: 'Close', onclick: closePopup }));
    placePopup(popup, c.xPercent, c.yPercent);
    popup.querySelector('button').focus();
    anchor.blur();
  }

  // ---- Data --------------------------------------------------------------------------
  async function load() {
    try {
      const r = await fetch(`${API}/comments?thread=${encodeURIComponent(thread)}`, { credentials: 'same-origin', headers: { accept: 'application/json' } });
      if (!r.ok || !(r.headers.get('content-type') || '').includes('application/json')) throw new Error(String(r.status));
      comments = (await r.json()).comments || [];
      state = 'ready';
    } catch { state = 'unavailable'; }
    render();
  }

  async function post(body) {
    const r = await fetch(`${API}/comments`, {
      method: 'POST', credentials: 'same-origin',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ thread, ...body }),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || `Error ${r.status}`);
    comments = [data.comment, ...comments];
    render();
    return data.comment;
  }

  // ---- Questions for reviewers --------------------------------------------------------
  // Answers are ordinary comments that start with "Q<n>: ", so they need nothing new in the Worker.
  function renderQuestions() {
    qBox.replaceChildren();
    qBox.hidden = !questions.length;
    if (!questions.length) return;
    qBox.append(el('p', { class: 'kfb-qs-title', text: 'Questions for you' }));
    const ol = el('ol', { class: 'kfb-qlist' });
    questions.forEach((q, i) => {
      const answer = el('button', { type: 'button', class: 'kfb-btn kfb-qbtn', text: `Answer Q${i + 1}` });
      answer.addEventListener('click', () => {
        textarea.value = `Q${i + 1}: `;
        textarea.focus();
        textarea.setSelectionRange(textarea.value.length, textarea.value.length);
      });
      ol.append(el('li', { class: 'kfb-q' }, el('p', { class: 'kfb-qtext', text: q }), answer));
    });
    qBox.append(ol);
  }
  async function loadQuestions() {
    try {
      const r = await fetch('/_review/questions.json', { headers: { accept: 'application/json' } });
      if (!r.ok) return;
      const all = await r.json();
      const qs = all && Array.isArray(all[thread]) ? all[thread] : [];
      questions = qs.filter((q) => typeof q === 'string' && q.trim());
    } catch { questions = []; }
    renderQuestions();
    render();
  }

  // ---- Panel -------------------------------------------------------------------------
  function setOpen(open) {
    panel.hidden = !open;
    try { localStorage.setItem(OPEN_KEY, open ? '1' : '0'); } catch {}
    render();
    if (open) window.dispatchEvent(new CustomEvent('kcbs-panel-open', { detail: 'feedback' }));
    if (open && state === 'ready') textarea.focus();
  }
  // One panel at a time: the Review tab's panel opening closes this one.
  window.addEventListener('kcbs-panel-open', (e) => { if (e.detail !== 'feedback' && !panel.hidden) setOpen(false); });
  tab.addEventListener('click', () => setOpen(panel.hidden));
  closeBtn.addEventListener('click', () => { setOpen(false); tab.focus(); });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = textarea.value.trim();
    if (!text) { formMsg.textContent = 'Type a comment first.'; return; }
    addBtn.disabled = true; formMsg.textContent = 'Saving…';
    try { await post({ text }); textarea.value = ''; formMsg.textContent = 'Saved.'; }
    catch (err) { formMsg.textContent = `Not saved: ${err.message}`; }
    finally { addBtn.disabled = false; }
  });

  // ---- Pin placement -----------------------------------------------------------------
  function startPlacing() {
    placing = true;
    closePopup();
    away(true);
    document.documentElement.classList.add('kfb-placing');
    hint.hidden = false;
    hint.textContent = 'Click the spot you want to comment on. Press Esc to cancel.';
  }
  function stopPlacing() {
    placing = false;
    document.documentElement.classList.remove('kfb-placing');
    hint.hidden = true;
    away(false);
  }
  pinBtn.addEventListener('click', (e) => { e.stopPropagation(); startPlacing(); });

  // Capture phase, so a click on a real link places a pin instead of navigating.
  document.addEventListener('click', (e) => {
    if (!placing) return;
    if (root.contains(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
    stopPlacing();
    const doc = document.documentElement;
    const x = Math.min(100, Math.max(0, (e.pageX / doc.scrollWidth) * 100));
    const y = Math.min(100, Math.max(0, (e.pageY / doc.scrollHeight) * 100));
    openComposer(x, y);
  }, true);

  function openComposer(x, y) {
    closePopup();
    away(true);
    const layout = layoutNow();
    const ta = el('textarea', { id: 'kfb-pin-text', rows: '3', maxlength: '2000' });
    const msg = el('p', { class: 'kfb-msg', 'aria-live': 'polite' });
    const save = el('button', { type: 'submit', class: 'kfb-btn kfb-primary', text: 'Save pin' });
    const marker = el('span', { class: 'kfb-pin kfb-pin-new', 'aria-hidden': 'true', text: '+' });
    marker.style.left = `${x}%`; marker.style.top = `${y}%`;
    layer.append(marker);
    const cancel = () => { closePopup(); marker.remove(); };
    popup = el('form', { class: 'kfb-pop', role: 'dialog', 'aria-label': 'New pinned comment' },
      el('label', { for: 'kfb-pin-text', text: 'Comment on this spot' }), ta,
      el('div', { class: 'kfb-row' }, save, el('button', { type: 'button', class: 'kfb-btn', text: 'Cancel', onclick: cancel })), msg);
    popup.addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = ta.value.trim();
      if (!text) { msg.textContent = 'Type a comment first.'; return; }
      save.disabled = true; msg.textContent = 'Saving…';
      try { await post({ text, xPercent: x, yPercent: y, layout }); marker.remove(); closePopup(); }
      catch (err) { msg.textContent = `Not saved: ${err.message}`; save.disabled = false; }
    });
    placePopup(popup, x, y);
    ta.focus();
  }

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (placing) stopPlacing();
    else if (popup) { closePopup(); layer.querySelector('.kfb-pin-new')?.remove(); }
  });

  // Page height changes as images load or the window resizes: keep pins in place.
  let raf = 0;
  const redraw = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(render); };
  window.addEventListener('resize', redraw);
  window.addEventListener('load', redraw);
  if ('ResizeObserver' in window) new ResizeObserver(redraw).observe(document.body);

  let startOpen = false;
  try { startOpen = localStorage.getItem(OPEN_KEY) === '1'; } catch {}
  panel.hidden = !startOpen;
  render();
  load();
  loadQuestions();
})();
