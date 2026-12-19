# Change log page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** A review-only /changes/ page listing finished work by date (collapsible), linked from the Review tab, kept current by a per-PR rule and a CI check.

**Architecture:** `review/changelog.json` + pure rules in `review/changelog-lib.js` (Node-tested, used by the build). The page is built by `src/pages/[reviewPage].astro`; `review/changes-page.js` fills reviewer credit from the Worker's comments route. `scripts/check-changelog.mjs` (CI) requires a log change when site files change.

**Tech Stack:** Astro 7.3.8, plain JS, node --test, Playwright, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-18-change-log-design.md`

## Global Constraints

- Review build only; `compare:production` identical; leak guard passes. Prototype v19 files untouched.
- No emails in the repo. Credit text: signed in `From <email>'s comment, <date>`; otherwise `From a reviewer's comment on <page name>`.
- All fetched text via textContent.
- Site paths needing a log change: `src/`, `review/`, `public/`, `worker/`, `drafts/`. Escape label: `no-changelog`.

## Review Focus

1. A comment id that no longer exists or a Worker that's unreachable: credit falls back to "a reviewer's comment", nothing throws.
2. Many dates: only the newest is open; each date toggles with its caret, by mouse and keyboard.
3. A PR touching only docs/tests: no log entry required; one touching `review/`: required.
4. Entries on the same date keep file order; dates sort newest first even if the file isn't sorted.
5. A page link to a path not built in the review build: refused by the file check.

---

### Task 1: Log file, rules, /changes/ page, Review tab link

**Files:** Create `review/changelog-lib.js`, `review/changelog.json`, `tests/unit/changelog.test.mjs`, `tests/e2e/changes.spec.mjs`. Modify `src/pages/[reviewPage].astro`, `review/review.js`.

**Interfaces — produces:**
- `checkChangelog(entries) -> string[]` (date `YYYY-MM-DD`; non-empty `title`; `pages` and `from.thread` match the Worker's thread pattern; `from.comment` non-empty string; `pr` positive integer if present)
- `byDate(entries) -> { date, entries }[]` newest date first, file order within a date.

- [ ] Tests: real file valid; each bad case refused; `byDate` order (unsorted input → newest first, stable within date).
- [ ] e2e: Review tab has link "What's changed →" to /changes/; /changes/ shows one `details` per date, only the first open; clicking a closed date's summary opens it; an entry's page link points at its path.
- [ ] Implement; backfill entries for PRs 1–22 (+ this PR) in plain words; build fails on a bad file.
- [ ] `npm test`, `npm run test:e2e` pass. Commit.

### Task 2: Reviewer credit

**Files:** Create `review/changes-page.js`; modify the page (credit placeholder `data-thread`, `data-comment`), `tests/e2e/changes.spec.mjs`.

- [ ] e2e: with a mocked comment `{id:'c1', email:'jane@kcbs.us', createdAt}` on /judge/, an entry with `from:{thread:'/judge/',comment:'c1'}` shows "From jane@kcbs.us's comment, Dec 19"; unknown id or Worker down → "From a reviewer's comment on Judge". (Tests use a test-only changelog entry? No: test against a real entry only if one exists; otherwise inject via page route of `/_review/changelog.json` — so the page renders credits client-side from data attributes, and the test mocks the comments route only.)
- [ ] Implement; tests pass. Commit.

### Task 3: Keeping it current

**Files:** Create `scripts/check-changelog.mjs` (exports `needsEntry(files: string[]) -> boolean`), `tests/unit/check-changelog.test.mjs`. Modify `.github/workflows/check.yml` (fetch-depth 0; label types; step skipped with label `no-changelog`), CLAUDE.md (rule + layout rows), STATUS.md, `docs/review-site-setup.md`, guides + PDFs.

- [ ] Unit: `needsEntry(['docs/x.md','tests/a.mjs'])` false; `needsEntry(['review/review.js'])` true; script exits 1 when needed and `review/changelog.json` not in the diff.
- [ ] Implement; all checks: `npm test`, `npm run build`, `npm run build:review`, `npm run test:e2e`, `compare:production`. Commit.
