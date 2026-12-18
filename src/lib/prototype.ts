// Pages imported from the design prototype (scripts/import-prototype.mjs -> src/prototype/).
// Decides which of them each build includes, and fills in the per-page nav details.
import pagesData from '../prototype/pages.json';
import chromeData from '../prototype/chrome.json';
import { REVIEW } from './site-mode';

export type Lang = 'en' | 'de' | 'ja' | 'es';
export interface ProtoPage {
  id: string; base: string; lang: Lang; kind: 'page' | 'guide' | 'post' | 'blog';
  url: string; title: string; description: string; draftInPrototype: boolean; html: string;
}
export const LANGS: Lang[] = ['en', 'de', 'ja', 'es'];
export const LANG_NAME: Record<Lang, string> = { en: 'English', de: 'Deutsch', ja: '日本語', es: 'Español' };
const all = pagesData as ProtoPage[];
const chrome = chromeData as Record<Lang, { nav: string; footer: string }>;

/**
 * Production: English pages and guides only. The prototype's blog posts are Bullsheet
 * articles without KCBS permission (drafts), and the translations are unreviewed, so both
 * stay on the review site (Jimmy's decisions, 2026-12-18).
 */
export function protoPages(opts: { hasPublishedPosts: boolean }): ProtoPage[] {
  if (REVIEW) return all;
  return all.filter((p) => p.lang === 'en' && (p.kind === 'page' || p.kind === 'guide' || (p.kind === 'blog' && opts.hasPublishedPosts)));
}

const byBase = new Map<string, ProtoPage>();
for (const p of all) byBase.set(`${p.lang}:${p.base}`, p);
/** The same page in another language, or that language's home page. */
export const altUrl = (base: string, lang: Lang) => (byBase.get(`${lang}:${base}`) || byBase.get(`${lang}:home`))!.url;

/** Rewrites internal links to pages this build doesn't have: the link becomes plain text. */
export function dropMissingLinks(html: string, built: Set<string>) {
  return html.replace(/<a\b([^>]*)\bhref="(\/[^"#?]*)"([^>]*)>([\s\S]*?)<\/a>/g, (all, a, href, b, inner) =>
    built.has(href) || !/\/$/.test(href) || /^\/(images|_review|prototype|search)\//.test(href) ? all : `<span${a}${b}>${inner}</span>`);
}

/** Nav and footer for one page: language links, the active tab, and our official logos. */
export function chromeFor(lang: Lang, base: string, url: string, built: Set<string>) {
  let { nav, footer } = chrome[lang];
  nav = nav.replace(/\{\{lang:([a-z]{2})\}\}/g, (_, l: Lang) => altUrl(base, l))
    .replace(/(<a href="[^"]*" hreflang="([a-z]{2})"[^>]*?) aria-current="true"/g, '$1')
    .replace(new RegExp(`(<a href="[^"]*" hreflang="${lang}"[^>]*?)>`), '$1 aria-current="true">');
  // Active tab: the tab whose address starts this page's address (home only matches itself).
  const home = lang === 'en' ? '/' : `/${lang}/`;
  nav = nav.replace(/<a class="tab" href="([^"]+)"/g, (all, href) =>
    href.startsWith('/') && (href === url || (href !== home && url.startsWith(href))) ? `<a class="tab active" aria-current="page" href="${href}"` : all);
  // Official KCBS logos (Jimmy's choice in PR 8), in place of the prototype's square mark.
  nav = nav.replace(/<img class="logo-img" src="[^"]*"([^>]*)>/, '<img class="logo-img" src="/images/kcbs-logo.svg"$1 width="212" height="89">');
  footer = footer.replace(/<a class="logo"[^>]*>\s*<span class="mark"><\/span><span class="word">KC<span>BS<\/span><\/span><\/a>/,
    `<a class="foot-logo" href="${home}" aria-label="Kansas City Barbeque Society home"><img src="/images/kcbs-logo-stacked.jpg" alt="Kansas City Barbeque Society" width="360" height="468" loading="lazy"></a>`);
  if (!REVIEW) nav = nav.replace(/<details class="langpick">[\s\S]*?<\/details>/, ''); // English only in production
  return { nav: dropMissingLinks(nav, built), footer: dropMissingLinks(footer, built) };
}
