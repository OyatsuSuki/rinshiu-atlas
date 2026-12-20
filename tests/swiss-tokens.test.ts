import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const cssPath = path.join(root, 'src/styles/atlas.css');

function parseCustomPropsInSelector(css: string, selector: string): Record<string, string> {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`));
  if (!match) return {};
  const vars: Record<string, string> = {};
  for (const [, name, value] of match[1].matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
    vars[name] = value.trim().toUpperCase();
  }
  return vars;
}

describe('RINSHIU Atlas Swiss-optical tokens and 5-language typographic guardrails', () => {
  it('keeps character-based UI icons out of interactive component controls and CSS generated content', () => {
    const pseudoIconRe = /[▾▼↗×←●⧉✓]/g;
    const componentsDir = path.join(root, 'src', 'components');
    for (const file of fs.readdirSync(componentsDir)) {
      if (!file.endsWith('.astro')) continue;
      const text = fs.readFileSync(path.join(componentsDir, file), 'utf8');
      // Inspect interactive chrome markup (<button>, <summary>, <a>) without flagging editorial prose
      const controls = text.match(/<(button|summary|a)\b[^>]*>[\s\S]*?<\/\1>/gi) ?? [];
      for (const control of controls) {
        expect(control.match(pseudoIconRe), `${file}: ${control.slice(0, 80)}`).toBeNull();
      }
    }

    const css = fs.readFileSync(cssPath, 'utf8');
    const contentDecls = css.match(/content\s*:\s*[^;]+;/gi) ?? [];
    for (const decl of contentDecls) {
      expect(decl.match(pseudoIconRe), `atlas.css: ${decl}`).toBeNull();
    }
  });

  it('assigns exact Precision Optical Lab palette variables per sky phase and enforces anti-slop guards', () => {
    const css = fs.readFileSync(cssPath, 'utf-8');

    const rootVars = parseCustomPropsInSelector(css, ':root');
    const dawnVars = { ...rootVars, ...parseCustomPropsInSelector(css, ':root[data-sky="dawn"]') };
    const darkBaseVars = {
      ...rootVars,
      ...parseCustomPropsInSelector(css, ':root:is([data-sky="midnight"], [data-sky="twilight"])'),
    };
    const twilightVars = {
      ...darkBaseVars,
      ...parseCustomPropsInSelector(css, ':root[data-sky="twilight"]'),
    };

    const expectedByPhase: Record<string, { actual: Record<string, string>; expected: Record<string, string> }> = {
      daylight: {
        actual: rootVars,
        expected: {
          '--bg-page': '#F2F4F6',
          '--surface-solid': '#F8F9FA',
          '--surface-elevated': '#E6EAEE',
          '--ink': '#10141A',
          '--ink-2': '#343D48',
          '--ink-3': '#535E6B',
          '--accent': '#154A8A',
          '--accent-warm': '#9A5408',
          '--accent-ink': '#F8F9FA',
        },
      },
      dawn: {
        actual: dawnVars,
        expected: {
          '--bg-page': '#EAECEB',
          '--surface-solid': '#F2F4F3',
          '--surface-elevated': '#DFE3E4',
          '--ink': '#12171D',
          '--ink-2': '#36404B',
          '--ink-3': '#515C68',
          '--accent': '#184E86',
          '--accent-warm': '#924F08',
          '--accent-ink': '#F2F4F3',
        },
      },
      twilight: {
        actual: twilightVars,
        expected: {
          '--bg-page': '#12161E',
          '--surface-solid': '#181D27',
          '--surface-elevated': '#1F2633',
          '--ink': '#EBF0F5',
          '--ink-2': '#A9B5C4',
          '--ink-3': '#8594A6',
          '--accent': '#6BC2DF',
          '--accent-warm': '#D89A46',
          '--accent-ink': '#090C11',
        },
      },
      midnight: {
        actual: darkBaseVars,
        expected: {
          '--bg-page': '#090C11',
          '--surface-solid': '#0F131B',
          '--surface-elevated': '#161C27',
          '--ink': '#EEF2F6',
          '--ink-2': '#A6B2C1',
          '--ink-3': '#7E8C9E',
          '--accent': '#72CBE8',
          '--accent-warm': '#DFA24C',
          '--accent-ink': '#090C11',
        },
      },
    };

    for (const [phase, { actual, expected }] of Object.entries(expectedByPhase)) {
      for (const [varName, hex] of Object.entries(expected)) {
        expect(actual[varName], `${phase} ${varName}`).toBe(hex);
      }
    }

    for (const cssVar of [
      '--cat-edition',
      '--cat-dict',
      '--cat-book',
      '--cat-library',
      '--cat-paper',
      '--cat-index',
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
    expect(css.toLowerCase()).not.toContain('cormorant');
    expect(css.toUpperCase()).not.toContain('#00FFFF');
    expect(css.toUpperCase()).not.toContain('#00E5FF');
    expect(css.toUpperCase()).not.toContain('#22D3EE');
    expect(css.toUpperCase()).not.toContain('#FF442B');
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
