import type { APIRoute } from 'astro';
import { REVIEW } from '../lib/site-mode';

// Review site: block all crawlers (pages also carry noindex, nofollow).
// Production: crawling stays allowed on purpose. While INDEXABLE is false, pages carry
// <meta name="robots" content="noindex">, and blocking crawl would hide that tag from Google.
const PRODUCTION = `# Crawling is allowed on purpose: pages carry <meta name="robots" content="noindex">
# while on staging. Blocking crawl here would hide that tag, and Google can still
# index a blocked URL it finds linked elsewhere.
User-agent: *
Allow: /
`;

export const GET: APIRoute = () =>
  new Response(REVIEW ? 'User-agent: *\nDisallow: /\n' : PRODUCTION, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
