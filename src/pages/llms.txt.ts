import type { APIRoute } from 'astro';
import { getCatalog } from '../lib/catalog';
import { buildLlmsTxt } from '../lib/exporters';

export const prerender = true;

export const GET: APIRoute = () => {
  return new Response(buildLlmsTxt(getCatalog()), {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
    },
  });
};
