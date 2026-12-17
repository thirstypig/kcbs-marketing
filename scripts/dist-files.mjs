import { readdirSync } from 'node:fs';
import { join } from 'node:path';
export function* files(dir, test = () => true) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* files(p, test);
    else if (test(e.name)) yield p;
  }
}
export const ROBOTS_META = /<meta\b[^>]*\bname\s*=\s*["']?robots\b[^>]*>/gi;
export function hasNoindexNofollow(html) {
  return (html.match(ROBOTS_META) ?? []).some((t) => {
    const c = (t.match(/\bcontent\s*=\s*"([^"]*)"/i)?.[1] ?? '').toLowerCase().split(/[\s,]+/);
    return c.includes('noindex') && c.includes('nofollow');
  });
}
