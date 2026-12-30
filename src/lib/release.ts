// Which version of the site this is and when it was last published. Review build only: the tags
// Nodding's panel reads (nodding-release, nodding-updated).
// The version number comes from the prototype's file name, e.g. kcbs-complete-site-v35.html.
import source from '../prototype/source.json';

const n = /-v(\d+)\.html$/.exec(source.file)?.[1];
export const RELEASE = n ? `Version ${n}` : '';

// The site is built each time it's published, so the build time is when it was updated.
export const UPDATED = new Date().toISOString();
