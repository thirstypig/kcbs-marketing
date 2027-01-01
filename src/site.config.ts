// Staging lives on marketing.thejudgetool.com. It must NOT be indexed:
// the real home is kcbs.us, and Google indexing this copy first would make
// the staging domain compete with KCBS's own domain at launch.
// Flip to true only when the site is served from kcbs.us.
export const INDEXABLE = false;

// Comments under blog posts (docs/blog-comments.md). Off until the kcbs-comments Worker is live:
// a build turns them on with COMMENTS=on. The key is Cloudflare's public test key, which always
// passes; replace it with the real widget's key when the Worker is set up.
export const COMMENTS = process.env.COMMENTS === 'on';
export const TURNSTILE_SITE_KEY = process.env.TURNSTILE_SITE_KEY || '1x00000000000000000000AA';
