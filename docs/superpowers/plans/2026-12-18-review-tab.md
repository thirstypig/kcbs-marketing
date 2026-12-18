# Review Tab Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Review slide-out on the review site with page status, recorded approvals by named approvers, a Preview button, and a `/questions/` page.

**Architecture:** The existing `kcbs-review` Worker gains `/status` routes (append-only KV entries, author from the verified Access token, approver list in `[vars]`). The review build stamps each page with a content fingerprint in two `<meta>` tags. A new `review/review.js` tab works out status in the browser with a pure function in `review/status.js`.

**Tech Stack:** Astro 7.3.8 static build, Cloudflare Worker + KV, Node `node:test`, Playwright (Worker mocked).

**Spec:** `docs/superpowers/specs/2026-12-18-review-tab-design.md`

## Global Constraints

- Prototype v19 untouched: no edits to `src/prototype/*.json`, `src/styles/prototype.css`, `public/images/site/`, `public/prototype/site.js`, `scripts/import-prototype.mjs`.
- Nothing inserted into page content or layout; the Review tab is a fixed slide-out like Feedback. No status banner on the page.
- Production output byte-for-byte unchanged: `npm run compare:production` passes.
- Author of every entry comes only from the verified Access token; any `email` in a request body is ignored.
- `approve` only by emails in `APPROVERS` (comma-separated, case-insensitive); Worker returns 403 otherwise.
- Approvable pages: prototype pages with `lang === 'en'` and `kind` `page` or `guide` (25).
- Version: first 16 hex chars of SHA-256 of the prototype page's own `page.html`.
- Status rule: an approval stands until the page version changes; later `changes` show a flag, later `ready` is history only.
- No `alert`/`confirm`/`prompt`; user text set with `textContent` only.
- Cost $0, no new Cloudflare service. Worker deploy only after Jimmy says yes, and before the site deploy.

## Review Focus

1. KV listings can lag ~60 s: after a click, the tab must show the new entry at once (add the server's returned entry locally, as Feedback does with comments). Test in Task 4.
2. `APPROVERS` written with spaces or capitals (`" JimmyChang316@gmail.com "`) must still match. Test in Task 1.
3. Preview on, then navigating to another page: tools stay hidden and "Show review tools" is visible and restores them. Test in Task 4.
4. Pages without a version (translations, blog posts, `/advertisers/`): Ready/Request changes work, no Approve button, nothing errors. Test in Task 4.
5. Worker unreachable (local dev, `kcbs-review.pages.dev`, where the API route doesn't exist): the tab says status works only on marketing.thejudgetool.com, and Preview still works. Test in Task 4.

---

### Task 1: Worker status routes and approvers

**Files:**
- Modify: `worker/src/index.js`, `worker/wrangler.toml` (`[vars] APPROVERS = "jimmychang316@gmail.com"`)
- Test: `worker/test/worker.test.mjs` (add `APPROVERS: ' JimmyChang316@gmail.com , boss@kcbs.us'` to the test `env`)

**Interfaces:**
- Produces: `GET /_review/api/me` → `{ email, approver: boolean }`; `GET /_review/api/status?thread=` → `{ entries: Entry[] }` newest first, max `MAX_PER_THREAD`; `POST /_review/api/status` body `{ thread, action, version?, note? }` → 201 `{ entry }`.
- `Entry = { id, thread, action: 'ready'|'changes'|'approve', version?, note?, email, createdAt }`.
- Exports: `validateStatus(input) -> { entry } | { error }`, `isApprover(email, env) -> boolean`, `statusPrefix(thread) -> 's:<thread>:'`, `ACTIONS = ['ready','changes','approve']`.

- [ ] **Step 1: Write the failing tests**
  - `me reports approver`: token email `jimmychang316@gmail.com` → `{ email: 'jimmychang316@gmail.com', approver: true }`; default token → `approver: false`.
  - `status: anyone can mark ready and request changes`: POST `{ thread:'/judge/', action:'ready' }` → 201, `entry.email === 'reviewer@example.com'`; `{ action:'changes', note:' Fix fee ' }` → note `'Fix fee'`.
  - `status: only approvers approve`: default token, `{ action:'approve', version:'0123456789abcdef' }` → 403; approver token → 201.
  - `status: approve needs a version`: approver, no version → 400; `version:'XYZ'` → 400; `'0123456789ABCDEF'` → 400.
  - `status: author comes from the token`: body `email:'faker@x.com'` → saved `email === 'reviewer@example.com'`.
  - `status: bad input refused`: `action:'publish'` → 400; note of `MAX_TEXT + 1` chars → 400; thread `'../x'` → 400; wrong origin → 403.
  - `status: newest first, one key per entry, separate from comments`: three POSTs → GET returns them newest first; every KV key starts `s:/judge/:`; GET `/comments?thread=/judge/` → `[]`.

- [ ] **Step 2:** Run `npm test` → the new tests FAIL.
- [ ] **Step 3:** Implement in `worker/src/index.js` reusing `verifyAccess`, `validThread`, `newestFirst`, the origin/JSON/size checks; KV key `s:<thread>:<newestFirst>:<id>`; listing like `listComments` without the legacy part. `isApprover` splits on commas, trims, lowercases. Update the header comment's route list.
- [ ] **Step 4:** Run `npm test` → all PASS.
- [ ] **Step 5:** Commit `Worker: page status entries and named approvers`.

### Task 2: Status logic

**Files:**
- Create: `review/status.js` (ES module, no DOM)
- Test: `tests/unit/status.test.mjs`; change `package.json` `"test"` to `node --test 'worker/test/*.test.mjs' 'tests/unit/*.test.mjs'`

**Interfaces:**
- Produces: `pageStatus(entries: Entry[] /* newest first */, version: string|null) -> { state: 'draft'|'ready'|'changes'|'approved'|'changed', approval?: Entry, latest?: Entry, flags: Entry[] /* 'changes' entries newer than a current approval */, earlierApproval?: Entry }`.

- [ ] **Step 1: Write the failing tests** (entries built with a helper `e(action, version, email, minutesAgo, note)`):
  - `[]` → `state 'draft'`.
  - `[ready]` → `'ready'`; `[changes(note)]` → `'changes'`, `latest.note`.
  - `[approve(v1)]`, version `v1` → `'approved'`, `approval.email`.
  - `[changes, approve(v1)]`, `v1` → `'approved'`, `flags.length === 1`.
  - `[ready, approve(v1)]`, `v1` → `'approved'`, `flags.length === 0`.
  - `[approve(v1)]`, `v2` → `'changed'`, `earlierApproval.version === 'v1'`.
  - `[changes, approve(v1)]`, `v2` → `'changes'`, `earlierApproval` set.
  - `[approve(v1)]`, version `null` (page without a version) → `'changed'` (Approved only when versions match).
- [ ] **Step 2:** Run `npm test` → FAIL.
- [ ] **Step 3:** Implement `pageStatus` per the spec's three rules.
- [ ] **Step 4:** Run `npm test` → PASS.
- [ ] **Step 5:** Commit `Review status rules (approval stands until the page changes)`.

### Task 3: Page version in the review build

**Files:**
- Modify: `src/layouts/Layout.astro` (props `pageVersion?: string`, `approvable?: boolean`; when `REVIEW`, render `<meta name="kcbs-page-version" content={pageVersion}>` if given and `<meta name="kcbs-approvable" content="true">` if approvable)
- Modify: `src/pages/[...path].astro` (pass `pageVersion` = SHA-256 of `page.html`, first 16 hex, via `node:crypto` `createHash`; `approvable = page.lang === 'en' && (page.kind === 'page' || page.kind === 'guide')`)
- Modify: `src/pages/blog/[slug].astro` (add `data-review="draft"` to the draft banner `<p>`)
- Modify: `scripts/check-production-dist.mjs` (MARKERS += `['kcbs-page-version', 'review page version']`, `['kcbs-approvable', 'review approvable flag']`)
- Test: `tests/e2e/review.spec.mjs` (new)

- [ ] **Step 1: Write the failing tests**
  - `approvable pages carry a version`: `/judge/` and `/guides/` have `meta[name=kcbs-page-version]` matching `/^[0-9a-f]{16}$/` and `meta[name=kcbs-approvable]`.
  - `translations and posts are not approvable`: `/de/` and `/blog/3-2-1-ribs/` (prototype post) have a version but no `kcbs-approvable`; `/blog/3-2-1-rib-method/` (our Markdown draft) has neither.
- [ ] **Step 2:** Run `npx playwright test tests/e2e/review.spec.mjs` → FAIL.
- [ ] **Step 3:** Implement the changes above.
- [ ] **Step 4:** Run the e2e test → PASS; run `npm run build` → leak guard passes; `npm run compare:production` → identical.
- [ ] **Step 5:** Commit `Review build: page version and approvable flag`.

### Task 4: Review tab and Preview

**Files:**
- Create: `review/review.js` (loaded as `type="module"`, imports `./status.js`), `review/review.css`
- Modify: `src/layouts/Layout.astro` (when `REVIEW`: `<link rel="stylesheet" href="/_review/review.css">`, `<script type="module" src="/_review/review.js">`)
- Test: `tests/e2e/review.spec.mjs` (mock `/_review/api/**` as `feedback.spec.mjs` does, adding `/me` and `/status`)

**Interfaces:**
- Consumes: Task 1 routes, Task 2 `pageStatus`, Task 3 meta tags; Feedback's root `.kfb` and pins `.kfb-layer` for Preview.
- Produces: `sessionStorage['kcbs-preview'] === '1'` while Preview is on; `<html>` class `kcbs-preview`.

- [ ] **Step 1: Write the failing tests**
  - `tab opens and shows status`: button `Review` visible under Feedback; click → `complementary` "Review this page" shows "Draft" with no entries.
  - `approver sees Approve on an approvable page`: `/me` approver true, `/judge/` → button "Approve this page"; click → confirm step → POST `{ thread:'/judge/', action:'approve', version:<meta value> }`; panel shows "Approved" immediately (Review Focus 1).
  - `non-approver doesn't`: `/me` approver false → no "Approve this page"; "Ready for review" and "Request changes" present.
  - `no Approve on a translation; others still work` (Review Focus 4): approver on `/de/judge/` → no Approve; "Request changes" posts without `version` error.
  - `request changes asks for a note and flags an approval`: entries `[approve(current)]`, send changes "Fee is wrong" → shows "Approved" and "Changes requested since approval" with the note.
  - `changed since approval`: entries `[approve('0000000000000000')]` → "Changed since approval".
  - `note text is text, never HTML`: entry note `<img src=x onerror="window.__xss=1">` → shown literally; `window.__xss` undefined.
  - `preview hides tools and survives navigation` (Review Focus 3): click Preview → Feedback tab, Review tab, `.review-banner` and `[data-review="draft"]` hidden; "Show review tools" visible; go to `/compete/` → still hidden; click "Show review tools" → back.
  - `worker unavailable` (Review Focus 5): routes return 404 → tab shows "Status works only on marketing.thejudgetool.com"; Preview still works.
- [ ] **Step 2:** Run the e2e file → FAIL.
- [ ] **Step 3:** Implement. Same slide-out, focus and Escape behaviour as Feedback; green tab placed under the Feedback tab; history list (who, what, when, version short); "Open questions →" links `/questions/`. Preview: toggle class on `<html>`, CSS hides `.kfb, .kfb-layer, .krv, .review-banner, [data-review="draft"]`.
- [ ] **Step 4:** Run `npm run test:e2e` (all files) → PASS.
- [ ] **Step 5:** Commit `Review tab: status, approvals, Preview`.

### Task 5: Questions page

**Files:**
- Modify: `src/pages/[reviewPage].astro` (add `questions` to `getStaticPaths` when `REVIEW`; render a section per page in `review/questions.json`, numbered Q1.., each linking its page, with an empty answers list `data-thread`/`data-q` for the script)
- Create: `review/questions-page.js` (fills answers from `GET /comments?thread=` per page: comments whose text starts `Q<n>: `, author + date, `textContent`)
- Test: `tests/e2e/review.spec.mjs`

- [ ] **Step 1: Write the failing tests**
  - `questions page lists every question`: `/questions/` shows headings linking `/advertisers/` and `/blog/`, and all 7 question texts from `review/questions.json`.
  - `answers appear under their question`: mocked comments for `/blog/` include `Q2: Yes, clear` by `a@kcbs.us` → shown under the second `/blog/` question; a comment `Hello` isn't shown.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm run test:e2e` and `npm run build:review` → PASS; `npm run compare:production` → identical.
- [ ] **Step 5:** Commit `Questions page (review site only)`.

### Task 6: Docs, then ship

**Files:**
- Modify: `docs/src/reviewer-guide.html` (Review tab, statuses incl. "Changed since approval", Approve for approvers, Preview, Questions page; replace "no approve button yet"), `docs/src/collaborator-guide.html` (review tool section), rebuild PDFs `npm run docs:pdf`
- Modify: `CLAUDE.md` layout table (`review/` row: review.js, status.js, questions-page.js; APPROVERS), `docs/review-site-setup.md` (APPROVERS var, how to add an approver = `[vars]` + Access policy + Worker redeploy), `STATUS.md` (Shipped, remove the "never built" known issue)

- [ ] **Step 1:** Update the docs and PDFs; `npm test`, `npm run test:e2e`, `npm run build`, `npm run build:review`, `npm run compare:production` all pass.
- [ ] **Step 2:** Commit `Docs: Review tab`, push, open the PR with the compare:production result.
- [ ] **Step 3:** Ask Jimmy: "Deploy the updated kcbs-review Worker?" Only on yes: deploy through the Cloudflare connection, then check `GET /_review/api/me` from a signed-in browser returns `approver: true` for Jimmy.
- [ ] **Step 4:** On "merge N": merge, run **Deploy review site**, and tell Jimmy what to try on staging.
