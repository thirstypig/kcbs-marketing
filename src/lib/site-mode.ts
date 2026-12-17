// One codebase, two builds:
//   production (default)      — the site as it will launch: no review tools, no drafts.
//   review (SITE_MODE=review) — the client-review staging site: review tools, blog drafts,
//                               noindex everywhere and a robots.txt that blocks crawlers.
// Never import review-only code from a page without checking REVIEW first.
export const REVIEW = process.env.SITE_MODE === 'review';
