// Review build only: copies the review tools (review/*.js, *.css, *.json) into dist/_review/.
// The production build never runs this, and its leak guard fails on any dist/_review/ file.
//   node scripts/copy-review-assets.mjs dist
import { cpSync, existsSync, mkdirSync, readdirSync } from 'node:fs';

const dir = process.argv[2] || 'dist';
mkdirSync(`${dir}/_review`, { recursive: true });
const copied = readdirSync('review').filter((n) => /\.(js|css|json)$/.test(n));
for (const n of copied) cpSync(`review/${n}`, `${dir}/_review/${n}`);
console.log(`copied review tools: ${copied.join(', ')}`);

// Bullsheet ad images for the review-only advertisers page.
if (existsSync('drafts/images/ads')) {
  cpSync('drafts/images/ads', `${dir}/_review/ad-images`, { recursive: true });
  console.log('copied advertiser images');
}
