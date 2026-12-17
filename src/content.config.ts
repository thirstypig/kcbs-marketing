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

export const collections = { guides };
