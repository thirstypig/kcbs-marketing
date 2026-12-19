// KCBS review site: the Questions page (/questions/). Every page's questions, answered with the
// same form as the Feedback panel (answers.js), so both places show the same answers.
// The page lists the question texts first; this replaces each list with the form. Review build only.
import { questionsFor } from '/_review/questions-lib.js';
import { mountQuestions } from '/_review/answers.js';

const r = await fetch('/_review/questions.json', { headers: { accept: 'application/json' } });
const data = r.ok ? await r.json() : {};
await Promise.all([...document.querySelectorAll('section[data-thread]')].map((section) => {
  const thread = section.dataset.thread;
  return mountQuestions(section.querySelector('.kqa'), { thread, questions: questionsFor(data, thread) });
}));
