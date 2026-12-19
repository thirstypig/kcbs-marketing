// Build check: a pull request that changes what reviewers can see must add an entry to
// review/changelog.json (the review site's "What's changed" page, /changes/).
// Skipped in CI when the PR has the label `no-changelog`.
//   node scripts/check-changelog.mjs                 compares HEAD with origin/main (or $BASE_REF)
//   node scripts/check-changelog.mjs --files a,b     checks the given file list (tests)
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const LOG = 'review/changelog.json';
const SITE = ['src/', 'review/', 'public/', 'worker/', 'drafts/'];

export const needsEntry = (files) => files.some((f) => SITE.some((p) => f.startsWith(p)));

function changedFiles() {
  const i = process.argv.indexOf('--files');
  if (i > 0) return (process.argv[i + 1] || '').split(',').filter(Boolean);
  const base = process.env.BASE_REF || 'origin/main';
  return execFileSync('git', ['diff', '--name-only', `${base}...HEAD`], { encoding: 'utf8' }).split('\n').filter(Boolean);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = changedFiles();
  if (needsEntry(files) && !files.includes(LOG)) {
    console.error(`This change touches the site but adds nothing to ${LOG} (the "What's changed" page).\n` +
      'Add an entry in plain words for reviewers, or, if reviewers will notice nothing, add the PR label no-changelog.');
    process.exit(1);
  }
  console.log(needsEntry(files) ? 'change log updated' : 'no site files changed; no change log entry needed');
}
