# Review site on Cloudflare: how it is set up

`marketing.thejudgetool.com` is the client-review site. It serves the **review build**
(drafts, review tools, noindex) from the Cloudflare Pages project `kcbs-review`, behind a
Cloudflare Access email one-time-code login. Cost: $0 (Pages free plan; Zero Trust Free,
up to 50 users). Set up 2026-12-17.

Cloudflare's dashboard menus change often. Claude makes Cloudflare changes through the
Cloudflare MCP server (`cloudflare-api`, mcp.cloudflare.com) and asks first; the menu
paths below were correct on 2026-12-17 and may have moved since.

## What exists

| Piece | Where | Notes |
|---|---|---|
| Pages project `kcbs-review` | Workers & Pages | Production branch `main`. Created by the first workflow run. |
| Deploy token | GitHub secret `CLOUDFLARE_API_TOKEN` | Account policy, Cloudflare Pages: Edit only. Expires after 1 year (Dec 2027): make a new one then. |
| Login for previews | Access app "Review Site" (the one on `*.kcbs-review.pages.dev`) | Covers `*.kcbs-review.pages.dev` (every per-deploy address). Created by **Settings → General → Preview access → Restrict previews**. |
| Login for the site | Access app "Review Site" (the one on `marketing.thejudgetool.com`) | Covers `marketing.thejudgetool.com` and `kcbs-review.pages.dev`. Session 24 hours. One-time PIN only. |
| Who may sign in | Reusable Access policy "KCBS reviewers" | Allow, emails: jimmychang316@gmail.com (Jimmy's only reviewer address; jimmyc316 removed 2026-12-18) and Patrick's address (added 2026-12-18). Used by both apps. |
| Domain | Pages project → Custom domains | `marketing` is a **proxied** CNAME to `kcbs-review.pages.dev`. It must stay proxied (orange cloud), or the login is skipped. |

Zero Trust team: `kcbs-review` (sign-in page at kcbs-review.cloudflareaccess.com).

The sign-in page names no one (decided 2026-12-18): organization name and both app names are
"Review Site", footer "Private preview. Access by invitation only.", no logo. Keep KCBS out of
these names. The address `kcbs-review.cloudflareaccess.com` still shows in the browser; renaming
the team means changing `ACCESS_TEAM_DOMAIN` in `worker/wrangler.toml` and redeploying the
Worker at the same time, or comments stop working. Left as is until the repo moves to KCBS.

## Feedback tab and the kcbs-review Worker

The purple **Feedback** tab (right edge, mid-height) lets signed-in reviewers comment on a
page or pin a comment to a spot. Code: `review/feedback.js` and `review/feedback.css`, copied
into `dist/_review/` by the review build only (the production leak guard fails on them).

Comments are stored by the Worker `kcbs-review` (source `worker/src/index.js`, settings
`worker/wrangler.toml`) in the KV namespace bound as `COMMENTS`, one list per page path.

- It runs only at `marketing.thejudgetool.com/_review/api/*`, behind the same login. On
  `kcbs-review.pages.dev` and on your own computer the tab says comments work only on
  marketing.thejudgetool.com.
- It checks the Cloudflare Access login token itself (signature, audience, issuer, expiry)
  and takes the author's email from it. The browser can't choose who a comment is from.
- Pins remember whether they were placed on desktop or phone and show only on that kind of
  screen. The comment list shows everything.
- Deploying it: Claude uploads `worker/src/index.js` through the Cloudflare MCP, **only after
  the person approves that deploy**. It is not part of "Deploy review site".
- Tests never touch it: `npm test` (Worker, in-memory KV, made-up keys) and
  `npm run test:e2e` (browser tests with the Worker mocked). Both run on every pull request.
- Storage: one KV key per comment, never rewritten (KV reads can be ~60 s stale; a shared
  list per page lost a comment in the first live test). Up to 200 comments per page; a page
  shows its newest 200.

## Review tab (status and approvals)

The green **Review** tab, under Feedback, shows a page's status (Draft, Ready for review,
Changes requested, Approved, Changed since approval) and its history. Code: `review/review.js`,
rules in `review/status.js`. The Worker stores each click as its own entry (`s:` keys) and
approvals apart (`a:` keys, outside the 200-per-page cap, so a flood of clicks can't hide or
block them). The author always comes from the login token.

- **Who may approve:** `APPROVERS` in `worker/wrangler.toml` (comma-separated). To add an
  approver: add the email there **and** to the "KCBS reviewers" Access policy, then redeploy the
  Worker (Claude, after asking).
- **What can be approved:** the 8 English pages and 17 guides. An approval records the page's
  version (`<meta name="kcbs-page-version">`, a fingerprint of the page's own imported content).
  A later import that changes the page shows "Changed since approval". A later change request
  shows as a flag but doesn't cancel the approval. Approving publishes nothing.
- **Preview** hides every review tool and banner for the browser tab; "Show review tools" brings
  them back.
- Deploy the Worker **before** the site: the tab calls `/_review/api/status`.

## Reviewer questions (multiple choice)

Questions live in `review/questions.json`, by page path: each has an `id`, `text`, `asked`
(the date asked, `YYYY-MM-DD`), `why` (one or two sentences on why we ask) and 2–4
`choices` (`id`, `label`, optional `suggested: true`, at most one). "Something else (say in the
comment)" is added to every question. A bad file fails the review build.

- Reviewers answer in the Feedback panel on that page, or on **/questions/** (all pages). Same answers
  in both.
- Answers are stored by the Worker (`/_review/api/answers`, `q:` keys, append-only, 200 per page).
  The email comes from the login token. Each person's newest answer counts; older ones show as
  "Earlier answers".
- **Ids are permanent.** Reword freely; when a question or choice comes to mean something else,
  give it a new id. Answers to ids no longer in the file are set aside, not counted.

## What's changed (change log)

`/changes/` lists finished work by date, newest first; press a date to open or close it. Linked
from the Review tab. Entries live in `review/changelog.json` (see CLAUDE.md for the format).

- Each PR that changes the site adds an entry; the Build check fails otherwise. Label a PR
  `no-changelog` when reviewers would notice nothing.
- To credit a reviewer, store only the comment's page and id (`from`). Signed-in reviewers see
  "From jane@…'s comment, Dec 19"; otherwise "From a reviewer's comment on <page>". Emails never
  go in the repo.

## Deploying

Merging a pull request does **not** change the review site. To publish what's on `main`:
GitHub → **Actions** → **Deploy review site** → **Run workflow** (or ask Claude to start it).
It builds the review site, checks every page is hidden from search engines, and uploads.
About two minutes.

## Adding a reviewer

Add their email to the policy "KCBS reviewers" (Zero Trust → Access controls → Policies), or
ask Claude to do it. Both apps pick it up, because they share the policy. The code email comes
from Cloudflare (noreply@notify.cloudflare.com); tell reviewers to check spam the first time.
Someone not on the list is shown the same "check your email" page but never gets a code.

## Checking it (Claude)

Without signing in, these must all answer with a redirect to
`kcbs-review.cloudflareaccess.com`:

```sh
for u in https://marketing.thejudgetool.com/ https://kcbs-review.pages.dev/ \
         https://<latest-deploy-id>.kcbs-review.pages.dev/; do
  curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "$u"; done
```

## GitHub Pages

GitHub Pages no longer serves staging. Its deploy workflow (`deploy.yml`) now runs only when
started by hand, and `public/CNAME` is gone. The production build is still checked on every
pull request; at launch it goes live on kcbs.us (see "Moving to a new domain" in CLAUDE.md).
