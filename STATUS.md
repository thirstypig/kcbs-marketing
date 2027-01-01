# KCBS marketing site: status

Last updated: 2026-12-31

## One-line description

The new public marketing website for the Kansas City Barbeque Society (KCBS), built as a static Astro site.

## Scope / positioning

For people who might compete, judge, organize, join or partner with KCBS: explains KCBS and sends people to join, find a contest or a judging class. NOT the member portal (MemberLeap); it only links there, with UTM tags. Replacing kcbs.us needs board approval (target March 2027). Patrick owns the project; Jimmy helps.


## Stack & hosting

- Astro 7.3.8 (pinned), static. Pages are imported from the designer's prototype (`scripts/import-prototype.mjs`).
- Two builds: production (English pages and guides, leak guard) and review (drafts, translations, Nodding review tools, noindex).
- Staging: Cloudflare Pages `kcbs-review` behind Cloudflare Access email code; deployed only by the manual "Deploy review site" workflow.
- Review tools: Nodding (nodding.pasadenaworks.com, site key `judgetool-marketing`) for comments, pins, bugs, questions and approvals.
- Production (planned): GitHub Pages on kcbs.us. Repo: github.com/thirstypig/kcbs-marketing (public), moving to a KCBS organization.


## URLs

- Staging (login required): https://marketing.thejudgetool.com
- Production (future): https://kcbs.us
- Member portal (not this repo): https://mms.kcbs.us

## Shipped (last 60 days)

- PRs 1–12: Astro site, two builds with leak guard, blog permission gate, collaboration checks, guides (PDF), staging behind a login.
- PRs 13–15: Kent Hayes's adapted articles and the advertisers page (review-only).
- PR 16: prototype v19 imported (Organizers, search, 97 Bullsheet drafts, de/ja/es). Pages change only via the prototype.
- PRs 21–25: reviewer questions (/questions/, now 7) and the "What's changed" log (/changes/).
- PRs 27–29: review tools switched to Nodding, live 2026-12-21; Access team renamed `marketingbbq`, then `pasadenaworks` (2026-12-23, old Worker's setting changed with it); old Worker read-only.
- PR 31: Bullsheet photos removed from our story drafts.
- PR 32: Nodding review fixes (leak guard catches Nodding; tests never contact it).
- PR 35: design review fixes on /questions/, /changes/ and blog drafts.
- /questions/ links to Nodding's Questions page (`?nodding=questions`), where reviewers answer everything together (needs Nodding PR 112 live first, then a review-site deploy).
- /questions/ shows each signed-in reviewer only their own questions, from Nodding; question text is no longer in the site or the repo (needs a review-site deploy).

- PR 40: prototype v35 imported (Contest types page, no cook membership requirement, chicken skin article removed, 24 KCBS documents in `public/files/`, email signup hidden).
- PR 42: the panel's version line also shows a build number, which is GitHub's own count of publishes ("Version 35 · Build 19"). Nodding shows the line since 2026-12-30.
- PR 41: review links removed from the bottom of every page (the pages hold only the prototype's design). Tags give Nodding's panel the version, update time and What's changed link; the panel shows them once nodding PR 107 is published.

## In progress

- Blog comments (our own, moderated, on Cloudflare): built, switched off, not deployed. Setup steps: `docs/blog-comments.md`.
- Old `kcbs-review` Worker is kept read-only until about 2027-01-04; then Jimmy decides whether to delete it.


## Open bugs / known issues

- Commenting and approving in Nodding have not been tried by a person since the switch.
- The Nodding admin may still list the retired photo-credit question.
- Email signup is hidden until an email provider is chosen.
- No blog post has KCBS permission yet, so the production blog is empty.
- Translations are unchecked by fluent speakers.


## Next phases (in order)

1. Patrick: GitHub invite (needs their username), then require 1 approval per PR; decisions from the meeting notes (approvers, reviewers, question answers).
2. KCBS permission for blog posts (plus writer and pitmaster sign-off for adapted ones).
3. Pick an email provider.
4. Repo transfer to KCBS, then board approval and launch on kcbs.us.


## Decisions changed recently

- 2026-12-21: no Bullsheet photos in our own story drafts (reverses 2026-12-18); the prototype's photos stay.
- 2026-12-21: Nodding replaces the custom review tools; approvers, reviewers and live questions are set in the Nodding admin.
- 2026-12-18: Patrick owns the project; Jimmy helps.
- 2026-12-18: the prototype wins over hand-built pages; all four languages go on staging, marked unreviewed.
- 2026-12-18: adapted articles are a separate blog type needing three sign-offs; any ads are KCBS-sold sponsor slots.

