import type { UiDictionary } from './i18n';
export function facets(t: UiDictionary) {
  return {
    kind: t.facetKind,
    capabilities: t.facetCapability,
    languages: t.facetLanguage,
    access: t.facetAccess,
    subjects: t.facetSubject,
  };
}
export type Dimension = keyof ReturnType<typeof facets>;
export const dimensions = ['kind', 'capabilities', 'languages', 'access', 'subjects'] as const;
