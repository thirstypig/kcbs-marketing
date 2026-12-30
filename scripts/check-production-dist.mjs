// Leak guard for the PRODUCTION build (npm run build, and the GitHub Pages deploy).
// Fails if anything from the review site would be published: review markers, review
// scripts, draft banners, or a page for any blog draft in drafts/blog/.
//   node scripts/check-production-dist.mjs dist
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { relative, sep } from 'node:path';
import { files } from './dist-files.mjs';

export const MARKERS = [
  ['data-site-mode="review"', 'review-mode marker'],
  ['/_review/', 'review script or page'],
  ['DRAFT, review site only', 'blog draft banner'],
  ['data-review', 'review annotation'],
  ['PROPOSAL', 'proposal tag'],
  ['class="draft-flag"', "prototype's draft flag"],
  ['Unreviewed translation', 'translation banner'],
  ['nodding.pasadenaworks.com', 'Nodding review script'],
  ['nodding-version', 'review page version'],
  ['nodding-release', 'review site version'],
  ['nodding-updated', 'review site update time'],
  ['nodding-changes', 'review change log link'],
];

export function checkProductionDist(dir, draftsDir = 'drafts/blog') {
  const problems = [];
  let pages = 0;
  for (const f of files(dir)) {
    const rel = relative(dir, f).split(sep).join('/');
    if (rel.startsWith('_review/')) { problems.push(`${rel}: review file in production`); continue; }
    if (rel === '_headers') { problems.push('_headers: review-site headers file in production'); continue; }
    if (/^(de|ja|es)\//.test(rel) || /^search\/(de|ja|es)\.json$/.test(rel)) { problems.push(`${rel}: translation in production (review site only)`); continue; }
    if (!/\.(html|js|css|txt|json|xml)$/i.test(f)) continue;
    if (f.endsWith('.html')) pages++;
    const text = readFileSync(f, 'utf8');
    for (const [m, what] of MARKERS) if (text.includes(m)) problems.push(`${rel}: ${what} (${m})`);
    // Every link to a page on this site must lead to a page this build has.
    if (f.endsWith('.html')) {
      for (const [, href] of text.matchAll(/href="(\/[^"#?]*)"/g)) {
        const target = href.endsWith('/') ? `${dir}${href}index.html` : `${dir}${href}`;
        if (!existsSync(target)) problems.push(`${rel}: link to a page that isn't built (${href})`);
      }
    }
  }
  if (existsSync(draftsDir)) {
    for (const d of readdirSync(draftsDir).filter((n) => n.endsWith('.md'))) {
      const slug = d.replace(/\.md$/, '');
      if (existsSync(`${dir}/blog/${slug}`)) problems.push(`blog/${slug}/: draft post published`);
    }
  }
  return { pages, problems };
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop());
if (isMain) {
  const dir = process.argv[2] || 'dist';
  const { pages, problems } = checkProductionDist(dir);
  if (problems.length || pages === 0) {
    console.error(pages === 0 ? `leak guard: no HTML pages in ${dir}` : 'Leak guard: review content would be published to production:');
    for (const p of problems) console.error(`  ${p}`);
    process.exit(1);
  }
  console.log(`leak guard: ${pages} production pages, no review content`);
}
