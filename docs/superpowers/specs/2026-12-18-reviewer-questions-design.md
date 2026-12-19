# Reviewer questions: multiple choice, with who answered

Design, 2026-12-18. Agreed with Jimmy in conversation; calls marked *(Claude's call)* were not
discussed and may be corrected.

## Why

KCBS has open decisions the site depends on (sponsor spots, photo credits, labels). Jimmy wants
reviewers to settle them on the review site, quickly, with every answer tied to the signed-in
person. Today a reviewer answers by typing a Feedback comment that starts "Q1:". That is slow, and
nothing counts the answers.

## Goals

1. Each question has **2–4 choices**. One may be marked **Suggested** (the expected or recommended
   answer). Every question also has an optional **comment box**.
2. **Who answered is always known and shown.** The Worker takes the email from the verified
   Access token (as for comments and approvals); the browser never says who answered. Everyone
   sees every answer with the person's email and the time.
3. **Answer in both places** (Jimmy): in the Feedback panel on the page the question is about,
   and on `/questions/`. Both show the same answers.
4. **Latest answer counts** (Jimmy): each person has one current answer per question. Answering
   again replaces it in the counts; earlier answers stay visible as history.
5. **Answers are visible right away** (Jimmy), with a count per choice, e.g.
   "Wait until after launch: 2 · Sell at launch: 1".

## Non-goals

- No closing or locking a question, no deadline, no notifications.
- No editing or deleting answers (a new answer replaces the old one in the counts).
- No admin screen for writing questions: they live in `review/questions.json`, edited by PR.
- Nothing here reaches production (review build only; leak guard and `compare:production` as before).

## Anti-goals

- An answer attributed to someone who didn't give it.
- Answers moving to the wrong question when the question list is edited.
- Any change to Patrick's prototype v19 files or to page content/layout (same rule as the Review tab).
- Cost above $0 or a new Cloudflare service.

## Approaches

- **A. Answers as their own Worker entries (chosen by Jimmy).** New `/answers` route in the
  existing kcbs-review Worker; append-only KV entries like comments and approvals.
- B. Answers as Feedback comments ("Q1: [choice] note"), no Worker change. Rejected: counting
  depends on parsing text; "latest per person" is fragile; renamed choices break counts.
- C. External form (Google Forms). Ruled out: it cannot know who is signed in.

## How it works

### Question file: `review/questions.json`

Each question gets a **permanent id** (lowercase letters, digits, hyphens, ≤ 40 characters), so
answers stay with their question when the list is reordered or edited. Choices also get ids, so
rewording a choice's label keeps its answers.

```json
{
  "/advertisers/": [
    { "id": "ads-launch",
      "text": "Should the new site sell sponsor spots at launch, or wait until after launch?",
      "choices": [
        { "id": "launch", "label": "Sell at launch" },
        { "id": "wait", "label": "Wait until after launch", "suggested": true }
      ] }
  ]
}
```

- At most one choice per question is `suggested` *(Claude's call)*. A question may have none.
- Every question automatically gets a last choice **"Something else (say in the comment)"**
  (id `other`) *(Claude's call: the comment box then always has a home)*. Choosing it requires a comment.
- **Nothing is preselected** *(Claude's call)*. The Suggested choice is labeled, not ticked, so
  every saved answer is a deliberate pick. A reviewer who agrees clicks it and Save.
- A build-time check fails the review build on a bad file: missing/duplicate ids, fewer than 2
  choices, more than one suggested *(Claude's call)*.
- **Rule: change the id when the meaning changes** *(Claude's call)*. Rewording that keeps the
  meaning keeps the id, so answers stay. A question or choice that now means something else gets a
  new id, so old answers don't silently count toward it. Answers to an id no longer in the file are
  hidden from the counts but listed under "Answers to an earlier version of this question".
  Written in the collaborator guide and in a comment beside the build check.
- The old plain-string format is dropped. No "Q1:" answers exist in storage (checked 2026-12-18),
  so nothing needs moving.

### Worker: `/_review/api/answers`

- `GET ?thread=/advertisers/` → all answer entries for that page, newest first.
- `POST { thread, question, choice, comment? }` → saves `{ id, thread, question, choice, comment,
  email (from token), createdAt }` under `q:<thread>:<newestFirst>:<id>`. Same origin, JSON and
  size checks as comments.
- The Worker checks `question` and `choice` are well-formed ids, not that they exist in
  questions.json *(Claude's call: the Worker doesn't read site files; the page ignores answers to
  unknown questions)*. Comment ≤ 2000 characters.
- Per-page cap 200 answer entries, the same as comments (409 past it) *(Claude's call: the
  Worker reads at most the newest 200 entries per page, one KV read each, which keeps cost at $0;
  6 questions × a handful of reviewers × some changes of mind stays far below)*.

### Showing answers (both places use one shared script)

For each question:
- the choices as radio buttons, the Suggested one labeled "Suggested";
- the comment box and **Save answer**;
- counts per choice, from each person's latest answer;
- the list of current answers: `email · choice · "comment" · time`, the viewer's own marked "you";
- an "Earlier answers" line per person who changed their mind.

When a reviewer has answered, their current choice and comment are filled in, so changing it is
pick-and-save. The new answer shows at once (KV listings can lag ~60 s; same approach as status).
All text is set with `textContent`.

- **Feedback panel:** the questions block (already there, by page path) becomes this form.
- **`/questions/`:** every page's questions with the same form, grouped by page, linking to the page.
- Off marketing.thejudgetool.com (local dev, pages.dev) the questions show read-only with
  "Answers work only on marketing.thejudgetool.com, after signing in."

### Docs

Reviewer guide and collaborator guide (PDFs), `docs/review-site-setup.md`, CLAUDE.md `review/` row,
STATUS.md: update for the new answering and the questions.json format.

## Questions and choices (Claude's draft; ships as-is, Jimmy 2026-12-18)

Suggested answers are Claude's guesses from the site and the board brief, not KCBS positions.
Jimmy chose to ship them as they are and fix wording later; a later change of meaning follows the
"change the id" rule above.
The fifth advertisers question asked two things; it is split in two.

| Page | id | Question | Choices (★ = Suggested) |
|---|---|---|---|
| /advertisers/ | ads-launch | Should the new site sell sponsor spots at launch, or wait until after launch? | Sell at launch · ★ Wait until after launch · Decide at the board meeting |
| /advertisers/ | ads-pages | Which pages should carry a sponsor spot? | ★ Blog posts and contest calendar · All four (home, blog, guides, calendar) · Home page only · None for now |
| /advertisers/ | ads-bundle | Should a Bullsheet ad come with a website spot as a bundle, or be sold separately? | ★ Bundle, with a website-only option · Bundle only · Separately only |
| /advertisers/ | ads-calendar | Most Bullsheet advertisers are contest organizers. Would a featured listing on the contest calendar serve them better than a banner? | ★ Featured listing · Banner · Offer both |
| /advertisers/ | ads-owner | Who at KCBS sells and approves website ads? | Marketing staff · Executive director · A board committee (no Suggested) |
| /advertisers/ | ads-consent | Must an advertiser agree before their Bullsheet ad appears on the website? | ★ Yes, ask each advertiser first · No, the Bullsheet contract covers it · Check the contract first |
| /blog/ | blog-credit | Bullsheet photos are credited "Photo: The Bullsheet, month year". Is that the credit KCBS wants? | ★ Keep "Photo: The Bullsheet, month year" · Name the photographer when known · Ask the Bullsheet editor |
| /blog/ | blog-adapted | Some stories are "Adapted from The Bullsheet" (rewritten, with the original writer credited). Is that label clear to readers? | ★ Yes, it's clear · Needs clearer wording · Don't publish adapted stories |

Every question also gets "Something else (say in the comment)".

## Left to the builder

Markup and styling of the form (match the Feedback panel), the shared script's structure, test
layout, exact error wording.
