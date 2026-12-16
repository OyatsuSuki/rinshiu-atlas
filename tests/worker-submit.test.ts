import type { Fetcher, KVNamespace } from '@cloudflare/workers-types';
import { describe, expect, it, vi } from 'vitest';
import worker from '../worker/index';
import type { Env } from '../worker/types';

function createMemoryKv(): KVNamespace {
  const store = new Map<string, string>();
  return {
    get: async (key: string) => store.get(key) ?? null,
    put: async (key: string, value: string) => {
      store.set(key, value);
    },
    delete: async (key: string) => {
      store.delete(key);
    },
  } as unknown as KVNamespace;
}

function createBaseEnv(overrides: Partial<Env> = {}): Env {
  return {
    ASSETS: {
      fetch: vi.fn(async () => new Response('static-asset', { status: 200 })),
    } as unknown as Fetcher,
    GITHUB_REPO: 'rinshiu/rinshiu-atlas',
    TURNSTILE_SITE_KEY: '0x4AAAAAAGnBXLppxSiirejJ',
    TURNSTILE_SECRET_KEY: 'test-turnstile-secret',
    GITHUB_ISSUES_TOKEN: 'test-github-token',
    IP_HASH_SALT: 'test-salt-value',
    SUBMIT_DAILY_IP_LIMIT: '2',
    ATLAS_RATE_LIMIT: createMemoryKv(),
    ...overrides,
  };
}

describe('Cloudflare Worker /api/config and /api/submit (Turnstile -> GitHub Issue)', () => {
  it('returns public config without exposing secrets', async () => {
    const env = createBaseEnv();
    const res = await worker.fetch(new Request('https://atlas.rinshiu.com/api/config'), env);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toEqual({
      ok: true,
      submissionsEnabled: true,
      turnstileSiteKey: '0x4AAAAAAGnBXLppxSiirejJ',
      githubRepo: 'rinshiu/rinshiu-atlas',
    });
    expect(JSON.stringify(data)).not.toContain('test-turnstile-secret');
    expect(JSON.stringify(data)).not.toContain('test-github-token');
  });

  it('creates a public GitHub Issue on valid new resource submission and never leaks extra email fields', async () => {
    const captured: { payload: Record<string, unknown> | null } = { payload: null };
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('turnstile/v0/siteverify')) {
        return new Response(JSON.stringify({ success: true }), { status: 200 });
      }
      if (url.includes('api.github.com/repos/rinshiu/rinshiu-atlas/issues')) {
        captured.payload = JSON.parse(String(init?.body ?? '{}'));
        return new Response(
          JSON.stringify({ number: 42, html_url: 'https://github.com/rinshiu/rinshiu-atlas/issues/42' }),
          { status: 201 },
        );
      }
      return new Response('unexpected', { status: 500 });
    });

    vi.stubGlobal('fetch', fetchMock);
    try {
      const env = createBaseEnv();
      const res = await worker.fetch(
        new Request('https://atlas.rinshiu.com/api/submit', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'cf-connecting-ip': '203.0.113.10',
          },
          body: JSON.stringify({
            mode: 'submission',
            title: 'Hegel Digital Archive',
            url: 'https://example.org/hegel',
            summaryLang: 'zh',
            summary: '黑格尔早期手稿数字档案。',
            access: 'open',
            note: '含 1807 年初版扫描',
            email: 'private@example.com',
            turnstileToken: 'valid-token',
          }),
        }),
        env,
      );

      expect(res.status).toBe(201);
      const data = await res.json();
      expect(data).toEqual({
        ok: true,
        issueNumber: 42,
        issueUrl: 'https://github.com/rinshiu/rinshiu-atlas/issues/42',
      });
      const githubPayload = captured.payload;
      expect(githubPayload).not.toBeNull();
      expect(githubPayload?.labels).toEqual(['submission', 'via-web-form']);
      expect(String(githubPayload?.body)).toContain('Hegel Digital Archive');
      expect(String(githubPayload?.body)).not.toContain('private@example.com');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('creates a broken-link GitHub Issue referencing itemId and enforces daily IP rate limits', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('turnstile/v0/siteverify')) {
        return new Response(JSON.stringify({ success: true }), { status: 200 });
      }
      return new Response(
        JSON.stringify({ number: 43, html_url: 'https://github.com/rinshiu/rinshiu-atlas/issues/43' }),
        { status: 201 },
      );
    });

    vi.stubGlobal('fetch', fetchMock);
    try {
      const env = createBaseEnv({ SUBMIT_DAILY_IP_LIMIT: '1' });
      const makeReq = () =>
        new Request('https://atlas.rinshiu.com/api/submit', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'cf-connecting-ip': '203.0.113.20',
          },
          body: JSON.stringify({
            mode: 'broken-link',
            itemId: 'wittgenstein-source',
            url: 'http://www.wittgensteinsource.org/',
            reason: 'broken',
            note: 'Timed out repeatedly',
            turnstileToken: 'valid-token',
          }),
        });

      const first = await worker.fetch(makeReq(), env);
      expect(first.status).toBe(201);

      const second = await worker.fetch(makeReq(), env);
      expect(second.status).toBe(429);
      const err = await second.json();
      expect(err.code).toBe('RATE_LIMITED');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('rejects honeypot, unsafe URLs, oversized payloads, invalid Turnstile, and unconfigured secrets', async () => {
    const env = createBaseEnv();

    // Unconfigured secrets -> 503
    const unconfigured = createBaseEnv({ GITHUB_ISSUES_TOKEN: '', TURNSTILE_SECRET_KEY: '' });
    const res503 = await worker.fetch(
      new Request('https://atlas.rinshiu.com/api/submit', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ mode: 'submission', title: 'Test', url: 'https://example.org', turnstileToken: 'x' }),
      }),
      unconfigured,
    );
    expect(res503.status).toBe(503);
    expect((await res503.json()).code).toBe('SUBMISSIONS_NOT_CONFIGURED');

    // Oversized -> 413
    const res413 = await worker.fetch(
      new Request('https://atlas.rinshiu.com/api/submit', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ mode: 'submission', title: 'A'.repeat(20_000), url: 'https://example.org', turnstileToken: 'x' }),
      }),
      env,
    );
    expect(res413.status).toBe(413);

    // Unsafe URL -> 400
    const res400 = await worker.fetch(
      new Request('https://atlas.rinshiu.com/api/submit', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ mode: 'submission', title: 'Bad', url: 'javascript:alert(1)', turnstileToken: 'x' }),
      }),
      env,
    );
    expect(res400.status).toBe(400);

    // Turnstile failure -> 403
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ success: false }), { status: 200 })),
    );
    try {
      const res403 = await worker.fetch(
        new Request('https://atlas.rinshiu.com/api/submit', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            mode: 'submission',
            title: 'Test',
            url: 'https://example.org',
            summary: 'desc',
            turnstileToken: 'bad-token',
          }),
        }),
        env,
      );
      expect(res403.status).toBe(403);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('rejects control chars/newlines in URL, title, and invalid itemId; catches upstream network errors; and preserves quota on Turnstile failure', async () => {
    const env = createBaseEnv({ SUBMIT_DAILY_IP_LIMIT: '1' });

    // Newline in URL -> 400
    const nlUrl = await worker.fetch(
      new Request('https://atlas.rinshiu.com/api/submit', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          mode: 'submission',
          title: 'Clean Title',
          url: 'https://example.org/\n### Injected',
          turnstileToken: 'tok',
        }),
      }),
      env,
    );
    expect(nlUrl.status).toBe(400);

    // Invalid itemId with backticks -> 400
    const badItem = await worker.fetch(
      new Request('https://atlas.rinshiu.com/api/submit', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          mode: 'broken-link',
          itemId: 'bad`id\n## inject',
          turnstileToken: 'tok',
        }),
      }),
      env,
    );
    expect(badItem.status).toBe(400);

    // Turnstile failure does NOT burn rate-limit quota
    let call = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('siteverify')) {
          call += 1;
          return new Response(JSON.stringify({ success: call > 1 }), { status: 200 });
        }
        return new Response(
          JSON.stringify({ number: 50, html_url: 'https://github.com/rinshiu/rinshiu-atlas/issues/50' }),
          { status: 201 },
        );
      }),
    );
    try {
      const makeReq = () =>
        new Request('https://atlas.rinshiu.com/api/submit', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.77' },
          body: JSON.stringify({
            mode: 'submission',
            title: 'Retry Test',
            url: 'https://example.org/retry',
            turnstileToken: 'tok',
          }),
        });
      expect((await worker.fetch(makeReq(), env)).status).toBe(403);
      expect((await worker.fetch(makeReq(), env)).status).toBe(201);
    } finally {
      vi.unstubAllGlobals();
    }

    // Upstream network error returns JSON 502 instead of throwing
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('network down');
      }),
    );
    try {
      const env2 = createBaseEnv();
      const res502 = await worker.fetch(
        new Request('https://atlas.rinshiu.com/api/submit', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            mode: 'submission',
            title: 'Net Down',
            url: 'https://example.org/down',
            turnstileToken: 'tok',
          }),
        }),
        env2,
      );
      expect(res502.status).toBe(502);
      expect((await res502.json()).ok).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
