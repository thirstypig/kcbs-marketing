// Review site, /questions/: lists the signed-in reviewer's own questions. They come from Nodding
// (window.nodding), whose server sends only the ones meant for that person. Nothing is stored here.
// The buttons open Nodding's own Questions page (?nodding=questions), where all of them are answered together.
// Text from Nodding goes in with textContent, never innerHTML.
(() => {
  const status = document.getElementById('kq-status');
  const signin = document.getElementById('kq-signin');
  const list = document.getElementById('kq-list');
  let run = 0; // a slow reply must not redraw the list after a sign-out

  const el = (tag, text, style) => {
    const n = document.createElement(tag);
    if (text) n.textContent = text;
    if (style) n.style.cssText = style;
    return n;
  };
  const longDate = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  const pageName = (p) => (p === '/' ? 'Home' : p.replace(/^\/|\/$/g, '').split('/').map((w) => w[0].toUpperCase() + w.slice(1).replace(/-/g, ' ')).join(' / '));
  // Only a path on this site can become a link.
  const safePath = (p) => (typeof p === 'string' && /^\/(?:[a-z0-9-]+\/)*$/.test(p) ? p : '/');

  function show(message, askSignIn = false) {
    list.replaceChildren();
    status.textContent = message;
    status.hidden = !message;
    signin.hidden = !askSignIn;
  }

  function section(path, questions, email) {
    const box = el('section', '', 'border-top:1px solid #e3e5ea;padding:18px 0;');
    box.dataset.questionsFor = path;
    const button = () => {
      const p = el('p', '', 'margin:0 0 18px;'), a = el('a', 'Answer these questions');
      a.className = 'btn btn-navy';
      a.href = `${path}?nodding=questions&nodding-at=${encodeURIComponent(path)}`;
      p.append(a);
      return p;
    };
    const ol = el('ol', '', 'padding-left:22px;');
    for (const q of questions) {
      const li = el('li', '', 'margin-bottom:22px;');
      li.append(el('strong', q.text));
      if (q.why) li.append(el('p', `Why we ask: ${q.why}`, 'font-size:16px;margin:4px 0 0;'));
      const answered = (q.answers ?? []).some((a) => a.author?.email?.toLowerCase() === email);
      const facts = [answered ? 'You answered this' : 'Waiting for your answer'];
      if (q.round?.due_on) facts.push(`Due ${longDate(q.round.due_on)}`);
      if (q.asked_on) facts.push(`Asked ${longDate(q.asked_on)}`);
      li.append(el('p', facts.join(' · '), 'font-size:14px;color:var(--grey);margin:4px 0 0;'));
      ol.append(li);
    }
    box.append(el('h2', pageName(path), 'margin-bottom:12px;'), button(), ol);
    if (questions.length > 3) box.append(button()); // again at the end of a long list
    return box;
  }

  async function load() {
    const mine = ++run;
    if (!window.nodding.signedIn()) return show('Sign in to see the questions meant for you.', true);
    try {
      const [me, questions] = await Promise.all([window.nodding.me(), window.nodding.questions()]);
      if (mine !== run) return;
      if (!questions.length) return show('No questions for you right now. You can still comment on any page and review it.');
      const byPage = new Map();
      for (const q of questions) {
        const path = safePath(q.page);
        byPage.set(path, [...(byPage.get(path) ?? []), q]);
      }
      show('');
      list.append(...[...byPage].map(([path, qs]) => section(path, qs, me.email.toLowerCase())));
    } catch (e) {
      if (mine !== run) return;
      if (e?.status === 401) return show('Sign in to see the questions meant for you.', true);
      show("Your questions didn't load. Please refresh the page.");
    }
  }

  signin.querySelector('button').addEventListener('click', () => window.nodding?.signIn());
  document.addEventListener('nodding:ready', load);
  document.addEventListener('nodding:changed', load);
  document.addEventListener('nodding:signedout', () => { run++; show('Sign in to see the questions meant for you.', true); });
  if (window.nodding) load();
  else setTimeout(() => { if (!window.nodding) show("The review tool didn't load. Please refresh the page."); }, 10_000);
})();
