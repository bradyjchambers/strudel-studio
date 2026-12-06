export interface RgbTuple {
  r: number;
  g: number;
  b: number;
}

/** Parses a CSS `#rrggbb`, `#rgb`, or `rgb(r, g, b)` string into 0..255 RGB channels. */
export function parseCssRgb(value: string): RgbTuple | null {
  const trimmed = value.trim();
  if (trimmed.startsWith('#')) {
    const hex = trimmed.slice(1);
    if (hex.length === 3) {
      const r = parseInt(hex[0] + hex[0], 16);
      const g = parseInt(hex[1] + hex[1], 16);
      const b = parseInt(hex[2] + hex[2], 16);
      if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
        return { r, g, b };
      }
    } else if (hex.length === 6) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
        return { r, g, b };
      }
    }
    return null;
  }

  const rgbMatch = trimmed.match(/^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)/i);
  if (rgbMatch) {
    return {
      r: Math.max(0, Math.min(255, Math.round(Number(rgbMatch[1])))),
      g: Math.max(0, Math.min(255, Math.round(Number(rgbMatch[2])))),
      b: Math.max(0, Math.min(255, Math.round(Number(rgbMatch[3])))),
    };
  }

  return null;
}

/** Linearly interpolates two CSS `#rrggbb` / `rgb(...)` colours for `t` in `[0, 1]`. */
export function lerpCssColor(lowCss: string, highCss: string, t: number): string {
  const low = parseCssRgb(lowCss);
  const high = parseCssRgb(highCss);
  if (!low || !high) return lowCss || highCss;
  const clamped = Math.max(0, Math.min(1, t));
  const r = Math.round(low.r + (high.r - low.r) * clamped);
  const g = Math.round(low.g + (high.g - low.g) * clamped);
  const b = Math.round(low.b + (high.b - low.b) * clamped);
  return `rgb(${r}, ${g}, ${b})`;
}
