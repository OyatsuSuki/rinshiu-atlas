import { validatePayload } from '../worker/submit';
import type { Fetcher } from '@cloudflare/workers-types';
import { describe, expect, it, vi } from 'vitest';
import worker, { SubmitLimiter } from '../worker/index';
import type { Env } from '../worker/types';
import { memoryNamespace } from './worker-runtime';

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
    SUBMIT_LIMITER: memoryNamespace(SubmitLimiter) as unknown as Env['SUBMIT_LIMITER'],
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

  const submit = (env: Env, body: Record<string, unknown>) =>
    worker.fetch(
      new Request('https://atlas.rinshiu.com/api/submit', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.5' },
        body: JSON.stringify({ mode: 'submission', title: 'T', url: 'https://example.org/', turnstileToken: 'tok', ...body }),
      }),
      env,
    );
  const upstream = (github: () => Response, turnstile: object = { success: true }) =>
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => (String(input).includes('siteverify') ? Response.json(turnstile) : github())));

  it('does not open an issue when a slow rate-limit check exceeds the submission deadline', async () => {
    const checking = Promise.withResolvers<void>();
    const limiter = {
      take: async () => {
        checking.resolve();
        await new Promise((resolve) => setTimeout(resolve, 21_000));
        return true;
      },
      giveBack: vi.fn(async () => {}),
    };
    const env = createBaseEnv({ SUBMIT_LIMITER: { getByName: () => limiter } as unknown as Env['SUBMIT_LIMITER'] });
    const github = vi.fn(() => Response.json({ number: 1, html_url: 'https://github.com/x' }, { status: 201 }));
    vi.useFakeTimers();
    try {
      upstream(github);
      const response = submit(env, {});
      await checking.promise;
      await vi.advanceTimersByTimeAsync(21_000);
      expect((await response).status).toBe(504);
      expect(github).not.toHaveBeenCalled();
      expect(limiter.giveBack).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it("keeps visitors' text inert under the owner's account", async () => {
    let issue = { title: '', body: '' };
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes('siteverify')) return Response.json({ success: true });
      issue = JSON.parse(String(init?.body));
      return Response.json({ number: 1, html_url: 'https://github.com/x' }, { status: 201 });
    }));
    try {
      const hostile = '```\n@someone ![x](https://tracker.example/a.png)';
      await submit(createBaseEnv(), { title: 'Hi @someone fixes #12', summary: hostile, note: hostile });
      expect(issue.title).not.toMatch(/[@#]\w/);
      // Remove every fenced block. Nothing the visitor wrote may remain.
      const outside = issue.body.replace(/^(`{3,})\w*\n[\s\S]*?\n\1$/gm, '');
      expect(outside).not.toContain('@someone');
      expect(outside).not.toContain('tracker');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('does not charge the visitor when GitHub refuses, and stays off without a salt', async () => {
    const env = createBaseEnv({ SUBMIT_DAILY_IP_LIMIT: '1' });
    try {
      upstream(() => new Response('', { status: 503 }));
      expect((await submit(env, {})).status).toBe(502);
      upstream(() => Response.json({ number: 1, html_url: 'https://github.com/x' }, { status: 201 }));
      expect((await submit(env, {})).status).toBe(201);
      expect((await submit(env, {})).status).toBe(429);
      expect((await submit(createBaseEnv({ IP_HASH_SALT: '' }), {})).status).toBe(503);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('refuses a Turnstile token that was solved on another site', async () => {
    try {
      upstream(() => new Response('', { status: 500 }), { success: true, hostname: 'evil.example' });
      expect((await submit(createBaseEnv(), {})).status).toBe(403);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

it('rejects embedded C0 and DEL in titles and URLs but permits multiline notes', async () => {
  const raw = { mode: 'submission', title: 'Études', url: 'https://example.org/', turnstileToken: 'test', note: 'a\nb' };
  expect(validatePayload(raw).ok).toBe(true);
  for (const code of [...Array(32).keys(), 127]) {
    for (const field of ['title', 'url'] as const) {
      const result = validatePayload({ ...raw, [field]: raw[field] + String.fromCharCode(code) + 'x' });
      if (result.ok) throw Error(`Accepted character ${code} in ${field}`);
      expect(result.response.status).toBe(400);
      expect(await result.response.json()).toEqual({ ok: false, code: 'INVALID_' + field.toUpperCase() });
    }
  }
});
