// Which version of the site this is and when it was last published. Review build only: the line at the
// bottom of every page, and the tags Nodding's panel reads (nodding-release, nodding-updated).
// The version number comes from the prototype's file name, e.g. kcbs-complete-site-v35.html.
import source from '../prototype/source.json';

const n = /-v(\d+)\.html$/.exec(source.file)?.[1];
export const RELEASE = n ? `Version ${n}` : '';

// The site is built each time it's published, so the build time is when it was updated.
const now = new Date();
export const UPDATED = now.toISOString();
// Kansas City time, like the dates on /changes/.
export const UPDATED_TEXT = new Intl.DateTimeFormat('en-US', {
  year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Chicago', timeZoneName: 'short',
}).format(now).replace(/\u202f/g, ' ');
