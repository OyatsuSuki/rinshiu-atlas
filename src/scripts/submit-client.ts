import { UI_DICT, type Locale } from '../lib/i18n';
const t = UI_DICT[document.documentElement.lang as Locale];
const form = document.querySelector<HTMLFormElement>('#submit-form')!;
const get = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const send = get<HTMLButtonElement>('[type=submit]'),
  fallback = get('#fallback');
const params = new URLSearchParams(location.search);
const item = get<HTMLSelectElement>('[name=itemId]'),
  target = get<HTMLInputElement>('#problem input'),
  reason = get<HTMLSelectElement>('[name=reason]');
let links: string[] = [],
  report = false,
  token = '',
  busy = false,
  repo = 'OyatsuSuki/rinshiu-atlas';
function pick(index: number) {
  links = JSON.parse(item.selectedOptions[0]?.dataset.links ?? '[]');
  target.value = links[index] ?? '';
  target.required = !item.value;
  get('#urls').replaceChildren(...links.map((url) => new Option(url, url)));
}
item.onchange = () => {
  pick(0);
  update();
};
item.value = params.get('item') ?? '';
pick(Number(params.get('link') ?? 0));
if (params.get('mode') === 'correction') reason.value = 'other';
get<HTMLInputElement>('[name=title]').value = (params.get('q') ?? '').slice(0, 200);
function mode(on: boolean) {
  report = on;
  for (const [i, id] of ['#suggest', '#problem'].entries()) {
    const field = get<HTMLFieldSetElement>(id);
    field.disabled = field.hidden = Boolean(i) !== on;
    get(i ? '#report' : '#new').setAttribute('aria-pressed', String(!field.disabled));
  }
  update();
}
function payload() {
  const data = Object.fromEntries(new FormData(form));
  const index = links.indexOf(target.value);
  return {
    ...data,
    mode: report ? (reason.value === 'broken' ? 'broken-link' : 'correction') : 'submission',
    linkIndex: report && index >= 0 ? index : undefined,
  };
}
function update() {
  send.disabled = busy || !token;
  send.textContent = busy ? t.submitSubmitting : report ? t.submitButtonReport : t.submitButtonNew;
  const data: Record<string, unknown> = payload();
  const title =
    (report ? '[Link Report] ' : '[Submission] ') + (data.title || data.itemId || data.url || '');
  const body = Object.entries(data)
    .filter(([k, v]) => k !== 'website' && k !== 'cf-turnstile-response' && v != null && v !== '')
    .map(([k, v]) => k + ': ' + v)
    .join('\n\n');
  get<HTMLAnchorElement>('#fallback a').href =
    'https://github.com/' + repo + '/issues/new?' + new URLSearchParams({ title, body });
}
get('#new').onclick = () => mode(false);
get('#report').onclick = () => mode(true);
form.oninput = update;
mode(['broken-link', 'correction'].includes(params.get('mode') ?? ''));
function github() {
  fallback.hidden = false;
  send.hidden = true;
  get('#challenge').hidden = true;
  update();
}
type Widget = {
  render: (selector: string, options: Record<string, unknown>) => string;
  reset: (id: string) => void;
};
let widget: Widget, id: string;
async function init() {
  const res = await fetch('/api/config', { signal: AbortSignal.timeout(10000) });
  if (!res.ok) return github();
  const config = await res.json();
  if (config.githubRepo) repo = config.githubRepo;
  if (!config.submissionsEnabled || !config.turnstileSiteKey) return github();
  const script = document.createElement('script');
  script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  script.onerror = github;
  script.onload = () => {
    try {
      widget = (window as typeof window & { turnstile: Widget }).turnstile;
      const sky = document.documentElement.dataset.sky ?? '';
      id = widget.render('#challenge', {
        sitekey: config.turnstileSiteKey,
        size: 'flexible',
        theme: sky === 'midnight' || sky === 'twilight' ? 'dark' : 'light',
        'response-field': false,
        callback: (v: string) => {
          token = v;
          update();
        },
        'expired-callback': () => {
          token = '';
          update();
        },
        'error-callback': github,
      });
    } catch {
      github();
    }
  };
  document.head.append(script);
}
init().catch(github);
form.onsubmit = async (e) => {
  e.preventDefault();
  if (busy || !token || send.hidden) return;
  busy = true;
  update();
  get('[role=alert]').hidden = true;
  try {
    const res = await fetch('/api/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload(), turnstileToken: token }),
    });
    if (res.status === 503) return github();
    const result = await res.json();
    if (!res.ok || !result.ok) throw Error();
    const a = get<HTMLAnchorElement>('#success a');
    a.href = result.issueUrl;
    get('#success a span').textContent = t.submitSuccessIssueLink.replace('{n}', result.issueNumber);
    form.hidden = true;
    get('#success').hidden = false;
    a.focus();
  } catch {
    get('[role=alert]').hidden = false;
    token = '';
    widget.reset(id);
  } finally {
    busy = false;
    update();
  }
};
