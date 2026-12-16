import type { APIRoute } from 'astro';
import { getCatalog } from '../lib/catalog';
import { buildCatalogJsonPayload } from '../lib/exporters';

export const prerender = true;

export const GET: APIRoute = () => {
  const payload = buildCatalogJsonPayload(getCatalog());
  return new Response(JSON.stringify(payload, null, 2), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
    },
  });
};
