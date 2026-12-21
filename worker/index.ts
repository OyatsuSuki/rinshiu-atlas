import { handleSubmitRequest, isSubmissionsConfigured, jsonResponse } from './submit';
import type { Env } from './types';
import { guardPresence } from './presence';

export { AtlasPresence } from './presence';
export { SubmitLimiter } from './limiter';

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/presence') {
      const rejection = guardPresence(request);
      if (rejection) return rejection;
      if (!env.ATLAS_PRESENCE) return jsonResponse({ ok: false, online: 0 }, 503);
      return env.ATLAS_PRESENCE.getByName('global').fetch(request);
    }

    if (url.pathname === '/api/config') {
      if (request.method !== 'GET') {
        return jsonResponse({ ok: false, code: 'METHOD_NOT_ALLOWED' }, 405);
      }
      return jsonResponse({
        ok: true,
        submissionsEnabled: isSubmissionsConfigured(env),
        turnstileSiteKey: env.TURNSTILE_SITE_KEY?.trim() || null,
        githubRepo: env.GITHUB_REPO?.trim() || null,
      });
    }

    if (url.pathname === '/api/submit') {
      return handleSubmitRequest(request, env);
    }

    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
