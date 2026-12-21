export interface Env {
  ASSETS: Fetcher;
  ATLAS_PRESENCE?: DurableObjectNamespace;
  SUBMIT_LIMITER?: DurableObjectNamespace<import('./limiter').SubmitLimiter>;
  GITHUB_REPO?: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
  GITHUB_ISSUES_TOKEN?: string;
  IP_HASH_SALT?: string;
  SUBMIT_DAILY_IP_LIMIT?: string;
}

export type SubmitMode = 'submission' | 'broken-link' | 'correction';

export interface ValidatedSubmission {
  mode: SubmitMode;
  title?: string;
  url?: string;
  summaryLang?: string;
  summary?: string;
  access?: string;
  note?: string;
  itemId?: string;
  linkIndex?: number;
  reason?: string;
  turnstileToken: string;
}
