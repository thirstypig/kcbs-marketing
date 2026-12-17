// Staging lives on marketing.thejudgetool.com. It must NOT be indexed:
// the real home is kcbs.us, and Google indexing this copy first would make
// the staging domain compete with KCBS's own domain at launch.
// Flip to true only when the site is served from kcbs.us.
export const INDEXABLE = false;
