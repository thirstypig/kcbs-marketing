// Check for the REVIEW build (npm run build:review): every HTML page must carry
// <meta name="robots" content="noindex, nofollow">, and robots.txt must block crawlers.
//   node scripts/check-review-dist.mjs dist
import { existsSync, readFileSync } from 'node:fs';
import { relative, sep } from 'node:path';
import { files, hasNoindexNofollow } from './dist-files.mjs';

// The review tools: Nodding's one-line embed, for this site's key.
const NODDING_TAG = '<script src="https://nodding.pasadenaworks.com/v1/nodding.js" data-site="judgetool-marketing" defer></script>';

export function checkReviewDist(dir) {
  const problems = [];
  let pages = 0;
  for (const f of files(dir, (n) => n.endsWith('.html'))) {
    pages++;
    const html = readFileSync(f, 'utf8');
    const rel = relative(dir, f).split(sep).join('/');
    if (!hasNoindexNofollow(html)) problems.push(`${rel}: no noindex, nofollow robots tag`);
    if (!html.includes('data-site-mode="review"')) problems.push(`${rel}: not a review build page`);
    if (!html.includes(NODDING_TAG)) problems.push(`${rel}: no Nodding review script`);
  }
  if (!/^Disallow: \/$/m.test(readFileSync(`${dir}/robots.txt`, 'utf8'))) problems.push('robots.txt: does not block crawlers');
  const headers = existsSync(`${dir}/_headers`) ? readFileSync(`${dir}/_headers`, 'utf8') : '';
  if (!/X-Robots-Tag: noindex, nofollow/.test(headers)) problems.push('_headers: missing X-Robots-Tag noindex header for Cloudflare Pages');
  // Questions are for named reviewers only: they come from Nodding after sign-in, never from a file here.
  if (existsSync(`${dir}/_review/questions.json`)) problems.push('_review/questions.json: every reviewer could read it (questions belong in Nodding)');
  if (!existsSync(`${dir}/_review/questions-page.js`)) problems.push('_review/questions-page.js: missing from the review build');
  // The old review kit was replaced by Nodding (2026-12): its scripts must not come back.
  for (const t of ['_review/feedback.js', '_review/review.js'])
    if (existsSync(`${dir}/${t}`)) problems.push(`${t}: old review kit file in the review build`);
  return { pages, problems };
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop());
if (isMain) {
  const dir = process.argv[2] || 'dist';
  const { pages, problems } = checkReviewDist(dir);
  if (problems.length || pages === 0) {
    console.error(pages === 0 ? `review check: no HTML pages in ${dir}` : 'Review site pages that are not hidden from search engines:');
    for (const p of problems) console.error(`  ${p}`);
    process.exit(1);
  }
  console.log(`review check: all ${pages} pages have noindex, nofollow; robots.txt blocks crawlers; _headers sends X-Robots-Tag`);
}
