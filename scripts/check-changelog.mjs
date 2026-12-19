// Build check: a pull request that changes what reviewers can see must add an entry to
// review/changelog.json (the review site's "What's changed" page, /changes/).
// Skipped in CI when the PR has the label `no-changelog`.
//   node scripts/check-changelog.mjs                 compares HEAD with origin/main (or $BASE_REF)
//   node scripts/check-changelog.mjs --files a,b     checks the given file list (tests)
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const LOG = 'review/changelog.json';
const SITE = ['src/', 'review/', 'public/', 'worker/', 'drafts/'];

export const needsEntry = (files) => files.some((f) => SITE.some((p) => f.startsWith(p)));
// True when the head log has an entry the base log doesn't (new or edited), so touching the
// file without saying anything doesn't count.
export const addsEntry = (base, head) => {
  const seen = new Set(base.map((x) => JSON.stringify(x)));
  return head.some((x) => !seen.has(JSON.stringify(x)));
};

const readLog = (ref) => {
  try {
    const text = ref ? execFileSync('git', ['show', `${ref}:${LOG}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }) : readFileSync(LOG, 'utf8');
    return JSON.parse(text);
  } catch { return []; }
};

function changedFiles() {
  const i = process.argv.indexOf('--files');
  if (i > 0) return (process.argv[i + 1] || '').split(',').filter(Boolean);
  const base = process.env.BASE_REF || 'origin/main';
  return execFileSync('git', ['diff', '--name-only', `${base}...HEAD`], { encoding: 'utf8' }).split('\n').filter(Boolean);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = changedFiles();
  const listed = process.argv.includes('--files');
  const added = files.includes(LOG) && (listed || addsEntry(readLog(process.env.BASE_REF || 'origin/main'), readLog(null)));
  if (needsEntry(files) && !added) {
    console.error(`This change touches the site but adds no entry to ${LOG} (the "What's changed" page).\n` +
      'Add an entry in plain words for reviewers, or, if reviewers will notice nothing, add the PR label no-changelog.');
    process.exit(1);
  }
  console.log(needsEntry(files) ? 'change log updated' : 'no site files changed; no change log entry needed');
}
