/**
 * Base 5-colour Studio palette and pure colour / WCAG 2.1 contrast math.
 *
 * This module is the single source of truth for the five default palette hexes
 * (OVERHAUL.md §7B.1, D18, D19).
 */

export interface StudioPalette {
  primary: string;
  secondary: string;
  tertiary: string;
  quaternary: string;
  quinary: string;
}

export type PaletteKey = keyof StudioPalette;

export interface PaletteKeyMeta {
  key: PaletteKey;
  label: string;
  name: string;
  description: string;
}

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface HslColor {
  h: number;
  s: number;
  l: number;
}

export const PALETTE_KEYS: readonly PaletteKey[] = Object.freeze([
  'primary',
  'secondary',
  'tertiary',
  'quaternary',
  'quinary',
]);

export const DEFAULT_PALETTE: Readonly<StudioPalette> = Object.freeze({
  primary: '#ed6a5a',
  secondary: '#f4f1bb',
  tertiary: '#9bc1bc',
  quaternary: '#5ca4a9',
  quinary: '#e6ebe0',
});

export const PALETTE_META: readonly PaletteKeyMeta[] = Object.freeze([
  {
    key: 'primary',
    label: 'Primary',
    name: 'Coral',
    description: 'Play CTA, active tab underline, focus accent, record/error, drums family',
  },
  {
    key: 'secondary',
    label: 'Secondary',
    name: 'Butter',
    description: 'Selection ring, playhead, LFO-active dot, drag target, peak hold',
  },
  {
    key: 'tertiary',
    label: 'Tertiary',
    name: 'Sage',
    description: 'Secondary text, hush outline, soft hover tints, harmony & space family',
  },
  {
    key: 'quaternary',
    label: 'Quaternary',
    name: 'Teal',
    description: 'Neutral surface hue seed, secondary actions, knob arcs, ready status, bass/lead family',
  },
  {
    key: 'quinary',
    label: 'Quinary',
    name: 'Paper',
    description: 'Primary text on dark surfaces, custom role tint, high-contrast foregrounds',
  },
]);

const HEX_COLOR_RE = /^#?(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const STRICT_HEX_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Returns true when `value` is a `#rgb` or `#rrggbb` hex colour string. */
export function isValidHex(value: unknown): value is string {
  return typeof value === 'string' && STRICT_HEX_RE.test(value.trim());
}

/** Normalizes a 3- or 6-digit hex string (with or without `#`) to lowercase `#rrggbb`, or `null` if invalid. */
export function normalizeHex(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!HEX_COLOR_RE.test(trimmed)) return null;
  const bare = trimmed.startsWith('#') ? trimmed.slice(1) : trimmed;
  const expanded =
    bare.length === 3
      ? `${bare[0]}${bare[0]}${bare[1]}${bare[1]}${bare[2]}${bare[2]}`
      : bare;
  return `#${expanded.toLowerCase()}`;
}

/** Converts a hex colour to 0..255 sRGB channels. */
export function hexToRgb(hex: string): RgbColor {
  const normalized = normalizeHex(hex);
  if (!normalized) {
    throw new Error(`Invalid hex colour: ${hex}`);
  }
  return {
    r: parseInt(normalized.slice(1, 3), 16),
    g: parseInt(normalized.slice(3, 5), 16),
    b: parseInt(normalized.slice(5, 7), 16),
  };
}

/** Converts 0..255 sRGB channels to a lowercase `#rrggbb` hex string. */
export function rgbToHex(r: number, g: number, b: number): string {
  const toByte = (v: number) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0');
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`;
}

/** Converts 0..255 sRGB channels to HSL (`h` in `[0, 360)`, `s` and `l` in `[0, 100]`). */
export function rgbToHsl(r: number, g: number, b: number): HslColor {
  const rn = clamp(r, 0, 255) / 255;
  const gn = clamp(g, 0, 255) / 255;
  const bn = clamp(b, 0, 255) / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;

  if (max === min) {
    return { h: 0, s: 0, l: l * 100 };
  }

  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) {
    h = (gn - bn) / d + (gn < bn ? 6 : 0);
  } else if (max === gn) {
    h = (bn - rn) / d + 2;
  } else {
    h = (rn - gn) / d + 4;
  }

  return {
    h: ((h * 60) % 360 + 360) % 360,
    s: s * 100,
    l: l * 100,
  };
}

/** Converts HSL (`h` degrees, `s` 0..100, `l` 0..100) to lowercase `#rrggbb`. */
export function hslToHex(h: number, s: number, l: number): string {
  const hn = ((h % 360) + 360) % 360;
  const sn = clamp(s, 0, 100) / 100;
  const ln = clamp(l, 0, 100) / 100;

  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = ln - c / 2;

  let rp = 0;
  let gp = 0;
  let bp = 0;
  if (hn < 60) {
    rp = c;
    gp = x;
  } else if (hn < 120) {
    rp = x;
    gp = c;
  } else if (hn < 180) {
    gp = c;
    bp = x;
  } else if (hn < 240) {
    gp = x;
    bp = c;
  } else if (hn < 300) {
    rp = x;
    bp = c;
  } else {
    rp = c;
    bp = x;
  }

  return rgbToHex((rp + m) * 255, (gp + m) * 255, (bp + m) * 255);
}

/** Linearly mixes two hex colours in sRGB (`weightB` clamped to `[0, 1]`). */
export function mixHex(hexA: string, hexB: string, weightB: number): string {
  const t = clamp(weightB, 0, 1);
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  return rgbToHex(
    a.r + (b.r - a.r) * t,
    a.g + (b.g - a.g) * t,
    a.b + (b.b - a.b) * t
  );
}

/** Formats a hex colour with an alpha channel as `rgba(r, g, b, a)`. */
export function hexWithAlpha(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  const a = Number(clamp(alpha, 0, 1).toFixed(4));
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

/** Computes WCAG 2.1 relative luminance in `[0, 1]`. */
export function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const linearize = (channel: number): number => {
    const srgb = channel / 255;
    return srgb <= 0.04045 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

/** Computes WCAG 2.1 contrast ratio in `[1, 21]` between two hex colours. */
export function contrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

function searchLightnessForContrast(
  hue: number,
  saturation: number,
  startL: number,
  targetL: number,
  bgHex: string,
  minRatio: number
): string | null {
  const extremeHex = hslToHex(hue, saturation, targetL);
  if (contrastRatio(extremeHex, bgHex) < minRatio) {
    return null;
  }

  let low = Math.min(startL, targetL);
  let high = Math.max(startL, targetL);
  const movingUp = targetL > startL;

  for (let i = 0; i < 28; i += 1) {
    const mid = (low + high) / 2;
    const candidate = hslToHex(hue, saturation, mid);
    if (contrastRatio(candidate, bgHex) >= minRatio) {
      if (movingUp) {
        high = mid;
      } else {
        low = mid;
      }
    } else if (movingUp) {
      low = mid;
    } else {
      high = mid;
    }
  }

  const boundary = movingUp ? high : low;
  let result = hslToHex(hue, saturation, boundary);
  if (contrastRatio(result, bgHex) < minRatio) {
    const step = movingUp ? 0.5 : -0.5;
    for (let l = boundary; movingUp ? l <= targetL : l >= targetL; l += step) {
      const candidate = hslToHex(hue, saturation, l);
      if (contrastRatio(candidate, bgHex) >= minRatio) {
        result = candidate;
        break;
      }
    }
  }
  return contrastRatio(result, bgHex) >= minRatio ? result : extremeHex;
}

/**
 * Adjusts `fgHex` lightness along its HSL hue/saturation until it reaches at least
 * `minRatio` contrast against `bgHex`.
 */
export function ensureMinContrast(
  fgHex: string,
  bgHex: string,
  minRatio: number,
  dir: 'lighter' | 'darker' | 'auto' = 'auto'
): string {
  const normalizedFg = normalizeHex(fgHex);
  const normalizedBg = normalizeHex(bgHex);
  if (!normalizedFg || !normalizedBg) {
    throw new Error(`Invalid hex colour in ensureMinContrast(${fgHex}, ${bgHex})`);
  }

  if (contrastRatio(normalizedFg, normalizedBg) >= minRatio) {
    return normalizedFg;
  }

  const { r, g, b } = hexToRgb(normalizedFg);
  const { h, s, l } = rgbToHsl(r, g, b);
  const preferLighter =
    dir === 'lighter' ? true : dir === 'darker' ? false : relativeLuminance(normalizedBg) < 0.5;

  const primaryTry = searchLightnessForContrast(
    h,
    s,
    l,
    preferLighter ? 100 : 0,
    normalizedBg,
    minRatio
  );
  if (primaryTry) return primaryTry;

  if (dir === 'auto') {
    const fallbackTry = searchLightnessForContrast(
      h,
      s,
      l,
      preferLighter ? 0 : 100,
      normalizedBg,
      minRatio
    );
    if (fallbackTry) return fallbackTry;
  }

  // Last-resort desaturated grayscale adjustment when full saturation cannot reach minRatio.
  const grayTry = searchLightnessForContrast(0, 0, l, preferLighter ? 100 : 0, normalizedBg, minRatio);
  if (grayTry) return grayTry;

  const whiteHex = hslToHex(0, 0, 100);
  const blackHex = hslToHex(0, 0, 0);
  return contrastRatio(whiteHex, normalizedBg) >= contrastRatio(blackHex, normalizedBg)
    ? whiteHex
    : blackHex;
}

/** Sanitizes an unknown input into a valid `StudioPalette`, falling back per-key to `DEFAULT_PALETTE`. */
export function sanitizePalette(raw: unknown): StudioPalette {
  const result: StudioPalette = { ...DEFAULT_PALETTE };
  if (!isPlainObject(raw)) return result;

  for (const key of PALETTE_KEYS) {
    const normalized = normalizeHex(raw[key]);
    if (normalized) {
      result[key] = normalized;
    }
  }
  return result;
}

/** Serializes a `StudioPalette` as pretty-printed normalized JSON. */
export function serializePaletteJson(palette: StudioPalette): string {
  return JSON.stringify(sanitizePalette(palette), null, 2);
}

/** Parses JSON into a valid `StudioPalette`, returning `null` if malformed or missing any valid palette key. */
export function parsePaletteJson(json: string): StudioPalette | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }

  if (!isPlainObject(parsed)) return null;

  const next = {} as StudioPalette;
  for (const key of PALETTE_KEYS) {
    const normalized = normalizeHex(parsed[key]);
    if (!normalized) return null;
    next[key] = normalized;
  }
  return next;
}
