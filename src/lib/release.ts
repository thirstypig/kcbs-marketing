// Which version of the site this is and when it was last published. Review build only: the tags
// Nodding's panel reads (nodding-release, nodding-updated).
// The version number comes from the prototype's file name, e.g. kcbs-complete-site-v35.html.
// The build number is GitHub's own count of publishes (the Deploy review site runs), so it goes up by
// itself each time. A build on someone's computer has none.
import source from '../prototype/source.json';

const n = /-v(\d+)\.html$/.exec(source.file)?.[1];
const build = process.env.GITHUB_WORKFLOW === 'Deploy review site' ? process.env.GITHUB_RUN_NUMBER : undefined;
export const RELEASE = [n && `Version ${n}`, build && `Build ${build}`].filter(Boolean).join(' · ');

// The site is built each time it's published, so the build time is when it was updated.
export const UPDATED = new Date().toISOString();
