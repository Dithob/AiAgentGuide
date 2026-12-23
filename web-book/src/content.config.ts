import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const kb = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/kb' }),
  schema: z.object({
    num: z.string(),
    title: z.string(),
    source: z.string().default(''),
    updated: z.string().default(''),
    tags: z.array(z.string()).default([]),
    part: z.number(),
    summary: z.string().default(''),
    readMin: z.number().default(5),
    chars: z.number().default(0),
    kind: z.literal('kb'),
  }),
});

const qa = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/qa' }),
  schema: z.object({
    num: z.string(),
    title: z.string(),
    source: z.string().default(''),
    updated: z.string().default(''),
    ids: z.array(z.string()).default([]),
    topLevel: z.string().default(''),
    count: z.number().default(2),
    part: z.number(),
    kind: z.literal('qa'),
  }),
});

export const collections = { kb, qa };
