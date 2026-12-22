import { SUBMIT_WORKER_MS } from '../src/lib/submit-timeout';
import type { Env, SubmitMode, ValidatedSubmission } from './types';

const MAX_BODY_BYTES = 16 * 1024;
const ALLOWED_MODES: ReadonlySet<string> = new Set(['submission', 'broken-link', 'correction']);
const ALLOWED_ACCESS: ReadonlySet<string> = new Set(['open', 'partial-oa', 'free-registration', 'index-only']);
const ALLOWED_LANGS: ReadonlySet<string> = new Set(['zh', 'en', 'de', 'fr', 'ja']);
const ALLOWED_REASONS: ReadonlySet<string> = new Set(['broken', 'login', 'changed', 'other']);
const textDecoder = new TextDecoder();

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}

function cleanText(raw: unknown, maxLen: number): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLen);
}

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 32 || code === 127) return true;
  }
  return false;
}

function normalizeHttpUrl(raw: string): string | null {
  if (hasControlChar(raw)) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.href;
  } catch {
    return null;
  }
}

function reject(code: string, status = 400) {
  return { ok: false as const, response: jsonResponse({ ok: false, code }, status) };
}

async function readBody(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader();
  const bytes = new Uint8Array(MAX_BODY_BYTES);
  let offset = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) return bytes.subarray(0, offset);
    if (offset + value.byteLength > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    bytes.set(value, offset);
    offset += value.byteLength;
  }
}

export async function readBoundedJson(
  request: Request,
): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; response: Response }> {
  const length = request.headers.get('content-length')?.trim();
  if (length && /^\d+$/.test(length) && Number(length) > MAX_BODY_BYTES) return reject('PAYLOAD_TOO_LARGE', 413);
  if (!request.body) return reject('EMPTY_BODY');
  const bytes = await readBody(request.body);
  if (!bytes) return reject('PAYLOAD_TOO_LARGE', 413);
  try {
    const data = JSON.parse(textDecoder.decode(bytes));
    if (!data || typeof data !== 'object' || Array.isArray(data)) return reject('INVALID_JSON');
    return { ok: true, data };
  } catch {
    return reject('INVALID_JSON');
  }
}

function choice(raw: unknown, max: number, allowed: ReadonlySet<string>, fallback: string) {
  const value = cleanText(raw, max);
  return value && allowed.has(value) ? value : fallback;
}

function validateTarget(raw: Record<string, unknown>, mode: SubmitMode) {
  const rawUrl = cleanText(raw.url, 500);
  const url = rawUrl ? normalizeHttpUrl(rawUrl) : undefined;
  if (url === null) return reject('INVALID_URL');

  const title = cleanText(raw.title, 200);
  if (title && hasControlChar(title)) return reject('INVALID_TITLE');
  const itemId = cleanText(raw.itemId, 120);
  if (itemId && !SLUG_RE.test(itemId)) return reject('INVALID_ITEM_ID');

  if (mode === 'submission') {
    if (!title || !url) return reject('MISSING_FIELDS');
  } else if (!itemId && !url) return reject('MISSING_TARGET');
  return { ok: true as const, value: { title, url, itemId } };
}

export function validatePayload(
  raw: Record<string, unknown>,
): { ok: true; value: ValidatedSubmission } | { ok: false; response: Response } {
  if (typeof raw.website === 'string' && raw.website.trim()) return reject('INVALID_REQUEST');
  const mode = choice(raw.mode, 32, ALLOWED_MODES, '') as SubmitMode | '';
  if (!mode) return reject('INVALID_MODE');
  const turnstileToken = cleanText(raw.turnstileToken, 4096);
  if (!turnstileToken) return reject('MISSING_TURNSTILE');

  const target = validateTarget(raw, mode);
  if (!target.ok) return target;
  const index = raw.linkIndex;
  return {
    ok: true,
    value: {
      mode,
      ...target.value,
      summaryLang: choice(raw.summaryLang, 10, ALLOWED_LANGS, 'zh'),
      summary: cleanText(raw.summary, 600),
      access: choice(raw.access, 32, ALLOWED_ACCESS, 'open'),
      note: cleanText(raw.note, 2000),
      linkIndex: typeof index === 'number' && Number.isInteger(index) && index >= 0 ? index : undefined,
      reason: choice(raw.reason, 32, ALLOWED_REASONS, 'broken'),
      turnstileToken,
    },
  };
}

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/** The counter for this visitor and day. The address itself is never stored. */
async function limiterFor(request: Request, env: Env) {
  const ip = request.headers.get('cf-connecting-ip') ?? 'unknown';
  const day = new Date().toISOString().slice(0, 10);
  return env.SUBMIT_LIMITER!.getByName(await sha256Hex(`${env.IP_HASH_SALT!.trim()}:${day}:${ip}`));
}

function dailyLimit(env: Env): number {
  const limit = Number.parseInt(env.SUBMIT_DAILY_IP_LIMIT ?? '', 10);
  return Number.isFinite(limit) && limit > 0 ? limit : 10;
}

async function verifyTurnstile(
  token: string,
  request: Request,
  env: Env,
  deadline: AbortSignal,
): Promise<'ok' | 'failed' | 'upstream_error'> {
  const secret = env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) return 'failed';

  const form = new URLSearchParams();
  form.set('secret', secret);
  form.set('response', token);
  const ip = request.headers.get('cf-connecting-ip');
  if (ip) form.set('remoteip', ip);

  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
      signal: AbortSignal.any([deadline, AbortSignal.timeout(10_000)]),
    });
    if (!res.ok) return 'upstream_error';
    const data = (await res.json()) as { success?: boolean; hostname?: string };
    // A token solved on another site does not count here. Test keys report no real host.
    const elsewhere = data.hostname && data.hostname !== new URL(request.url).hostname && data.hostname !== 'example.com';
    return data.success === true && !elsewhere ? 'ok' : 'failed';
  } catch {
    return 'upstream_error';
  }
}

/**
 * Visitors' words in a fenced block. GitHub then renders no links, images or mentions from them,
 * although the issue is opened from the owner's account.
 */
function quoted(text: string): string {
  const longest = Math.max(2, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = '`'.repeat(longest + 1);
  return `${fence}text\n${text}\n${fence}`;
}

/** JSON strings are YAML strings. Backticks are escaped so that they cannot close the block. */
const yamlString = (text: string) => JSON.stringify(text).replaceAll('`', '\\u0060');

/** A title has no code blocks. A zero-width space stops @name and #1 from linking. */
const plainTitle = (text: string) => text.replace(/([@#])(?=\w)/g, '$1\u200b');

function buildGithubIssue(input: ValidatedSubmission): { title: string; body: string; labels: string[] } {
  if (input.mode === 'submission') {
    const issueTitle = `[Submission] ${plainTitle(input.title!)}`;
    const body = [
      '### Resource Recommendation (via Web Form)',
      '',
      '**Title and URL**',
      quoted(`${input.title}\n${input.url}`),
      `- **Access**: \`${input.access}\``,
      `- **Summary Language**: \`${input.summaryLang}\``,
      input.summary ? `\n**Summary**\n${quoted(input.summary)}` : null,
      input.note ? `\n**Notes**\n${quoted(input.note)}` : null,
      '',
      '#### Draft YAML Snippet',
      '````yaml',
      `title: ${yamlString(input.title!)}`,
      `access: ${input.access}`,
      'summary:',
      `  ${input.summaryLang}: ${yamlString(input.summary ?? '')}`,
      'links:',
      `  - url: ${yamlString(input.url!)}`,
      '    primary: true',
      '````',
    ]
      .filter((line) => line !== null)
      .join('\n');

    return {
      title: issueTitle,
      body,
      labels: ['submission', 'via-web-form'],
    };
  }

  const target = input.itemId ?? input.url ?? 'unknown';
  const issueTitle = `[Link Report] ${plainTitle(target)}`;
  const body = [
    '### Link / Record Issue Report (via Web Form)',
    '',
    input.itemId ? `- **Item ID**: \`${input.itemId}\`` : null,
    input.linkIndex != null ? `- **Link Index**: ${input.linkIndex}` : null,
    `- **Reason**: \`${input.reason}\``,
    input.url ? `\n**URL**\n${quoted(input.url)}` : null,
    input.note ? `\n**Details**\n${quoted(input.note)}` : null,
  ]
    .filter((line) => line !== null)
    .join('\n');

  return {
    title: issueTitle,
    body,
    labels: ['broken-link', 'via-web-form'],
  };
}

export function isSubmissionsConfigured(env: Env): boolean {
  return Boolean(
    env.GITHUB_REPO?.trim() &&
      env.GITHUB_ISSUES_TOKEN?.trim() &&
      env.TURNSTILE_SECRET_KEY?.trim() &&
      env.IP_HASH_SALT?.trim() &&
      env.SUBMIT_LIMITER,
  );
}

export async function handleSubmitRequest(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonResponse({ ok: false, code: 'METHOD_NOT_ALLOWED' }, 405);
  }

  if (!isSubmissionsConfigured(env)) {
    return jsonResponse({ ok: false, code: 'SUBMISSIONS_NOT_CONFIGURED' }, 503);
  }

  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout>;
  const expired = new Promise<Response>((resolve) => {
    timer = setTimeout(() => {
      resolve(jsonResponse({ ok: false, code: 'SUBMISSION_TIMEOUT' }, 504));
      controller.abort();
    }, SUBMIT_WORKER_MS);
  });
  return Promise.race([submit(request, env, controller.signal), expired]).finally(() => clearTimeout(timer));
}

async function submit(request: Request, env: Env, deadline: AbortSignal): Promise<Response> {
  const parsed = await readBoundedJson(request);
  if (!parsed.ok) return parsed.response;

  const validated = validatePayload(parsed.data);
  if (!validated.ok) return validated.response;

  const turnstileStatus = await verifyTurnstile(validated.value.turnstileToken, request, env, deadline);
  if (turnstileStatus === 'upstream_error') {
    return jsonResponse({ ok: false, code: 'TURNSTILE_UPSTREAM_ERROR' }, 502);
  }
  if (turnstileStatus === 'failed') {
    return jsonResponse({ ok: false, code: 'TURNSTILE_FAILED' }, 403);
  }

  const limiter = await limiterFor(request, env);
  deadline.throwIfAborted();
  if (!(await limiter.take(dailyLimit(env)))) {
    return jsonResponse({ ok: false, code: 'RATE_LIMITED' }, 429);
  }

  // Durable Object calls cannot be aborted. Never start an issue after the deadline.
  if (deadline.aborted) {
    await limiter.giveBack();
    deadline.throwIfAborted();
  }

  const issue = buildGithubIssue(validated.value);
  const repo = env.GITHUB_REPO!.trim();
  try {
    const ghRes = await fetch(`https://api.github.com/repos/${repo}/issues`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${env.GITHUB_ISSUES_TOKEN!.trim()}`,
        accept: 'application/vnd.github+json',
        'content-type': 'application/json',
        'user-agent': 'rinshiu-atlas-worker/1.0',
        'x-github-api-version': '2022-11-28',
      },
      body: JSON.stringify(issue),
      signal: AbortSignal.any([deadline, AbortSignal.timeout(10_000)]),
    });

    if (!ghRes.ok) {
      console.error('GitHub refused the issue', ghRes.status);
      await limiter.giveBack();
      return jsonResponse({ ok: false, code: 'GITHUB_UPSTREAM_ERROR' }, 502);
    }

    const created = (await ghRes.json()) as { number: number; html_url: string };
    return jsonResponse(
      {
        ok: true,
        issueNumber: created.number,
        issueUrl: created.html_url,
      },
      201,
    );
  } catch {
    // A timeout may still have opened the issue, so the attempt counts.
    return jsonResponse({ ok: false, code: 'GITHUB_UPSTREAM_ERROR' }, 502);
  }
}
