# Review tab: page status, approvals, Preview, Questions page

Design, 2026-12-18. Agreed with Jimmy in conversation; calls marked *(Claude's call)* were not
discussed and may be corrected.

## Why

The review site (marketing.thejudgetool.com) has one review tool, the Feedback tab. The original
plan, and the old reviewer guide, promised a second slide-out, **Review**, that nobody built.
Jimmy wants it: a place to see where each page stands, and a recorded sign-off that a page's
wording is OK for kcbs.us, so launch readiness is a list of approvals, not a memory of emails.

## Goals

1. A **Review** slide-out beside Feedback, on every review-site page.
2. **Page status**: Draft → Ready for review → Changes requested / Approved, shown inside the
   Review tab only (no banner on the page; see "Prototype v19 stays as Patrick made it").
3. **Approve**: only named approvers can approve. Each approval records the approver's verified
   email, the time, and exactly which version of the page it covered.
4. **Stale approvals show as stale**: if a later prototype import changes an approved page, it shows
   **"Changed since approval"** until approved again.
5. **Preview**: a button that hides every review tool (both tabs, pins, status banner), so the page
   looks as the public will see it, with a way back.
6. **Questions page** at `/questions/` (review site only): every reviewer question, grouped by
   page, linking to the page, with each question's answers. Nothing marks a question closed
   *(Claude's call: there is no closing step today; adding one is out of scope)*.

## Non-goals

- **Approval publishes nothing.** It means "this English page's current wording is OK to go on
  kcbs.us at launch". The production build, its leak guard, and the blog `permission` rule are
  unchanged. Launch stays Jimmy's and the board's decision.
- No Approve button on translations (review-only, unreviewed) or blog posts (they have their own
  sign-off: `permission`, plus `adapted.writerApproval` and `adapted.pitmasterReview`). They show
  their status only.
- No overview/dashboard of all 25 pages' approvals in this round *(Claude's call: the Questions page
  is the only new page asked for; an approvals overview is a natural follow-up)*.
- No email notifications, no deleting or editing status entries.

## Anti-goals (would make it a failure even if it works)

- An approval that can be attributed to someone who didn't make it, or made by someone not on the
  approver list. The Worker enforces both; the browser is never trusted for who or whether.
- An approval that silently survives a change to the page it approved.
- Anything from the Review tab reaching the production build.
- Cost above $0, or a new Cloudflare service.

## Prototype v19 stays as Patrick made it (Jimmy, 2026-12-18)

"Version 19. I don't want us to change anything. We got to keep it the way he had it."

- No edits to anything the import writes: `src/prototype/*.json`, `src/styles/prototype.css`,
  `public/images/site/`, `public/prototype/site.js`, or `scripts/import-prototype.mjs` output.
- Nothing is inserted into a page's content or changes its layout. The Review tab, like Feedback,
  is a fixed slide-out on the screen edge, outside the page flow. **No status banner on the page.**
- The only page markup added is the two `<meta>` tags in `<head>` (review build only).
- Production output is byte-for-byte unchanged: `npm run compare:production` must pass.
- Existing differences from the v19 file were decided earlier and stay as they are (official
  logos, MemberLeap tracking codes, DRAFT and translation banners on the review site).

## Decisions (Jimmy, 2026-12-18)

- **Who approves:** a list of approver emails in the Worker's settings (`wrangler.toml` `[vars]`,
  e.g. `APPROVERS = "jimmychang316@gmail.com"`). Starts with Jimmy only. KCBS approvers are added
  when named; each also needs adding to the Access "KCBS reviewers" policy.
- **What can be approved:** the 8 English pages (`/`, `/compete/`, `/judge/`, `/organizers/`,
  `/membership/`, `/partner/`, `/press/`, `/guides/`) and the 17 English guides: prototype pages with
  `lang === 'en'` and `kind` `page` or `guide`. 25 pages.
- **Who sets status:** anyone signed in can mark Ready for review or Changes requested. Only
  approvers can Approve.
- **Stale approvals:** each approval records the page version; a different current version shows
  "Changed since approval".

## Approaches considered

- **A. Extend the existing `kcbs-review` Worker and its KV store. Chosen.** Same Access-token check
  that already makes comment authors unforgeable; append-only entries like comments; one Worker
  redeploy; $0.
- **B. Approvals committed to the GitHub repo.** Strongest audit trail, but approvers would need
  GitHub accounts and pull requests. No KCBS approver will do that. Rejected.
- **C. Like A, in a new Cloudflare D1 database.** Easier overview queries, but a new service for at
  most 25 approvable pages. Rejected for now.

## How it works

### Page version (build time)

- In the **review build only**, each approvable page carries its version:
  `<meta name="kcbs-page-version" content="<16 hex chars>">`, plus
  `<meta name="kcbs-approvable" content="true">` on the 25 approvable pages.
- The version is the first 16 hex characters of SHA-256 of the **prototype page's own HTML**
  (`page.html` from `src/prototype/pages.json`), not of the built page. *(Claude's call: hashing the
  built output would mark every approval stale whenever the shared nav, footer or styles change;
  approvals are about the page's own wording and layout.)*
- Production never renders these tags (guarded by `REVIEW`). Add `kcbs-page-version` to the leak
  guard's MARKERS so a leak fails the build.

### Worker (`worker/src/index.js`)

New routes, behind the same `verifyAccess` check and the same same-origin and JSON checks as
comments:

| Route | Does |
|---|---|
| `GET /_review/api/me` | now `{ email, approver: true/false }` |
| `GET /_review/api/status?thread=/x/` | `{ entries: [...] }` newest first (cap 200) |
| `POST /_review/api/status` | body `{ thread, action, version?, note? }` → saves one entry |

- `action` is `ready`, `changes` or `approve`. `approve` from a non-approver → 403. `version` is
  **required for `approve`** and optional otherwise (only approvable pages carry one); when given it
  must be 16 lowercase hex characters. `note` optional, ≤ 2000 characters (same rules as comment
  text).
- Approve is allowed from any status, including Draft *(Claude's call: approvers are trusted; no
  forced "Ready first" step)*.
- Saved entry: `{ id, thread, action, version, note?, email, createdAt }`. `email` comes only from
  the verified token, as for comments.
- Storage: one KV key per entry, the same append-only pattern as comments (KV reads can be ~60 s
  stale; never read-modify-write a shared list). Ready/changes entries: `s:<thread>:<newestFirst>:<id>`,
  capped at 200 per page. Approvals: `a:<thread>:<newestFirst>:<id>`, kept apart and outside the cap,
  so a flood of other clicks can't bury or block them (as built in PR 21).
- `APPROVERS` is a comma-separated, case-insensitive list in `[vars]`.
- The Worker trusts the `version` the page sends *(Claude's call: only approvers can approve, and
  they are trusted; checking it would mean the Worker fetching and hashing the page)*.
- Approve is accepted on any valid thread; the UI only offers it on approvable pages *(Claude's
  call; the Worker doesn't know which pages are approvable)*.

### Working out a page's status (browser)

From the entries, newest first, and the page's current version. **An approval stands until the
page itself changes; later clicks never cancel it** (Jimmy, 2026-12-18):

1. The newest `approve` entry has the page's current version → **Approved** (approver, date).
   - Any `changes` entry newer than that approval shows as a red flag on it: **"Changes requested
     since approval"**, with who, when and the note. The page stays Approved.
   - A newer `ready` entry is history only.
2. Otherwise, if there is an `approve` entry for an earlier version:
   - a `ready` or `changes` entry newer than it → that status, with a line "Approved earlier, for a
     previous version (who, when)";
   - none → **Changed since approval** (who approved which earlier version, when).
3. No `approve` entry: newest entry `ready` → **Ready for review**; `changes` → **Changes
   requested** (with its note); no entries → **Draft**.

### Review tab (`review/review.js`, `review/review.css`)

- A second tab under the Feedback tab on the right edge, its own colour *(Claude's call: green, as
  originally planned)*. Same slide-out pattern, keyboard and screen-reader behaviour as Feedback.
- Shows: status, the full history (who did what, when, on which version), and buttons:
  **Ready for review**, **Request changes** (asks for a note), **Approve this page** (approvers
  only, approvable pages only, with a confirmation step), **Preview**, and a link to
  **Open questions → /questions/**.

### Preview

- Hides the Feedback and Review tabs, pins, and also the DRAFT and translation banners, since
  Preview means "as the public sees it" *(Claude's call)*. The Markdown blog-draft banner in
  `src/pages/blog/[slug].astro` (our file, not the prototype's) gets a `data-review="draft"` hook so
  Preview can find it.
- A small "Show review tools" button stays in a corner to come back. The choice lasts for the
  browser tab's session (`sessionStorage`), so browsing several pages in Preview works.

### Questions page (`/questions/`, review only)

- A new entry in `src/pages/[reviewPage].astro`. Lists `review/questions.json` grouped by page, each
  question numbered as in the Feedback panel, linking to its page.
- Answers load in the browser from each page's comments (those starting `Q<n>: `), with author and
  date. Only works on the staging site, like comments.

## Testing

- Worker unit tests: approver enforcement, attribution ignores any `email` in the body, bad action /
  version / note rejected, entries newest first, cap.
- Status logic unit-tested on its own: every case above, including "changes after approval keeps
  Approved with a flag", "ready after approval is history only", and a stale approval with and
  without later entries.
- Playwright (Worker mocked, as `tests/e2e/feedback.spec.mjs` does): tab opens, approver sees
  Approve on an approvable page and not on a translation, non-approver doesn't, Preview hides and
  restores, Questions page lists the questions.
- `npm run compare:production` must show production unchanged.

## Rollout

1. PR with the site changes + Worker code + tests; review build checked locally.
2. Ask Jimmy, then deploy the Worker through the Cloudflare connection (the existing practice).
   **The Worker goes first**: the new tab calls `/status`, which the old Worker doesn't have.
3. Merge, run **Deploy review site**, check on staging.
4. Update the reviewer and collaborator guides (and PDFs), `CLAUDE.md` layout table, `STATUS.md`.

## Left to the builder

Exact layout and wording inside the tab, CSS, how the history list is laid out, file split inside
`review/`, test names.
