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
    category: z.enum(['feature', 'science', 'column', 'recipe', 'announcement', 'howto', 'history']),
    issue: z.string().regex(/^\d{4}-\d{2}$/),       // Bullsheet issue, e.g. 2026-11
    pages: z.string().optional(),                   // source pages in the PDF, for checking
    // Who at KCBS approved public use, and when. Required for anything in src/content/blog/.
    permission: z.string().nullable().default(null),
    // Photos from the Bullsheet issue (Jimmy's decision 2026-12-18: no ads, no photos that may show minors).
    // Draft photos live in drafts/images/blog/<slug>/ and are copied only into the review build.
    photos: z.array(z.object({ file: z.string().regex(/^[\w-]+\.jpg$/), alt: z.string().min(1) })).default([]),
    // Adapted articles (rewritten from one or more Bullsheet pieces, e.g. Kent Hayes's pilot)
    // instead of a story in the writer's own words (Jimmy's decision, 2026-12-18). They are
    // labeled as adapted, credit their sources, and need two more sign-offs before production.
    adapted: z.object({
      by: z.string().min(1),                          // who adapted it
      sources: z.array(z.string().min(1)).min(1),     // Bullsheet citations: writer, title, edition, page
      writerApproval: z.string().nullable().default(null),   // original writer(s) OK'd the adaptation
      pitmasterReview: z.string().nullable().default(null),  // a KCBS pitmaster checked the cooking advice
      notes: z.record(z.string(), z.string()).default({}),   // editorial notes, review site only
    }).optional(),
  }),
});

export const collections = { guides, blog };
