// @ts-expect-error -- @types/node is not installed in tsconfig; vitest runs in Node
import fs from 'node:fs';
// @ts-expect-error -- @types/node is not installed in tsconfig; vitest runs in Node
import path from 'node:path';
// @ts-expect-error -- @types/node is not installed in tsconfig; vitest runs in Node
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PALETTE,
  PALETTE_KEYS,
  PALETTE_META,
  contrastRatio,
  ensureMinContrast,
  hexToRgb,
  hexWithAlpha,
  hslToHex,
  isValidHex,
  mixHex,
  normalizeHex,
  parsePaletteJson,
  relativeLuminance,
  rgbToHex,
  rgbToHsl,
  sanitizePalette,
  serializePaletteJson,
  type StudioPalette,
} from '../palette';
import {
  applyThemeTokensToRoot,
  deriveThemeTokens,
  evaluateThemeContrast,
  formatTokensCss,
} from '../tokens';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const TOKENS_CSS_PATH = path.join(ROOT_DIR, 'src/styles/tokens.css');

function parseRootBlockTokens(cssText: string): Record<string, string> {
  const beforeMedia = cssText.split('@media')[0] ?? cssText;
  const rootMatch = beforeMedia.match(/:root\s*\{([\s\S]*?)\}/);
  if (!rootMatch) return {};
  const result: Record<string, string> = {};
  for (const match of rootMatch[1].matchAll(/(--[a-zA-Z0-9_-]+)\s*:\s*([^;]+);/g)) {
    result[match[1]] = match[2].trim();
  }
  return result;
}

describe('theme palette math & serialization', () => {
  it('exposes frozen DEFAULT_PALETTE, PALETTE_KEYS, and PALETTE_META', () => {
    expect(Object.isFrozen(DEFAULT_PALETTE)).toBe(true);
    expect(Object.isFrozen(PALETTE_KEYS)).toBe(true);
    expect(Object.isFrozen(PALETTE_META)).toBe(true);
    expect(PALETTE_KEYS).toEqual(['primary', 'secondary', 'tertiary', 'quaternary', 'quinary']);
    expect(PALETTE_META.map((m) => m.key)).toEqual(PALETTE_KEYS);
    expect(DEFAULT_PALETTE).toEqual({
      primary: '#ed6a5a',
      secondary: '#f4f1bb',
      tertiary: '#9bc1bc',
      quaternary: '#5ca4a9',
      quinary: '#e6ebe0',
    });
  });

  it('validates, normalizes, and converts hex/rgb/hsl colours accurately', () => {
    expect(isValidHex('#abc')).toBe(true);
    expect(isValidHex('#ED6A5A')).toBe(true);
    expect(isValidHex('ed6a5a')).toBe(false);
    expect(isValidHex('#12345')).toBe(false);

    expect(normalizeHex(' #ABC ')).toBe('#aabbcc');
    expect(normalizeHex('ed6a5a')).toBe('#ed6a5a');
    expect(normalizeHex('not-hex')).toBeNull();

    expect(hexToRgb('#ed6a5a')).toEqual({ r: 237, g: 106, b: 90 });
    expect(rgbToHex(237, 106, 90)).toBe('#ed6a5a');

    const hsl = rgbToHsl(92, 164, 169);
    expect(hsl.h).toBeCloseTo(183.9, 1);
    expect(hslToHex(hsl.h, hsl.s, hsl.l)).toBe('#5ca4a9');

    expect(mixHex('#000000', '#ffffff', 0)).toBe('#000000');
    expect(mixHex('#000000', '#ffffff', 1)).toBe('#ffffff');
    expect(hexWithAlpha('#ed6a5a', 0.25)).toBe('rgba(237, 106, 90, 0.25)');
    expect(relativeLuminance('#000000')).toBe(0);
    expect(relativeLuminance('#ffffff')).toBe(1);
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
  });

  it('ensureMinContrast raises contrast while preserving hue when possible', () => {
    const adjusted = ensureMinContrast('#3b5552', '#16292b', 4.6, 'lighter');
    expect(contrastRatio(adjusted, '#16292b')).toBeGreaterThanOrEqual(4.6);

    const alreadyPassing = ensureMinContrast('#e6ebe0', '#16292b', 4.5, 'auto');
    expect(alreadyPassing).toBe('#e6ebe0');
  });

  it('round-trips serializePaletteJson / parsePaletteJson and rejects invalid JSON or missing keys', () => {
    const custom: StudioPalette = {
      primary: '#E11D48',
      secondary: '#FDE047',
      tertiary: '#94A3B8',
      quaternary: '#38BDF8',
      quinary: '#F8FAFC',
    };
    const json = serializePaletteJson(custom);
    expect(parsePaletteJson(json)).toEqual({
      primary: '#e11d48',
      secondary: '#fde047',
      tertiary: '#94a3b8',
      quaternary: '#38bdf8',
      quinary: '#f8fafc',
    });

    expect(parsePaletteJson('{invalid')).toBeNull();
    expect(parsePaletteJson('null')).toBeNull();
    expect(parsePaletteJson('[]')).toBeNull();
    expect(parsePaletteJson(JSON.stringify({ primary: '#112233' }))).toBeNull();
    expect(
      parsePaletteJson(
        JSON.stringify({
          ...custom,
          quinary: 'invalid',
        })
      )
    ).toBeNull();

    expect(sanitizePalette({ primary: '#123', secondary: 'not-a-hex' })).toEqual({
      ...DEFAULT_PALETTE,
      primary: '#112233',
    });
  });
});

describe('derived theme tokens & contrast checks', () => {
  it('passes all WCAG text (>= 4.5) and UI (>= 3.0) contrast checks on DEFAULT_PALETTE', () => {
    const checks = evaluateThemeContrast(DEFAULT_PALETTE);
    expect(checks.length).toBeGreaterThan(0);

    const textChecks = checks.filter((c) => c.category === 'text');
    const uiChecks = checks.filter((c) => c.category === 'ui');
    expect(textChecks.length).toBeGreaterThan(0);
    expect(uiChecks.length).toBeGreaterThan(0);

    for (const check of textChecks) {
      expect(check.minRatio).toBe(4.5);
      expect(check.ratio, `${check.id} (${check.fg} on ${check.bg})`).toBeGreaterThanOrEqual(4.5);
      expect(check.pass).toBe(true);
    }
    for (const check of uiChecks) {
      expect(check.minRatio).toBe(3.0);
      expect(check.ratio, `${check.id} (${check.fg} on ${check.bg})`).toBeGreaterThanOrEqual(3.0);
      expect(check.pass).toBe(true);
    }
  });

  it('recalculates neutrals and roles for a custom palette while keeping text-muted >= 4.5:1', () => {
    const custom: StudioPalette = {
      primary: '#f97316',
      secondary: '#fef08a',
      tertiary: '#b8a9c9',
      quaternary: '#6d597a',
      quinary: '#f4f1f8',
    };
    const defaultTokens = deriveThemeTokens(DEFAULT_PALETTE);
    const customTokens = deriveThemeTokens(custom);

    expect(customTokens['--bg']).not.toBe(defaultTokens['--bg']);
    expect(customTokens['--surface']).not.toBe(defaultTokens['--surface']);
    expect(customTokens['--role-drums']).toBe('#f97316');
    expect(customTokens['--role-lead']).toBe('#6d597a');
    expect(customTokens['--role-chords']).toBe('#b8a9c9');
    expect(customTokens['--role-percussion']).not.toBe(defaultTokens['--role-percussion']);

    expect(contrastRatio(customTokens['--text-muted'], customTokens['--surface'])).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(customTokens['--text-muted'], customTokens['--bg'])).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(customTokens['--text-muted'], customTokens['--raised'])).toBeGreaterThanOrEqual(4.5);
  });

  it('declares every key from deriveThemeTokens(DEFAULT_PALETTE) in src/styles/tokens.css with identical values', () => {
    const expectedTokens = deriveThemeTokens(DEFAULT_PALETTE);
    const tokensCss = fs.readFileSync(TOKENS_CSS_PATH, 'utf8');
    const declaredTokens = parseRootBlockTokens(tokensCss);

    expect(Object.keys(declaredTokens).sort()).toEqual(Object.keys(expectedTokens).sort());
    for (const [key, value] of Object.entries(expectedTokens)) {
      expect(declaredTokens[key], `mismatch for ${key}`).toBe(value);
    }
    expect(tokensCss).toContain('@media (prefers-reduced-motion: reduce)');
    expect(formatTokensCss(expectedTokens)).toBe(tokensCss.replace(/\r\n/g, '\n'));
  });

  it('contains zero off-palette legacy neon hexes in deriveThemeTokens(DEFAULT_PALETTE)', () => {
    const tokens = deriveThemeTokens(DEFAULT_PALETTE);
    const serialized = JSON.stringify(tokens).toLowerCase();
    for (const banned of ['#00e5ff', '#22c55e', '#ef4444', '#a87ffb', '#ff8a00', '#f15bb5']) {
      expect(serialized).not.toContain(banned);
    }
  });

  it('applyThemeTokensToRoot sets every derived CSS custom property on target element', () => {
    const setProps = new Map<string, string>();
    const fakeTarget = {
      style: {
        setProperty(name: string, value: string) {
          setProps.set(name, value);
        },
      },
    } as unknown as HTMLElement;

    const applied = applyThemeTokensToRoot(DEFAULT_PALETTE, fakeTarget);
    expect(setProps.size).toBe(Object.keys(applied).length);
    for (const [key, value] of Object.entries(applied)) {
      expect(setProps.get(key)).toBe(value);
    }
  });
});
