import type { APIRoute } from 'astro';
import { REVIEW } from '../lib/site-mode';

// Review site: block all crawlers (pages also carry noindex, nofollow).
// Production: crawling stays allowed on purpose. While INDEXABLE is false, pages carry
// <meta name="robots" content="noindex">, and blocking crawl would hide that tag from Google.
export const GET: APIRoute = () =>
  new Response(REVIEW ? 'User-agent: *\nDisallow: /\n' : 'User-agent: *\nAllow: /\n', {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
