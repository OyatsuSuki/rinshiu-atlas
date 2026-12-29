import { localizePath, UI_DICT, type Locale } from './i18n';

export function breadcrumb(locale: Locale, url: string, name: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: UI_DICT[locale].navCatalog, item: new URL(localizePath('/', locale), url).href },
      { '@type': 'ListItem', position: 2, name, item: url },
    ],
  };
}

// A JSON string can contain a literal closing script tag, even inside a data block.
export function serializeJsonLd(data: Record<string, unknown> | Array<Record<string, unknown>>) {
  return JSON.stringify(data).replace(/[<>&\u2028\u2029]/g, (char) =>
    '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0'));
}
