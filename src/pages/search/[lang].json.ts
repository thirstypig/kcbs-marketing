// Search index for one language, as the prototype's search expects (public/prototype/site.js).
// Only pages this build has; on the review site our own blog drafts are added to English.
import type { APIRoute } from 'astro';
import searchData from '../../prototype/search.json';
import { LANGS } from '../../lib/prototype';
import { builtUrls } from '../../lib/site-urls';
import { getPosts, CATEGORY_LABEL } from '../../lib/blog';
import { REVIEW } from '../../lib/site-mode';

export async function getStaticPaths() {
  return LANGS.filter((l) => REVIEW || l === 'en').map((lang) => ({ params: { lang } }));
}
type Entry = { u: string; k: string; t: string; d: string; [k: string]: unknown };
export const GET: APIRoute = async ({ params }) => {
  const built = await builtUrls();
  const lang = params.lang as keyof typeof searchData;
  const list = ((searchData as Record<string, Entry[]>)[lang] || []).filter((e) => built.has(e.u));
  if (lang === 'en') {
    for (const p of await getPosts()) {
      list.push({ u: `/blog/${p.id}/`, k: 'post', t: p.data.title, d: p.data.description, c: CATEGORY_LABEL[p.data.category], a: p.data.author, x: '' });
    }
  }
  return new Response(JSON.stringify(list), { headers: { 'content-type': 'application/json' } });
};
