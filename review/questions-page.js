// KCBS review site: the Questions page (/questions/). Every page's questions, answered with the
// same form as the Feedback panel (answers.js), so both places show the same answers.
// The page lists the question texts first; this replaces each list with the form. Review build only.
import { questionsFor } from '/_review/questions-lib.js';
import { mountQuestions } from '/_review/answers.js';

let data = null;
try {
  const r = await fetch('/_review/questions.json', { headers: { accept: 'application/json' } });
  if (r.ok) data = await r.json();
} catch {}
// Without the file, keep the plain list of questions the page was built with, and say why.
if (!data) {
  for (const box of document.querySelectorAll('section[data-thread] .kqa')) {
    const p = document.createElement('p');
    p.className = 'kqa-status';
    p.setAttribute('role', 'status');
    p.textContent = "The answer forms couldn't load. Reload the page to try again.";
    box.append(p);
  }
} else await Promise.all([...document.querySelectorAll('section[data-thread]')].map((section) => {
  const thread = section.dataset.thread;
  return mountQuestions(section.querySelector('.kqa'), { thread, questions: questionsFor(data, thread) });
}));
