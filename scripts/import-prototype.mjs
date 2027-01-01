// Imports the one-file design prototype (e.g. kcbs-complete-site-blog-v19.html) into the site.
// Re-runnable: each new prototype version replaces everything this script wrote last time.
//   node scripts/import-prototype.mjs ~/Downloads/kcbs-complete-site-blog-v19.html
//
// Writes:
//   src/prototype/pages.json      every view: id, lang, url, kind, title, description, html
//   src/prototype/chrome.json     nav + footer per language
//   src/prototype/search.json     the search index per language (real URLs)
//   src/prototype/source.json     which file and when
//   src/styles/prototype.css      the prototype's stylesheet
//   public/prototype/site.js      search + blog filters (multi-page version)
//   public/images/site/*          the prototype's photos and graphics, as files
//   public/files/*                the prototype's KCBS documents (rules, forms, kits), as files
// Don't edit those files by hand: change the prototype and import again.
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { basename } from 'node:path';

const src = process.argv[2];
if (!src || !existsSync(src)) { console.error('usage: node scripts/import-prototype.mjs <prototype.html>'); process.exit(1); }
let h = readFileSync(src, 'utf8');
// Sections hidden with HTML comments stay in the prototype only: never in the site or this public repo.
h = h.replace(/<!--\s*HIDDEN:[\s\S]*?-->/g, '');

const LANGS = ['en', 'de', 'ja', 'es'];
const UTM = 'utm_source=kcbs_marketing_site&utm_medium=web&utm_campaign=site';

// ---- Images: every base64 image becomes a file -------------------------------------
const IMG_DIR = 'public/images/site';
rmSync(IMG_DIR, { recursive: true, force: true });
mkdirSync(IMG_DIR, { recursive: true });
const saved = new Map(); // data URI -> public path
function saveData(uri, name) {
  if (saved.has(uri)) return saved.get(uri);
  const m = /^data:image\/([a-z+]+);base64,(.*)$/s.exec(uri);
  if (!m) return uri;
  const ext = { jpeg: 'jpg', 'svg+xml': 'svg' }[m[1]] || m[1];
  const buf = Buffer.from(m[2], 'base64');
  const file = `${name || 'img-' + createHash('sha256').update(buf).digest('hex').slice(0, 10)}.${ext}`;
  writeFileSync(`${IMG_DIR}/${file}`, buf);
  saved.set(uri, `/images/site/${file}`);
  return `/images/site/${file}`;
}
// Named photos: the last script maps data-ph names to images.
const scripts = [...h.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
const phScript = scripts.find((s) => s.includes('img[data-ph]')) || '';
const named = {};
for (const m of phScript.matchAll(/"([a-z0-9-]+)":\s*"(data:image\/[^"]+)"/g)) named[m[1]] = saveData(m[2], m[1]);
// <img ... data-ph="x"> gets the named file; any other inline image gets a hashed file.
h = h.replace(/<img\b[^>]*>/g, (tag) => {
  const ph = /data-ph="([^"]+)"/.exec(tag)?.[1];
  if (ph && named[ph]) return tag.replace(/src="[^"]*"/, `src="${named[ph]}"`);
  return tag.replace(/src="(data:image\/[^"]+)"/, (_, d) => `src="${saveData(d)}"`);
});
h = h.replace(/url\((['"]?)(data:image\/[^)'"]+)\1\)/g, (_, q, d) => `url(${saveData(d)})`);

// ---- Documents: each file embedded in the prototype becomes a real file ---------------
const FILE_DIR = 'public/files';
rmSync(FILE_DIR, { recursive: true, force: true });
const fileUrl = {}; // data-file key -> public path
const fileScript = scripts.find((s) => /var F=\{/.test(s));
if (fileScript) {
  mkdirSync(FILE_DIR, { recursive: true });
  const data = {};
  for (const m of fileScript.matchAll(/"([a-z0-9]+)":\s*\{\s*"t":\s*"[^"]*",\s*"d":\s*"([^"]+)"/g)) data[m[1]] = m[2].replace(/^data:[^,]*,/, '');
  for (const [, key, name] of h.matchAll(/data-file="([a-z0-9]+)"[^>]*? download="([A-Za-z0-9._-]+)"/g)) {
    if (fileUrl[key] || !data[key]) continue;
    writeFileSync(`${FILE_DIR}/${name}`, Buffer.from(data[key], 'base64'));
    fileUrl[key] = `/files/${name}`;
  }
}

// ---- URLs ----------------------------------------------------------------------------
// Prototype ids -> site paths. "members" keeps our existing /membership/ address.
const PAGE_PATH = { home: '', members: 'membership' };
function urlFor(id) {
  const m = /^(de|ja|es)-(.*)$/.exec(id);
  const lang = m ? m[1] : 'en';
  const base = m ? m[2] : id;
  let path;
  if (base.startsWith('guide-')) path = `guides/${base.slice(6)}`;
  else if (base.startsWith('blog-')) path = `blog/${base.slice(5)}`;
  else path = base in PAGE_PATH ? PAGE_PATH[base] : base;
  return `/${lang === 'en' ? '' : lang + '/'}${path ? path + '/' : ''}`;
}
const ids = new Set([...h.matchAll(/<section class="view" id="([^"]+)"/g)].map((m) => m[1]));
function fixLinks(html) {
  return html
    // Links to a KCBS document go to our own copy of it.
    .replace(/<a\b[^>]*data-file="([a-z0-9]+)"[^>]*>/g, (tag, key) => (fileUrl[key] ? tag.replace(/href="[^"]*"/, `href="${fileUrl[key]}"`) : tag))
    // Links that jump to a section of another page.
    .replace(/href="#([a-z0-9-]+)" data-jump="([a-z0-9-]+)"/g, (all, id, to) => (ids.has(id) ? `href="${urlFor(id)}#${to}"` : all))
    .replace(/href="#([a-z0-9-]+)"/g, (all, id) => (ids.has(id) ? `href="${urlFor(id)}"` : all))
    // MemberLeap and kcbs.us links carry the tracking tags (CLAUDE.md).
    .replace(/href="(https:\/\/(?:mms\.kcbs\.us|www\.kcbs\.us|kcbs\.us)[^"]*)"/g, (all, u) => {
      if (u.includes('utm_source=')) return all;
      const [p, hash = ''] = u.split('#');
      return `href="${p}${p.includes('?') ? '&amp;' : '?'}${UTM.replace(/&/g, '&amp;')}${hash ? '#' + hash : ''}"`;
    });
}

// ---- Views ---------------------------------------------------------------------------
const txt = (s) => s.replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const searchScript = scripts.find((s) => s.startsWith('window.KCBS_SEARCH_INDEX='));
const index = searchScript ? JSON.parse(searchScript.slice('window.KCBS_SEARCH_INDEX='.length).replace(/;\s*$/, '')) : {};
const descOf = {};
for (const [lang, list] of Object.entries(index)) for (const e of list) descOf[e.u.replace(/^#/, '')] = e.d;

const pages = [];
for (const part of h.split(/(?=<section class="view" id=")/)) {
  const m = /^<section class="view" id="([^"]+)" lang="([a-z]+)">/.exec(part);
  if (!m) continue;
  const [, id, lang] = m;
  const end = part.lastIndexOf('</section>');
  const inner = part.slice(m[0].length, end);
  const base = id.replace(/^(de|ja|es)-/, '');
  const kind = base.startsWith('guide-') ? 'guide' : base.startsWith('blog-') ? 'post' : base === 'blog' ? 'blog' : 'page';
  const title = txt(/<h1 data-title="([^"]*)"/.exec(inner)?.[1] || '') || txt(/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(inner)?.[1] || base);
  pages.push({
    id, base, lang, kind, url: urlFor(id), title,
    description: descOf[id] || txt(/<div class="answer">([\s\S]*?)<\/div>/.exec(inner)?.[1] || '').slice(0, 300) || title,
    draftInPrototype: inner.includes('class="draft-flag"'),
    html: fixLinks(inner.trim()),
  });
}

// ---- Chrome (nav + footer per language) -----------------------------------------------
const chrome = {};
for (const lang of LANGS) {
  const nav = new RegExp(`<nav class="chrome-${lang}" lang="${lang}">([\\s\\S]*?)\\n</nav>`).exec(h)?.[1] || '';
  const foot = new RegExp(`<footer class="chrome-${lang}" lang="${lang}">([\\s\\S]*?)\\n</footer>`).exec(h)?.[1] || '';
  // The language picker links get the current page's address at build time.
  const navFixed = fixLinks(nav).replace(/<a href="[^"]*"( hreflang="([a-z]+)"[^>]*data-lang="[a-z]+")/g, '<a href="{{lang:$2}}"$1');
  chrome[lang] = { nav: navFixed, footer: fixLinks(foot) };
}

// ---- Search index with real URLs ------------------------------------------------------
const search = {};
for (const [lang, list] of Object.entries(index)) {
  search[lang] = list.map((e) => ({ ...e, u: ids.has(e.u.replace(/^#/, '')) ? urlFor(e.u.replace(/^#/, '')) : e.u }));
}

// ---- Styles and scripts ----------------------------------------------------------------
let css = /<style[^>]*>([\s\S]*?)<\/style>/.exec(h)[1];
// The one-file preview shows one view at a time (:target) and swaps nav/footer per language.
// On real pages each page is its own file, so those rules go.
const ONE_FILE_ONLY = [/body:(?:not\()?:?has\(/, /^\s*\.view\{display:none/, /^\s*\.view:target\{/, /^\s*#home\{display:block;\}/, /^\s*\.chrome-de,\.chrome-ja,\.chrome-es\{display:none;\}/];
const before = css.split('\n').length;
css = css.split('\n').filter((l) => !ONE_FILE_ONLY.some((r) => r.test(l))).join('\n');
console.log(`styles: dropped ${before - css.split('\n').length} one-file-only rules`);
css = '/* Imported from the design prototype by scripts/import-prototype.mjs. Do not edit by hand. */\n' + css;
const siteJs = scripts.find((s) => s.includes('Site search (the magnifier'));

mkdirSync('src/prototype', { recursive: true });
mkdirSync('public/prototype', { recursive: true });
writeFileSync('src/prototype/pages.json', JSON.stringify(pages));
writeFileSync('src/prototype/chrome.json', JSON.stringify(chrome, null, 1));
writeFileSync('src/prototype/search.json', JSON.stringify(search));
writeFileSync('src/prototype/source.json', JSON.stringify({ file: basename(src), importedAt: new Date().toISOString().slice(0, 10) }, null, 1) + '\n');
writeFileSync('src/styles/prototype.css', css);
// Each language has its own index file; the page tells the script where (window.KCBS_SEARCH_URL).
const siteJsMulti = siteJs.replace('fetch("search-index.json")', 'fetch(window.KCBS_SEARCH_URL || "/search/" + lang + ".json")');
if (siteJsMulti === siteJs) throw new Error('site.js: search fetch not found; the prototype changed, update the importer');
writeFileSync('public/prototype/site.js', '/* Imported from the design prototype by scripts/import-prototype.mjs. */\n' + siteJsMulti);

const by = (k) => pages.reduce((o, p) => ((o[p[k]] = (o[p[k]] || 0) + 1), o), {});
console.log(`imported ${pages.length} views`, by('lang'), by('kind'), `${saved.size} images`, `${Object.keys(fileUrl).length} documents`);
