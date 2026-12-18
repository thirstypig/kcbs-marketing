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
- Staging: Cloudflare Pages `kcbs-review`, behind Cloudflare Access email code; deployed only by the manual "Deploy review site" workflow.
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


## In progress

- PR 16 (`jimmy/v19-import`, checks passed, waiting for "merge 16"): imports prototype v19, with a new Organizers page, search, 97 review-only Bullsheet drafts, and unreviewed de/ja/es translations. Staging is redeployed after the merge.


## Open bugs / known issues

- Email signup posts to a placeholder (no provider chosen).
- No blog post has KCBS permission yet, so the production blog is empty.
- Translations are unchecked by fluent speakers.
- Since PR 16, guide edits made in the repo are lost at the next import; change the prototype instead.


## Next phases (in order)

1. Merge PR 16 and redeploy staging.
2. Invite the collaborator; require 1 approval per PR.
3. KCBS permission for blog posts (plus writer and pitmaster sign-off for adapted ones).
4. Pick an email provider.
5. Repo transfer to KCBS, then board approval and launch on kcbs.us.


## Decisions changed recently

- 2026-12-18: the prototype wins over hand-built pages; all four languages go on staging, marked unreviewed.
- 2026-12-18: adapted articles are a separate blog type needing three sign-offs; any ads are KCBS-sold sponsor slots.

