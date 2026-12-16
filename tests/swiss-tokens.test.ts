import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const cssPath = path.join(root, 'src/styles/atlas.css');

describe('RINSHIU Atlas Swiss-optical tokens and 5-language typographic guardrails', () => {
  it('defines daylight & midnight Precision Optical Lab palette tokens and anti-slop guards', () => {
    const css = fs.readFileSync(cssPath, 'utf-8');

    for (const token of [
      '#F2F4F6', '#F8F9FA', '#E6EAEE', '#10141A', '#343D48', '#535E6B', '#154A8A', '#9A5408',
      '#090C11', '#0F131B', '#161C27', '#EEF2F6', '#A6B2C1', '#7E8C9E', '#72CBE8', '#DFA24C',
    ]) {
      expect(css.toUpperCase()).toContain(token);
    }

    for (const cssVar of [
      '--bg-page',
      '--surface-solid',
      '--surface-elevated',
      '--ink',
      '--ink-2',
      '--ink-3',
      '--accent',
      '--accent-warm',
      '--accent-ink',
      '--rule',
      '--rule-strong',
      '--border-control',
      '--font-display',
      '--font-sans',
      '--font-mono',
    ]) {
      expect(css).toContain(cssVar);
    }

    // Strict anti-slop guards
    expect(css).not.toContain('backdrop-filter');
    expect(css).not.toContain('#00FFFF');
    expect(css).not.toContain('#00E5FF');
    expect(css).not.toContain('#22D3EE');
    expect(css).not.toContain('#FF442B');
  });

  it('retains core 5-language typographic rules and keeps generic hover rules inside @layer base', () => {
    const css = fs.readFileSync(cssPath, 'utf-8');

    expect(css).toContain(':lang(ja)');
    expect(css).toContain('tabular-nums');
    expect(css).toContain('overflow-wrap: anywhere');

    const componentsIdx = css.indexOf('@layer components');
    expect(componentsIdx).toBeGreaterThan(0);

    const afterBase = css.slice(componentsIdx);
    expect(afterBase).not.toMatch(/(?:^|[,\n])\s*(?:a|button):hover\b/);
    expect(css.slice(0, componentsIdx)).toMatch(/\ba:hover\b/);
    expect(css.slice(0, componentsIdx)).toMatch(/\bbutton:hover\b/);
  });
});
