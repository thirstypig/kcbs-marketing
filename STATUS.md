# KCBS marketing site: status

Last updated: 2026-12-21

## One-line description

The new public marketing website for the Kansas City Barbeque Society (KCBS), built as a static Astro site.

## Scope / positioning

For people who might compete, judge, organize, join or partner with KCBS: explains KCBS and sends people to join, find a contest or a judging class. NOT the member portal (MemberLeap); it only links there, with UTM tags. Replacing kcbs.us needs board approval (target March 2027). Patrick owns the project; Jimmy helps.


## Stack & hosting

- Astro 7.3.8 (pinned), static. Pages are imported from the designer's prototype (`scripts/import-prototype.mjs`).
- Two builds: production (English pages and guides, leak guard) and review (drafts, translations, Nodding review tools, noindex).
- Staging: Cloudflare Pages `kcbs-review` behind Cloudflare Access email code; deployed only by the manual "Deploy review site" workflow.
- Review tools: Nodding (nodding.pasadenaworks.com, site key `judgetool-marketing`) for comments, pins, bugs, questions and approvals. The old `kcbs-review` Worker + KV is read-only for two weeks after the switch.
- Production (planned): GitHub Pages on kcbs.us. Repo: github.com/thirstypig/kcbs-marketing (public), moving to a KCBS organization.


## URLs

- Staging (login required): https://marketing.thejudgetool.com
- Production (future): https://kcbs.us
- Member portal (not this repo): https://mms.kcbs.us

## Shipped (last 60 days)

- PRs 1–12: Astro site, two builds with leak guard, blog permission gate, collaboration checks, guides (PDF), KCBS logo, staging on Cloudflare with Access login, Feedback tab (comments, pins) and its Worker.
- PRs 13–15: Kent Hayes's adapted articles, Bullsheet photos, advertisers page (all review-only).
- PR 16: prototype v19 imported (Organizers, search, 97 Bullsheet drafts, de/ja/es); re-checked identical 2026-12-18. Pages change only via the prototype.
- PR 17: this file.
- PR 21: Review tab: page status, approvals by named approvers (Jimmy only so far), Preview, /questions/.
- PRs 22, 24: reviewer questions are multiple choice, attributed, latest answer counts; each shows date asked and why. 8 questions, choices and reasons drafted by Claude.
- PR 23: "What's changed" (/changes/): finished work by date, collapsible; every site PR must add an entry (label `no-changelog` to skip).
- PR 25: review tool fixes.


## In progress

- Switch from the old review kit to Nodding (branch `jimmy/nodding-swap`).


## Open bugs / known issues

- Email signup posts to a placeholder (no provider chosen).
- No blog post has KCBS permission yet, so the production blog is empty.
- Translations are unchecked by fluent speakers.


## Next phases (in order)

1. Patrick: GitHub invite (Monday), then require 1 approval per PR; decisions from the meeting notes (approvers, reviewers, question answers).
2. KCBS permission for blog posts (plus writer and pitmaster sign-off for adapted ones).
3. Pick an email provider.
4. Repo transfer to KCBS, then board approval and launch on kcbs.us.


## Decisions changed recently

- 2026-12-18: Patrick owns the project; Jimmy helps.
- 2026-12-18: every reviewer question carries the date asked and why we ask; every site PR adds a "What's changed" entry.
- 2026-12-18: the prototype wins over hand-built pages; all four languages go on staging, marked unreviewed.
- 2026-12-18: adapted articles are a separate blog type needing three sign-offs; any ads are KCBS-sold sponsor slots.

