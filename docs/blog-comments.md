# Blog comments

Our own comments under each blog post, with no outside branding. Decided by Jimmy 2026-12-22, build
approved 2026-12-29. **Built, not live.** Moderator: Patrick (Jimmy, 2026-12-29; to be confirmed with him).

## How it works
- A reader leaves a name, an email (never shown) and a comment. It appears after a moderator approves it.
- Moderators approve, reject or delete at `/api/comments/admin`, signed in through Cloudflare Access
  with an email in the `MODERATORS` list.
- Against spam: Cloudflare Turnstile (checked on the server), a hidden field only bots fill in,
  5 tries an hour per sender, and a person approving every comment.
- Stored in Cloudflare D1. IP addresses are stored only as a scrambled code, for the hourly limit; expired
  codes are cleared the next time someone comments.

## Where the code is
| Path | What |
|---|---|
| `comments/src/` | The `kcbs-comments` Worker and the moderators' page |
| `comments/schema.sql` | The database |
| `src/components/Comments.astro` | The comment box, on every blog post |
| `src/site.config.ts` | `COMMENTS` (off unless the build sets `COMMENTS=on`) and the Turnstile key |

## To put it on the review site (each step needs the owner's OK)
1. Create the D1 database `kcbs-comments`, run `comments/schema.sql`, and put its ID in `comments/wrangler.toml`.
2. Create a Turnstile widget for marketing.thejudgetool.com. Its public key goes in `src/site.config.ts`.
3. Set the secrets listed in `comments/wrangler.toml`, then deploy the Worker.
4. Turn on `COMMENTS=on` in `deploy-review.yml` and run **Deploy review site**.
5. Post, approve and delete one real comment.

## Before the public launch
- The public site must send `/api/comments*` to the Worker, which needs its domain on Cloudflare. Confirm this with whoever
  hosts kcbs.us before relying on it.
- Cloudflare Access must cover `/api/comments/admin*` on that domain, and only that path. Update `SITE_ORIGIN` and `ACCESS_AUD`.
- Add a line to the privacy policy: we store the commenter's name, email and comment.
- Choose an email provider for "a comment is waiting" emails (optional; the Worker supports Resend).
- Name a backup moderator.
