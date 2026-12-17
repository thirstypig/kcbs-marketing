import { getCollection, type CollectionEntry } from 'astro:content';

export type Post = CollectionEntry<'blog'>;

export const CATEGORY_LABEL: Record<Post['data']['category'], string> = {
  feature: 'Feature',
  science: 'The science of BBQ',
  column: 'Column',
  recipe: 'Recipe',
  announcement: 'Announcement',
};

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const issueLabel = (issue: string) => {
  const [y, m] = issue.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
};

export const isDraft = (p: Post) => p.data.permission === null;

/** Posts to show, newest issue first. Fails the build if an unapproved post would be published. */
export async function getPosts(): Promise<Post[]> {
  const posts = await getCollection('blog');
  const showDrafts = process.env.BLOG_DRAFTS === '1';
  if (!showDrafts) {
    const leaked = posts.filter(isDraft).map((p) => p.id);
    if (leaked.length) {
      throw new Error(`Blog posts without \`permission\` are in src/content/blog/: ${leaked.join(', ')}. Move them back to drafts/blog/ or record KCBS's permission.`);
    }
  }
  return posts.sort((a, b) => b.data.issue.localeCompare(a.data.issue) || a.data.title.localeCompare(b.data.title));
}
