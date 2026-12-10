import { docsLoader } from '@astrojs/starlight/loaders';
import { docsSchema } from '@astrojs/starlight/schema';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { defineCollection, reference } from 'astro:content';

export const collections = {
  blog: defineCollection({
    loader: glob({ base: './src/content/blog', pattern: '**/[^_]*.md' }),
    schema: z.object({
      author: reference('team'),
      datePublished: z.date(),
      description: z.string().min(1),
      isDraft: z.boolean().optional(),
      language: z.enum(['en', 'fr']),
      title: z.string().min(1),
      translationOf: reference('blog').optional(),
      type: z.enum(['article', 'caseStudy', 'video'])
    })
  }),
  docs: defineCollection({ loader: docsLoader(), schema: docsSchema() }),
  faq: defineCollection({
    loader: glob({ base: './src/content/faq', pattern: '**/[^_]*.{yaml,yml}' }),
    schema: z.object({
      entries: z.array(
        z.object({
          answer: z.object({
            en: z.union([z.string().min(1), z.array(z.string().min(1)).min(1)]),
            fr: z.union([z.string().min(1), z.array(z.string().min(1)).min(1)])
          }),
          question: z.object({
            en: z.string().min(1),
            fr: z.string().min(1)
          })
        })
      ),
      order: z.number().positive().int(),
      title: z.object({
        en: z.string().min(1),
        fr: z.string().min(1)
      })
    })
  }),
  team: defineCollection({
    loader: glob({ base: './src/content/team', pattern: '**/[^_]*.{yaml,yml}' }),
    schema: ({ image }) => {
      return z.object({
        description: z.object({
          en: z.string().min(1),
          fr: z.string().min(1)
        }),
        fullName: z.string(),
        image: image().refine((arg) => arg.height === arg.width, {
          message: 'Image must be square (1:1 aspect ratio)'
        }),
        position: z.object({
          en: z.string().min(1),
          fr: z.string().min(1)
        }),
        seniority: z.number().positive().int(),
        suffix: z.enum(['MD', 'PhD']).optional()
      });
    }
  }),
  testimonials: defineCollection({
    loader: glob({ base: './src/content/testimonials', pattern: '**/[^_]*.{yaml,yml}' }),
    schema: ({ image }) => {
      return z.object({
        fullName: z.string().min(1),
        image: image().refine((arg) => arg.height === arg.width, {
          message: 'Image must be square (1:1 aspect ratio)'
        }),
        position: z.object({
          en: z.string().min(1),
          fr: z.string().min(1)
        }),
        quote: z.object({
          en: z.string().min(1),
          fr: z.string().min(1)
        }),
        suffix: z.enum(['MD', 'PhD']).optional()
      });
    }
  })
};
