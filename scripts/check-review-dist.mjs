// Check for the REVIEW build (npm run build:review): every HTML page must carry
// <meta name="robots" content="noindex, nofollow">, and robots.txt must block crawlers.
//   node scripts/check-review-dist.mjs dist
import { existsSync, readFileSync } from 'node:fs';
import { relative, sep } from 'node:path';
import { files, hasNoindexNofollow } from './dist-files.mjs';

export function checkReviewDist(dir) {
  const problems = [];
  let pages = 0;
  for (const f of files(dir, (n) => n.endsWith('.html'))) {
    pages++;
    const html = readFileSync(f, 'utf8');
    const rel = relative(dir, f).split(sep).join('/');
    if (!hasNoindexNofollow(html)) problems.push(`${rel}: no noindex, nofollow robots tag`);
    if (!html.includes('data-site-mode="review"')) problems.push(`${rel}: not a review build page`);
  }
  if (!/^Disallow: \/$/m.test(readFileSync(`${dir}/robots.txt`, 'utf8'))) problems.push('robots.txt: does not block crawlers');
  const headers = existsSync(`${dir}/_headers`) ? readFileSync(`${dir}/_headers`, 'utf8') : '';
  if (!/X-Robots-Tag: noindex, nofollow/.test(headers)) problems.push('_headers: missing X-Robots-Tag noindex header for Cloudflare Pages');
  for (const t of ['_review/feedback.js', '_review/feedback.css', '_review/questions.json'])
    if (!existsSync(`${dir}/${t}`)) problems.push(`${t}: review tool missing from the review build`);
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
