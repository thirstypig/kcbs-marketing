# Change log page ("What's changed")

Design, 2026-12-18. Agreed with Jimmy; calls marked *(Claude's call)* were not discussed.

## Why

Reviewers (KCBS board and committee) should see what has been done and finished, so they know
their feedback is acted on and what to look at again. A log, not a roadmap: finished work only.

## Goals

1. A review-site-only page, **/changes/** ("What's changed"), linked from the Review tab as
   "What's changed →" (under "Questions for reviewers →").
2. Entries grouped by date, newest first. Each date is a ▸ caret that opens and closes; the newest
   date starts open, older ones closed, so the page stays short as it grows.
3. Each entry: a plain-words line for reviewers, an optional detail line, links to the pages it
   affects, and, when a reviewer's comment led to it, credit for that comment.
4. **Credit without publishing emails** (Jimmy): the repo is public, so the file stores only which
   comment (page + comment id). The page looks the comment up from the Worker behind sign-in and
   shows "From jane@kcbs.us's comment, Dec 19". Signed out or unavailable: "From a reviewer's
   comment on <page>".
5. **Claude writes one entry per PR** (Jimmy), a CLAUDE.md rule like STATUS.md. The Build check
   fails a PR that changes the site (`src/`, `review/`, `public/`, `worker/`, `drafts/`) without
   changing the log, unless the PR has the label `no-changelog` *(Claude's call)*.
6. **Backfilled** from the 22 merged PRs (Jimmy), written for reviewers. Purely internal PRs
   (checks, docs) are summed up in one "Behind the scenes" entry per date *(Claude's call)*.

## Non-goals

No roadmap or upcoming work, no editing through the site, nothing in production, no Worker change.

## How

- `review/changelog.json`: `[ { date: "YYYY-MM-DD", title, details?, pages?: ["/path/"],
  from?: { thread: "/path/", comment: "<comment id>" }, pr?: number } ]`. Dates are Kansas City
  dates *(Claude's call)*. A rules module checks it (date format, title, valid page paths); a bad
  file fails the review build.
- `/changes/` built by `src/pages/[reviewPage].astro` (review build only), with `<details>` per
  date. A small script fills in credits from `/_review/api/comments`.
- CI: `scripts/check-changelog.mjs` compares the PR with `main`.
- Production output unchanged (`compare:production`).

## Approaches

One sensible way. Auto-generating from PR titles reads too technical for reviewers; storing
entries in the Worker would make them editable without a record.
