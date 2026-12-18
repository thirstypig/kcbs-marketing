# Review site on Cloudflare: one-time setup

This moves `marketing.thejudgetool.com` from GitHub Pages (public, production build) to
Cloudflare Pages (review build, behind an email one-time-code login). Cost: $0
(Cloudflare Pages free plan; Cloudflare Access free for up to 50 users).

Do the steps **in this order**. The login goes on *before* the domain moves, so the review
site is never reachable at `marketing.thejudgetool.com` without signing in.

| Step | Who | What |
|---|---|---|
| 1 | Jimmy | Create a Cloudflare API token that can only deploy Pages |
| 2 | Jimmy | Store it as a GitHub secret (it never goes in chat or the repo) |
| 3 | Jimmy or Claude | Run "Deploy review site" once: creates `kcbs-review.pages.dev` |
| 4 | Jimmy | Turn on the email-code login (Cloudflare Access) |
| 5 | Claude | Check that the login appears and pages are hidden from search |
| 6 | Jimmy | Point `marketing.thejudgetool.com` at the review site |
| 7 | Claude | Retire the GitHub Pages deploy (separate small PR) |

## 1. API token (Cloudflare dashboard)

1. dash.cloudflare.com → your profile icon (top right) → **My Profile** → **API Tokens** →
   **Create Token** → **Custom token: Get started**.
2. Token name: `kcbs-review deploy (GitHub Actions)`.
3. Permissions: **Account** · **Cloudflare Pages** · **Edit**. Nothing else.
4. Account Resources: **Include** · your account.
5. **Continue to summary** → **Create Token**. Copy the token. Cloudflare shows it only once.

## 2. GitHub secret

In Terminal, from the project folder:

```sh
gh secret set CLOUDFLARE_API_TOKEN -R thirstypig/kcbs-marketing
```

It asks for the value: paste the token and press Enter. (Or on GitHub: repository
**Settings → Secrets and variables → Actions → New repository secret**, name
`CLOUDFLARE_API_TOKEN`.) Close the Cloudflare page afterwards; the token is not needed again.

## 3. First deploy

GitHub → **Actions** → **Deploy review site** → **Run workflow** (branch `main`) → **Run workflow**.
It builds the review site, checks every page is hidden from search engines, creates the
Cloudflare Pages project `kcbs-review` the first time, and uploads. About two minutes.

Between this step and step 4, `kcbs-review.pages.dev` is reachable without a login. It
contains nothing that isn't already in the public GitHub repository (the drafts are
committed), and no review tools yet. Do step 4 straight after.

## 4. Email-code login (Cloudflare Zero Trust)

Three addresses must end up behind the login: `kcbs-review.pages.dev`, every per-deploy
address `*.kcbs-review.pages.dev`, and `marketing.thejudgetool.com`. Cloudflare's own route
for the first two goes through the Pages project settings (from Cloudflare's
"Pages known issues" page). Menu names may differ slightly; step 5 checks the result.

**4a. Turn on Zero Trust (first time only).** dash.cloudflare.com → **Zero Trust**. Pick a
team name (e.g. `kcbs-review`) and the **Free** plan. Cloudflare may ask for a card; the
Free plan is $0 for up to 50 users.

**4b. Protect the per-deploy addresses.** **Workers & Pages → kcbs-review → Settings →
General → Enable access policy.** This creates an Access application for
`*.kcbs-review.pages.dev`.

**4c. Protect `kcbs-review.pages.dev` itself.**
1. Next to the access policy, select **Manage**. In **Access → Applications**, open the
   kcbs-review application → **Configure**.
2. Under **Public hostname**, delete the `*` in the **Subdomain** field. Rename the
   application to `KCBS review site` (Cloudflare may refuse the old name). **Save**.
3. Back in **Workers & Pages → kcbs-review → Settings → General**, select **Enable access
   policy** again. There are now two applications: one for `kcbs-review.pages.dev` and one
   for `*.kcbs-review.pages.dev`.

**4d. Add the real address and set who may sign in.** In **Access → Applications**, open
`KCBS review site`:
1. **Add public hostname**: `marketing.thejudgetool.com`.
2. Session duration: **24 hours**.
3. Policies: edit the policy (or add one): action **Allow**, **Include → Emails →**
   `jimmychang316@gmail.com`. Later reviewers are added here.
4. Login methods: **One-time PIN**. **Save**.
5. Open the second application (`*.kcbs-review.pages.dev`) and give it the same policy.

## 5. Check (Claude)

Claude opens `kcbs-review.pages.dev` and the latest per-deploy address, without signing in:
both must redirect to the Cloudflare sign-in page. Then you sign in once with the code to
confirm it works.

## 6. Move the domain (Cloudflare dashboard)

**Workers & Pages → kcbs-review → Custom domains → Set up a custom domain →**
`marketing.thejudgetool.com`. Cloudflare offers to replace the existing `marketing` record
(which points at GitHub): confirm. The record becomes a proxied CNAME to
`kcbs-review.pages.dev`; it must stay proxied (orange cloud) for the login to work.
The certificate is issued in a few minutes.

## 7. Retire GitHub Pages (Claude, separate PR)

Remove `public/CNAME`, stop the GitHub Pages deploy, and remove the custom domain in GitHub's
Pages settings. The production build is still checked on every pull request; it goes live
on kcbs.us at launch.

## Afterwards: how deploys work

Merging a pull request no longer changes the review site by itself. To publish what's on
`main`, press **Run workflow** on **Deploy review site** (or ask Claude to start it).
