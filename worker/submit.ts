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
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;

function normalizeHttpUrl(raw: string): string | null {
  if (CONTROL_CHAR_RE.test(raw)) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.href;
  } catch {
    return null;
  }
}

export async function readBoundedJson(
  request: Request,
): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; response: Response }> {
  const cl = request.headers.get('content-length');
  if (cl !== null && /^\d+$/.test(cl.trim()) && Number.parseInt(cl.trim(), 10) > MAX_BODY_BYTES) {
    return { ok: false, response: jsonResponse({ ok: false, code: 'PAYLOAD_TOO_LARGE' }, 413) };
  }

  const reader = request.body?.getReader();
  if (!reader) {
    return { ok: false, response: jsonResponse({ ok: false, code: 'EMPTY_BODY' }, 400) };
  }

  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel();
      return { ok: false, response: jsonResponse({ ok: false, code: 'PAYLOAD_TOO_LARGE' }, 413) };
    }
    chunks.push(value);
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    const parsed = JSON.parse(textDecoder.decode(merged));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, response: jsonResponse({ ok: false, code: 'INVALID_JSON' }, 400) };
    }
    return { ok: true, data: parsed as Record<string, unknown> };
  } catch {
    return { ok: false, response: jsonResponse({ ok: false, code: 'INVALID_JSON' }, 400) };
  }
}

export function validatePayload(
  raw: Record<string, unknown>,
): { ok: true; value: ValidatedSubmission } | { ok: false; response: Response } {
  // Honeypot check
  if (typeof raw.website === 'string' && raw.website.trim().length > 0) {
    return { ok: false, response: jsonResponse({ ok: false, code: 'INVALID_REQUEST' }, 400) };
  }

  const modeRaw = cleanText(raw.mode, 32);
  if (!modeRaw || !ALLOWED_MODES.has(modeRaw)) {
    return { ok: false, response: jsonResponse({ ok: false, code: 'INVALID_MODE' }, 400) };
  }
  const mode = modeRaw as SubmitMode;

  const turnstileToken = cleanText(raw.turnstileToken, 4096);
  if (!turnstileToken) {
    return { ok: false, response: jsonResponse({ ok: false, code: 'MISSING_TURNSTILE' }, 400) };
  }

  const rawUrl = cleanText(raw.url, 500);
  let url: string | undefined;
  if (rawUrl) {
    const normalized = normalizeHttpUrl(rawUrl);
    if (!normalized) {
      return { ok: false, response: jsonResponse({ ok: false, code: 'INVALID_URL' }, 400) };
    }
    url = normalized;
  }

  const title = cleanText(raw.title, 200);
  if (title && CONTROL_CHAR_RE.test(title)) {
    return { ok: false, response: jsonResponse({ ok: false, code: 'INVALID_TITLE' }, 400) };
  }
  const summaryLangRaw = cleanText(raw.summaryLang, 10);
  const summaryLang = summaryLangRaw && ALLOWED_LANGS.has(summaryLangRaw) ? summaryLangRaw : 'zh';
  const summary = cleanText(raw.summary, 600);
  const accessRaw = cleanText(raw.access, 32);
  const access = accessRaw && ALLOWED_ACCESS.has(accessRaw) ? accessRaw : 'open';
  const note = cleanText(raw.note, 2000);
  const itemId = cleanText(raw.itemId, 120);
  if (itemId && !SLUG_RE.test(itemId)) {
    return { ok: false, response: jsonResponse({ ok: false, code: 'INVALID_ITEM_ID' }, 400) };
  }
  const reasonRaw = cleanText(raw.reason, 32);
  const reason = reasonRaw && ALLOWED_REASONS.has(reasonRaw) ? reasonRaw : 'broken';
  const linkIndex =
    typeof raw.linkIndex === 'number' && Number.isInteger(raw.linkIndex) && raw.linkIndex >= 0
      ? raw.linkIndex
      : undefined;

  if (mode === 'submission') {
    if (!title || !url) {
      return { ok: false, response: jsonResponse({ ok: false, code: 'MISSING_FIELDS' }, 400) };
    }
  } else {
    if (!itemId && !url) {
      return { ok: false, response: jsonResponse({ ok: false, code: 'MISSING_TARGET' }, 400) };
    }
  }

  return {
    ok: true,
    value: {
      mode,
      title,
      url,
      summaryLang,
      summary,
      access,
      note,
      itemId,
      linkIndex,
      reason,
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

async function checkAndConsumeRateLimit(request: Request, env: Env): Promise<boolean> {
  if (!env.ATLAS_RATE_LIMIT) return true;
  const limit = Number.parseInt(env.SUBMIT_DAILY_IP_LIMIT ?? '10', 10);
  if (!Number.isFinite(limit) || limit <= 0) return true;

  const ip =
    request.headers.get('cf-connecting-ip') ??
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    '127.0.0.1';
  const salt = env.IP_HASH_SALT?.trim() || 'rinshiu-atlas-default-salt';
  const day = new Date().toISOString().slice(0, 10);
  const key = `submit:${day}:${await sha256Hex(`${salt}:${ip}`)}`;

  const current = Number.parseInt((await env.ATLAS_RATE_LIMIT.get(key)) ?? '0', 10);
  if (current >= limit) {
    return false;
  }
  await env.ATLAS_RATE_LIMIT.put(key, String(current + 1), { expirationTtl: 86_400 });
  return true;
}

async function verifyTurnstile(
  token: string,
  request: Request,
  env: Env,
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
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return 'upstream_error';
    const data = (await res.json()) as { success?: boolean };
    return data.success === true ? 'ok' : 'failed';
  } catch {
    return 'upstream_error';
  }
}

function buildGithubIssue(input: ValidatedSubmission): { title: string; body: string; labels: string[] } {
  if (input.mode === 'submission') {
    const issueTitle = `[Submission] ${input.title}`;
    const body = [
      '### Resource Recommendation (via Web Form)',
      '',
      `- **Title**: ${input.title}`,
      `- **URL**: ${input.url}`,
      `- **Access**: \`${input.access}\``,
      `- **Summary Language**: \`${input.summaryLang}\``,
      input.summary ? `- **Summary**: ${input.summary}` : null,
      input.note ? `- **Notes**: ${input.note}` : null,
      '',
      '#### Draft YAML Snippet',
      '```yaml',
      `title: ${JSON.stringify(input.title)}`,
      `access: ${input.access}`,
      'summary:',
      `  ${input.summaryLang}: ${JSON.stringify(input.summary ?? '')}`,
      'links:',
      `  - url: ${JSON.stringify(input.url)}`,
      '    primary: true',
      '```',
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
  const issueTitle = `[Link Report] ${target}`;
  const body = [
    '### Link / Record Issue Report (via Web Form)',
    '',
    input.itemId ? `- **Item ID**: \`${input.itemId}\`` : null,
    input.linkIndex != null ? `- **Link Index**: ${input.linkIndex}` : null,
    input.url ? `- **URL**: ${input.url}` : null,
    `- **Reason**: \`${input.reason}\``,
    input.note ? `- **Details**: ${input.note}` : null,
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
      env.TURNSTILE_SECRET_KEY?.trim(),
  );
}

export async function handleSubmitRequest(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonResponse({ ok: false, code: 'METHOD_NOT_ALLOWED' }, 405);
  }

  if (!isSubmissionsConfigured(env)) {
    return jsonResponse({ ok: false, code: 'SUBMISSIONS_NOT_CONFIGURED' }, 503);
  }

  const parsed = await readBoundedJson(request);
  if (!parsed.ok) return parsed.response;

  const validated = validatePayload(parsed.data);
  if (!validated.ok) return validated.response;

  const turnstileStatus = await verifyTurnstile(validated.value.turnstileToken, request, env);
  if (turnstileStatus === 'upstream_error') {
    return jsonResponse({ ok: false, code: 'TURNSTILE_UPSTREAM_ERROR' }, 502);
  }
  if (turnstileStatus === 'failed') {
    return jsonResponse({ ok: false, code: 'TURNSTILE_FAILED' }, 403);
  }

  const allowed = await checkAndConsumeRateLimit(request, env);
  if (!allowed) {
    return jsonResponse({ ok: false, code: 'RATE_LIMITED' }, 429);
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
      signal: AbortSignal.timeout(10_000),
    });

    if (!ghRes.ok) {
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
    return jsonResponse({ ok: false, code: 'GITHUB_UPSTREAM_ERROR' }, 502);
  }
}
