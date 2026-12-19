# Reviewer questions (multiple choice) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reviewers answer each site question by picking a choice (one may be marked Suggested) plus an optional comment, attributed to the signed-in person, in the Feedback panel and on `/questions/`.

**Architecture:** `review/questions.json` gains ids and choices. Pure rules (file check, "Something else" choice, latest-answer tally) live in one ES module, `review/questions-lib.js`, unit-tested in Node and used by the build and both pages. The kcbs-review Worker gets an append-only `/answers` route (`q:` keys). One browser module, `review/answers.js`, renders the question form and answers, and is used by the Feedback panel and the Questions page.

**Tech Stack:** Astro 7.3.8, plain browser JS (no framework), Cloudflare Worker + KV, `node --test`, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-18-reviewer-questions-design.md`

## Global Constraints

- Review build only. `npm run build` leak guard passes; `npm run compare:production` shows identical output.
- Never edit `src/prototype/*`, `src/styles/prototype.css`, `public/images/site/`, `public/prototype/site.js`. Nothing inserted into page content or layout.
- Author is the email from the verified Access token only; the request body's email is ignored.
- All user text set with `textContent`. No `alert`/`confirm`/`prompt`.
- Ids: `/^[a-z0-9-]{1,40}$/`. Comment ≤ 2000 characters (MAX_TEXT). Per-page cap 200 answer entries → 409.
- "Something else (say in the comment)", id `other`, appended to every question; choosing it needs a comment.
- Nothing preselected; Suggested choice labeled "Suggested".
- Off marketing.thejudgetool.com: questions read-only, message "Answers work only on marketing.thejudgetool.com, after signing in."
- Cost $0; no new Cloudflare service. Worker deploy and site deploy only after asking Jimmy.

## Review Focus

1. KV listing lag (~60 s): after Save, the new answer, counts and "you" show at once in the place it was saved.
2. A person who changes their answer twice: counts include only their latest; both earlier answers appear under "Earlier answers".
3. Answers whose question or choice id is no longer in the file: left out of counts, listed under "Answers to an earlier version of this question".
4. "Something else" without a comment, or an empty choice: refused in the browser with a message, and by the Worker (400).
5. Worker unreachable on the page (local dev, pages.dev): Feedback panel and /questions/ still show questions and choices, read-only, with the message; nothing throws.

---

### Task 1: Question rules module and new questions.json

**Files:**
- Create: `review/questions-lib.js`, `tests/unit/questions.test.mjs`
- Modify: `review/questions.json` (new format, the 8 questions and choices from the spec's table, verbatim), `src/pages/[reviewPage].astro` (call `checkQuestions` in the review build; throw on errors)

**Interfaces:**
- Produces (ES module exports):
  - `ID_RE` — `/^[a-z0-9-]{1,40}$/`
  - `OTHER` — `{ id: 'other', label: 'Something else (say in the comment)' }`
  - `checkQuestions(data) -> string[]` — error messages; empty means valid
  - `questionsFor(data, thread) -> Question[]` — that page's questions, each with `OTHER` appended to `choices`
  - `tally(question, answers) -> { current: Answer[], counts: Record<choiceId, number>, earlier: Answer[], orphaned: Answer[] }` — `answers` are Worker entries for the page, any order; only those with `a.question === question.id` are considered; `current` = each email's newest answer whose `choice` is a choice id of the question (newest first); `earlier` = older answers of emails in `current`; `orphaned` = answers whose newest-per-email choice id is unknown
  - `orphanedQuestions(questions, answers) -> Answer[]` — answers whose question id isn't in `questions`

- [ ] **Step 1: Write failing tests** in `tests/unit/questions.test.mjs`:
  - `checkQuestions` returns `[]` for the real `review/questions.json`.
  - Errors (one each, non-empty array): duplicate question id across pages; bad id `"Ads Launch"`; fewer than 2 choices; two `suggested: true`; duplicate choice id within a question; a choice id of `other`; empty `text`.
  - `questionsFor(data, '/advertisers/')` has 6 questions, each ending with `OTHER`; `questionsFor(data, '/nope/')` is `[]`.
  - `tally`: answers `[b wait t3, a launch t2, a wait t1]` → counts `{ launch: 1, wait: 1 }`, `current` emails `[b, a]`, `earlier` = `[a wait t1]`.
  - `tally` with a's newest answer choice `gone` → a in `orphaned`, not in counts.
  - `orphanedQuestions` returns answers for question id `old-q`.
- [ ] **Step 2:** `npm test` → FAIL (module missing).
- [ ] **Step 3:** Implement `review/questions-lib.js`; rewrite `review/questions.json` (ids: ads-launch, ads-pages, ads-bundle, ads-calendar, ads-owner, ads-consent, blog-credit, blog-adapted; choice ids short kebab words; ★ = `suggested: true`; ads-owner none). In `[reviewPage].astro` frontmatter, when REVIEW: `const errs = checkQuestions(questions); if (errs.length) throw new Error('review/questions.json: ' + errs.join('; '))`, with a comment: "Change a question's or choice's id when its meaning changes, so old answers aren't counted toward the new meaning."
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit "Reviewer questions: ids, choices, rules module".

### Task 2: Worker `/answers` route

**Files:**
- Modify: `worker/src/index.js`, `worker/test/worker.test.mjs`

**Interfaces:**
- Produces: `answerPrefix(t) -> 'q:<t>:'`; `validateAnswer(input) -> { answer } | { error }` (fields `thread, question, choice, comment?`; ids match `/^[a-z0-9-]{1,40}$/`; comment string ≤ 2000, trimmed, dropped if empty; `choice === 'other'` without comment → error); `MAX_ANSWERS = 200`.
- Routes: `GET /_review/api/answers?thread=` → `{ answers: [...] }` newest first (via `listNewest`); `POST` → 201 `{ answer: { id, thread, question, choice, comment?, email, createdAt } }`, stored at `q:<thread>:<newestFirst>:<id>`; 409 `this page has too many answers` at the cap; origin/JSON/size via `readPost`.

- [ ] **Step 1: Failing tests:** post then list, author from token not body (body `email: 'x@evil'` ignored); bad thread/question/choice → 400; `other` without comment → 400, with comment → 201; comment over 2000 → 400; wrong origin → 403; no token → 401; 200 stored entries → 409; two answers saved close together with stale KV reads both kept (reuse the comments test pattern).
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implement, header comment updated with the route and `q:` keys.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit "Worker: answers route".

### Task 3: Answer form module and Feedback panel

**Files:**
- Create: `review/answers.js` (ES module, browser)
- Modify: `review/feedback.js` (questions block: `import('/_review/answers.js')` dynamically, replaces the "Answer Q<n>" buttons), `review/feedback.css` (form styles), `scripts/copy-review-assets.mjs` only if it copies a fixed file list (check: it must ship `answers.js` and `questions-lib.js`), `tests/e2e/feedback.spec.mjs`

**Interfaces:**
- Consumes: Task 1 `questionsFor`, `tally`, `orphanedQuestions`, `OTHER`; Task 2 routes.
- Produces: `mountQuestions(container: HTMLElement, { thread: string, questions: Question[], titled?: boolean }) -> Promise<void>` — fetches `/me` and `/answers?thread=` (credentials same-origin), renders each question: radio group (`role=radiogroup`, name = question id) with the Suggested choice's label followed by a "Suggested" tag; comment `textarea` labeled "Comment (optional)"; **Save answer** button; message line `role=status`; counts line "Label: n · Label: n" (only choices with n > 0, or "No answers yet."); current answers list `email · Label · "comment" · date`, own row suffixed " (you)"; "Earlier answers" list; "Answers to an earlier version of this question" list when orphaned. The viewer's current answer pre-fills radio and comment. On Save: POST, then add the returned entry to the local list and re-render (no refetch). Unavailable Worker (non-JSON or not ok on load) → read-only: inputs disabled, message per Global Constraints.
- Feedback tab label keeps "· N questions".

- [ ] **Step 1: Failing e2e tests** (extend the feedback spec's Worker mock to serve `/answers` and `/me`), on `/advertisers/`:
  - panel shows 6 questions; ads-launch's "Wait until after launch" has a "Suggested" tag; no radio checked.
  - pick "Sell at launch", type "x", Save → POST body `{ thread: '/advertisers/', question: 'ads-launch', choice: 'launch', comment: 'x' }`; at once the counts show "Sell at launch: 1" and the list shows the signed-in email with "(you)".
  - existing answers `[me wait (newest), me launch, other@x launch]` → counts "Sell at launch: 1 · Wait until after launch: 1"; "Earlier answers" lists me's launch; my radio pre-filled to wait.
  - Something else with empty comment → no POST, message "Say what in the comment."
  - Worker unavailable → choices visible, radios disabled, message "Answers work only on marketing.thejudgetool.com, after signing in."
  - an answer for question `old-q` and one with choice `gone` → shown under "Answers to an earlier version of this question", not counted.
  - Remove the old "Answer starts a Q<n>: comment" test; keep "pages without questions show no questions box".
- [ ] **Step 2:** `npm run test:e2e` → new tests FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npm run test:e2e` → all PASS.
- [ ] **Step 5:** Commit "Feedback panel: multiple-choice answers".

### Task 4: Questions page uses the same form

**Files:**
- Modify: `src/pages/[reviewPage].astro` (questions page markup: one container per page path with `data-thread`, heading linking to the page), `review/questions-page.js` (becomes a module: for each container, `mountQuestions(el, { thread, questions: questionsFor(data, thread) })`), Layout/page script tag `type="module"`, `tests/e2e/review.spec.mjs`

**Interfaces:**
- Consumes: Task 3 `mountQuestions`; Task 1 `questionsFor`.

- [ ] **Step 1: Failing e2e tests:** `/questions/` lists all 8 question texts grouped under links to `/advertisers/` and `/blog/`; saving an answer on `/questions/` posts with the right `thread`; an answer present in the mock appears with its email; unavailable Worker → read-only message. Replace the old "Q<n>: comment" answers test.
- [ ] **Step 2:** `npm run test:e2e` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npm run test:e2e` → PASS.
- [ ] **Step 5:** Commit "Questions page: multiple-choice answers".

### Task 5: Docs, full checks

**Files:**
- Modify: `docs/src/reviewer-guide.html`, `docs/src/collaborator-guide.html` (+ `npm run docs:pdf`), `docs/review-site-setup.md` (answers route, `q:` keys, the change-the-id rule), CLAUDE.md `review/questions.json` row, STATUS.md (shipped line, Last updated)

- [ ] **Step 1:** Update docs; `npm run docs:pdf`.
- [ ] **Step 2:** Run `npm test`, `npm run build` (leak guard: 25 pages, no review content), `npm run build:review`, `npm run test:e2e`, then commit, then `npm run compare:production` → "identical".
  Expected: all pass.
- [ ] **Step 3:** Commit "Docs: multiple-choice reviewer questions".
- [ ] **Step 4:** Final whole-branch review; then PR; ask Jimmy before deploying the Worker (Cloudflare connection, keep all bindings) and before Deploy review site.
