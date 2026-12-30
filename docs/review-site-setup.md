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

Zero Trust team: `pasadenaworks` (sign-in page at pasadenaworks.cloudflareaccess.com; renamed
from `kcbs-review` on 2026-12-20 and from `marketingbbq` on 2026-12-23).

The sign-in page names no one (decided 2026-12-18): organization name and both app names are
"Review Site", footer "Private preview. Access by invitation only.", no logo. Keep KCBS out of
these names.

## Review tools: Nodding (since 2026-12-21)

The comments, pins, bug reports, questions and approvals come from **Nodding**, a shared review
tool at `nodding.pasadenaworks.com`. The review build adds one tag to every page
(`src/layouts/Layout.astro`); the production build has none, and its leak guard would catch one.

```html
<script src="https://nodding.pasadenaworks.com/v1/nodding.js" data-site="judgetool-marketing" defer></script>
```

- **Sign-in:** Nodding has its own email-link sign-in (30 days), separate from the Access code that
  guards the site. Reviewers do both; the reviewer guide explains it.
- **Reviewers, approvers, questions and pages to approve** are set in the Nodding admin
  (`nodding.pasadenaworks.com/admin`, Jimmy). Adding a reviewer means adding them there **and** to
  the "KCBS reviewers" Access policy.
- **Page version:** each page carries `<meta name="nodding-version">`, a fingerprint of the page's
  own imported content. An approval records it, so a later import that changes the page shows
  "Changed since approval". Approving publishes nothing.
- **Questions** live only in Nodding. **Who answers** on each question (Nodding admin) decides who sees
  it. `/questions/` lists the signed-in reviewer's own questions, asked for by
  `review/questions-page.js`; no question text is built into the site. This repo is public, so don't
  put question text in it either.
- Review links stay off the pages. Tags in `src/layouts/Layout.astro` give Nodding's panel the version, update time
  and the `/changes/` link (shown once nodding PR 107 is published). `/questions/` still works by address.
- Tests never contact Nodding: `npm run test:e2e` replaces its script with an empty one.

## The old kcbs-review Worker (retiring)

Before Nodding, a small Worker (`kcbs-review`, source `worker/`, KV namespace bound as
`COMMENTS`) stored comments, status marks, approvals and answers at
`marketing.thejudgetool.com/_review/api/*`. Its data (one comment) was copied into Nodding on
2026-12-21. It stays up, read-only, for two weeks after the switch; then Jimmy decides whether
to delete it. Don't delete the Worker or its KV namespace without that decision.

## What's changed (change log)

`/changes/` lists finished work by date, newest first; press a date to open or close it. Linked
from Nodding's panel. Entries live in `review/changelog.json` (see CLAUDE.md for the format).

- Each PR that changes the site adds an entry; the Build check fails otherwise. Label a PR
  `no-changelog` when reviewers would notice nothing.
- To credit a reviewer, store only the comment's page and id (`from`). The page shows "From a
  reviewer's comment on <page>", never who wrote it. Emails never go in the repo.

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
`pasadenaworks.cloudflareaccess.com`:

```sh
for u in https://marketing.thejudgetool.com/ https://kcbs-review.pages.dev/ \
         https://<latest-deploy-id>.kcbs-review.pages.dev/; do
  curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "$u"; done
```

## GitHub Pages

GitHub Pages no longer serves staging. Its deploy workflow (`deploy.yml`) now runs only when
started by hand, and `public/CNAME` is gone. The production build is still checked on every
pull request; at launch it goes live on kcbs.us (see "Moving to a new domain" in CLAUDE.md).
