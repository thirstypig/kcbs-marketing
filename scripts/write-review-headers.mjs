// Review build only: writes dist/_headers for Cloudflare Pages, so every response
// (HTML, images, PDFs, everything) tells search engines not to index or follow it,
// and links clicked on the review site don't leak its address to other sites.
//   node scripts/write-review-headers.mjs dist
import { writeFileSync } from 'node:fs';

const dir = process.argv[2] || 'dist';
writeFileSync(`${dir}/_headers`, `/*
  X-Robots-Tag: noindex, nofollow
  Referrer-Policy: no-referrer
`);
console.log(`wrote ${dir}/_headers`);
