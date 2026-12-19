# KCBS marketing site: status

Last updated: 2026-12-18

## One-line description

The new public marketing website for the Kansas City Barbeque Society (KCBS), built as a static Astro site.

## Scope / positioning

For people who might compete, judge, organize, join, partner or report on KCBS. It explains KCBS and sends people to join, find a contest or find a judging class.
It is NOT the member portal (MemberLeap, mms.kcbs.us); it only links there, with UTM tags. Replacing kcbs.us needs board approval (target March 2027).


## Stack & hosting

- Astro 7.3.8 (pinned), static. Pages are imported from the designer's prototype (`scripts/import-prototype.mjs`).
- Two builds: production (English pages and guides, leak guard) and review (drafts, translations, Feedback tab, noindex).
- Staging: Cloudflare Pages `kcbs-review`, behind Cloudflare Access email code (sign-in page branded only "Review Site"); deployed only by the manual "Deploy review site" workflow.
- Backend: `kcbs-review` Worker + KV for reviewer comments (review site only).
- Production (planned): GitHub Pages on kcbs.us. Repo: github.com/thirstypig/kcbs-marketing (public), moving to a KCBS organization.


## URLs

- Staging (login required): https://marketing.thejudgetool.com
- Production (future): https://kcbs.us
- Member portal (not this repo): https://mms.kcbs.us

## Shipped (last 60 days)

- PRs 1–9: Astro site, two builds with leak guard, blog permission gate, collaboration checks, guides for collaborators and reviewers, official logo, staging on Cloudflare with Access login.
- PRs 10–12: Feedback tab (comments and pins) and its Worker.
- PRs 13–15: Kent Hayes's adapted articles, Bullsheet photos, advertisers page and reviewer questions (all review-only).
- PR 16: prototype v19 imported (Organizers page, search, 97 review-only Bullsheet drafts, unreviewed de/ja/es translations); staging redeployed 2026-12-18.
- PR 17: this STATUS.md and the rule to keep it current.
- Review tab (review site): page status, recorded approvals by named approvers (jimmychang316 for now), Preview, /questions/ page.
- "What's changed" page (review site, `/changes/`): finished work by date, collapsible, linked from the Review tab; backfilled for PRs 1–22; credits the reviewer comment behind a change (looked up behind sign-in). Every site PR must add an entry (Build check; label `no-changelog` to skip).
- Reviewer questions are multiple choice (review site): pick an answer (one marked Suggested) plus an optional comment, in the Feedback panel or on /questions/; every answer shows who gave it; latest answer per person counts. 8 questions (Claude's draft choices, shipped as-is by Jimmy's call). Every question carries the date asked and why we ask (required by the build).


## In progress

- Nothing open.


## Open bugs / known issues

- Email signup posts to a placeholder (no provider chosen).
- No blog post has KCBS permission yet, so the production blog is empty.
- Translations are unchecked by fluent speakers.
- Approvers: only Jimmy so far. KCBS approvers are added when named (Worker setting + sign-in list).
- Since PR 16, guide edits made in the repo are lost at the next import; change the prototype instead.


## Next phases (in order)

1. Collaborator (Patrick): staging login and updated guides done 2026-12-18. Still to do: GitHub invite, then require 1 approval per PR.
2. KCBS permission for blog posts (plus writer and pitmaster sign-off for adapted ones).
3. Pick an email provider.
4. Repo transfer to KCBS, then board approval and launch on kcbs.us.


## Decisions changed recently

- 2026-12-18: the prototype wins over hand-built pages; all four languages go on staging, marked unreviewed.
- 2026-12-18: adapted articles are a separate blog type needing three sign-offs; any ads are KCBS-sold sponsor slots.

