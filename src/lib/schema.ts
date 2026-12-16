import { z } from 'zod';
import { LOCALES } from './i18n';

const HttpUrlSchema = z
  .string()
  .trim()
  .url()
  .refine((url) => /^https?:\/\//i.test(url), {
    message: 'Only http:// and https:// URLs are allowed',
  });

export const LocalizedFullSchema = z.object({
  zh: z.string().trim().min(1),
  en: z.string().trim().min(1),
  de: z.string().trim().min(1),
  fr: z.string().trim().min(1),
  ja: z.string().trim().min(1),
});

export const LocalizedPartialSchema = z
  .object({
    zh: z.string().trim().min(1).optional(),
    en: z.string().trim().min(1).optional(),
    de: z.string().trim().min(1).optional(),
    fr: z.string().trim().min(1).optional(),
    ja: z.string().trim().min(1).optional(),
  })
  .strict();

export const LocalizedNonEmptyPartialSchema = LocalizedPartialSchema.refine(
  (value) => LOCALES.some((locale) => Boolean(value[locale]?.trim())),
  { message: 'At least one localized string is required' },
);

export const AccessSchema = z.enum([
  'open',
  'partial-oa',
  'free-registration',
  'index-only',
  'community-channel',
]);

export type AccessTier = z.infer<typeof AccessSchema>;

export const RelatedArticleSchema = z.object({
  url: HttpUrlSchema,
  title: LocalizedNonEmptyPartialSchema,
  summary: LocalizedPartialSchema.optional(),
  lang: z.enum(LOCALES).default('zh'),
});

export const TaxonomyTermSchema = z.object({
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  label: LocalizedFullSchema,
  nativeName: z.string().trim().min(1).optional(),
  editorialNote: LocalizedPartialSchema.optional(),
  relatedArticles: z.array(RelatedArticleSchema).optional(),
  featured: z.boolean().optional(),
});

export const TaxonomySchema = z.object({
  kind: z.array(TaxonomyTermSchema).min(1),
  capabilities: z.array(TaxonomyTermSchema).min(1),
  languages: z.array(TaxonomyTermSchema).min(1),
  access: z.array(TaxonomyTermSchema).min(1),
  subjects: z.array(TaxonomyTermSchema).min(1),
});

export type TaxonomyTerm = z.infer<typeof TaxonomyTermSchema>;
export type Taxonomy = z.infer<typeof TaxonomySchema>;

export const LinkSchema = z.object({
  url: HttpUrlSchema,
  label: LocalizedNonEmptyPartialSchema,
  purpose: LocalizedPartialSchema.optional(),
  access: AccessSchema.optional(),
  restriction: LocalizedPartialSchema.optional(),
  primary: z.boolean().optional(),
});

export type CatalogLink = z.infer<typeof LinkSchema>;

export const CatalogItemSchema = z.object({
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  catalogNo: z.number().int().positive().optional(),
  title: z.string().trim().min(1),
  titleLang: z.string().regex(/^[a-z]{2,3}(?:-[A-Za-z0-9]+)*$/),
  localizedTitle: LocalizedPartialSchema.optional(),
  abbreviations: z.array(z.string().trim().min(1)).default([]),
  aliases: z.array(z.string().trim().min(1)).default([]),
  summary: LocalizedNonEmptyPartialSchema,
  notes: LocalizedPartialSchema.optional(),
  links: z.array(LinkSchema).min(1),
  access: AccessSchema,
  kind: z.array(z.string().trim().min(1)).min(1),
  capabilities: z.array(z.string().trim().min(1)).min(1),
  languages: z.array(z.string().trim().min(1)).min(1),
  subjects: z.array(z.string().trim().min(1)).min(1),
  relatedArticles: z.array(RelatedArticleSchema).default([]),
  addedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  verifiedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  sourceBatch: z.string().trim().min(1).optional(),
});

export type CatalogItem = z.infer<typeof CatalogItemSchema>;
