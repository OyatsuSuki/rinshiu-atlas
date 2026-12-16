import type { APIRoute } from 'astro';
import { getCatalog } from '../lib/catalog';
import { buildSearchIndexPayload } from '../lib/exporters';

export const prerender = true;

export const GET: APIRoute = () => {
  const payload = buildSearchIndexPayload(getCatalog());
  return new Response(JSON.stringify(payload), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
    },
  });
};
