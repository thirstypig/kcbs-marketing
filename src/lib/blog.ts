import { getCollection, type CollectionEntry } from 'astro:content';
import { REVIEW } from './site-mode';

export type Post = CollectionEntry<'blog'>;

export const CATEGORY_LABEL: Record<Post['data']['category'], string> = {
  feature: 'Feature',
  science: 'The science of BBQ',
  column: 'Column',
  recipe: 'Recipe',
  announcement: 'Announcement',
  howto: 'How-to',
  history: 'BBQ history',
};

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const issueLabel = (issue: string) => {
  const [y, m] = issue.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
};

/** Missing sign-offs. Story: KCBS permission. Adapted article: also the writer's OK and a pitmaster review. */
export const missingSignoffs = (p: Post): string[] => {
  const d = p.data;
  const missing = d.permission === null ? ['KCBS permission'] : [];
  if (d.adapted) {
    if (!d.adapted.writerApproval) missing.push("original writer's approval");
    if (!d.adapted.pitmasterReview) missing.push('pitmaster review');
  }
  return missing;
};
export const isDraft = (p: Post) => missingSignoffs(p).length > 0;

/** Posts to show, newest issue first. Fails the build if an unapproved post would be published. */
export async function getPosts(): Promise<Post[]> {
  const posts = await getCollection('blog');
  if (!REVIEW) {
    const leaked = posts.filter(isDraft).map((p) => `${p.id} (missing: ${missingSignoffs(p).join(', ')})`);
    if (leaked.length) {
      throw new Error(`Blog posts without every sign-off are in src/content/blog/: ${leaked.join('; ')}. Move them back to drafts/blog/ or record the sign-offs.`);
    }
  }
  return posts.sort((a, b) => b.data.issue.localeCompare(a.data.issue) || a.data.title.localeCompare(b.data.title));
}
