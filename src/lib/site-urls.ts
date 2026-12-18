// Every page address this build produces, so links to pages that aren't built can be dropped.
import { getPosts, isDraft } from './blog';
import { protoPages } from './prototype';
import { REVIEW } from './site-mode';

let cache: Set<string> | undefined;
export async function builtUrls(): Promise<Set<string>> {
  if (cache) return cache;
  const posts = await getPosts();
  const hasPublishedPosts = posts.some((p) => !isDraft(p));
  const urls = new Set(protoPages({ hasPublishedPosts }).map((p) => p.url));
  for (const p of posts) urls.add(`/blog/${p.id}/`);
  if (posts.length) urls.add('/blog/');
  if (REVIEW) urls.add('/advertisers/');
  return (cache = urls);
}
