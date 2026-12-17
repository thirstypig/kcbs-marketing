import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const guides = defineCollection({
  loader: glob({ base: './src/content/guides', pattern: '*.md' }),
  schema: z.object({
    title: z.string().min(1),
    description: z.string().min(1),          // card text on the hub and in "Keep reading"
    group: z.enum(['newcomers', 'teams', 'organizers', 'judges']),
    order: z.number().int().positive(),      // position within its hub group
    answer: z.string().min(1),               // the short answer box under the title (inline Markdown)
    image: z.string().startsWith('/images/').optional(),
    imageAlt: z.string().optional(),
    sourced: z.string().optional(),          // rules/source footnote (inline Markdown)
    related: z.array(z.string()).max(3).default([]), // guide slugs for "Keep reading"
  }),
});

// Blog posts adapted from The Bullsheet (KCBS's members-only magazine).
// Published posts live in src/content/blog/ and MUST carry `permission`.
// Drafts live in drafts/blog/ and are built only into the review site (SITE_MODE=review).
const SHOW_DRAFTS = process.env.SITE_MODE === 'review';

const blog = defineCollection({
  loader: glob({
    base: '.',
    pattern: ['src/content/blog/*.md', ...(SHOW_DRAFTS ? ['drafts/blog/*.md'] : [])],
    generateId: ({ entry }) => entry.split('/').pop()!.replace(/\.md$/, ''),
  }),
  schema: z.object({
    title: z.string().min(1),
    description: z.string().min(1),                 // card text + meta description
    author: z.string().min(1),                      // byline as printed
    category: z.enum(['feature', 'science', 'column', 'recipe', 'announcement']),
    issue: z.string().regex(/^\d{4}-\d{2}$/),       // Bullsheet issue, e.g. 2026-11
    pages: z.string().optional(),                   // source pages in the PDF, for checking
    // Who at KCBS approved public use, and when. Required for anything in src/content/blog/.
    permission: z.string().nullable().default(null),
  }),
});

export const collections = { guides, blog };
