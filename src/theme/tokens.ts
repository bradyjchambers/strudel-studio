import {
  DEFAULT_PALETTE,
  contrastRatio,
  ensureMinContrast,
  hexToRgb,
  hexWithAlpha,
  hslToHex,
  mixHex,
  rgbToHsl,
  sanitizePalette,
  type StudioPalette,
} from './palette';

export interface ContrastCheckResult {
  id: string;
  label: string;
  category: 'text' | 'ui';
  fg: string;
  bg: string;
  fgToken: string;
  bgToken: string;
  ratio: number;
  minRatio: number;
  pass: boolean;
}

const TOKEN_SCALE_AND_TYPE: Readonly<Record<string, string>> = Object.freeze({
  '--space-1': '4px',
  '--space-2': '8px',
  '--space-3': '12px',
  '--space-4': '16px',
  '--space-6': '24px',
  '--space-8': '32px',
  '--radius-panel': '10px',
  '--radius-control': '6px',
  '--radius-pill': '999px',
  '--motion-fast': '120ms',
  '--motion-base': '200ms',
  '--ease-out': 'cubic-bezier(0.16, 1, 0.3, 1)',
  '--font-sans': "system-ui, -apple-system, 'Segoe UI', sans-serif",
  '--font-mono': "ui-monospace, 'Cascadia Code', 'Fira Code', Consolas, monospace",
});

function deriveNeutralScale(quaternaryHex: string) {
  const rgb = hexToRgb(quaternaryHex);
  const { h, s } = rgbToHsl(rgb.r, rgb.g, rgb.b);
  const baseSat = s < 1 ? 0 : Math.min(34, Math.max(12, s * 1.05));
  const borderSat = s < 1 ? 0 : Math.min(28, baseSat);

  const deepestBg = hslToHex(h, baseSat, 5.5);
  const darkerBg = hslToHex(h, baseSat, 7.0);
  const bg = hslToHex(h, Math.min(35, baseSat * 1.08), 9.0);
  const surface = hslToHex(h, baseSat, 12.75);
  const raised = hslToHex(h, baseSat, 18.0);
  const hover = hslToHex(h, baseSat, 21.5);
  const border = hslToHex(h, borderSat, 24.0);
  const borderStrong = ensureMinContrast(
    hslToHex(h, borderSat, 34.5),
    surface,
    3.05,
    'lighter'
  );

  return {
    deepestBg,
    darkerBg,
    bg,
    surface,
    raised,
    hover,
    border,
    borderStrong,
  };
}

function deriveRoleShades(palette: StudioPalette, surface: string) {
  const pRgb = hexToRgb(palette.primary);
  const pHsl = rgbToHsl(pRgb.r, pRgb.g, pRgb.b);
  const qRgb = hexToRgb(palette.quaternary);
  const qHsl = rgbToHsl(qRgb.r, qRgb.g, qRgb.b);
  const tRgb = hexToRgb(palette.tertiary);
  const tHsl = rgbToHsl(tRgb.r, tRgb.g, tRgb.b);

  const drums = palette.primary;
  const percussion = hslToHex(pHsl.h, Math.min(100, pHsl.s * 1.02), Math.min(86, pHsl.l + 12.5));
  const sampler = ensureMinContrast(
    hslToHex(pHsl.h, pHsl.s * 0.72, Math.max(24, pHsl.l - 12)),
    surface,
    3.1,
    'lighter'
  );

  const bass = ensureMinContrast(
    hslToHex(qHsl.h, Math.min(100, qHsl.s * 1.15), Math.max(24, qHsl.l - 12)),
    surface,
    3.1,
    'lighter'
  );
  const lead = palette.quaternary;
  const arp = hslToHex(qHsl.h, Math.min(100, qHsl.s * 1.2), Math.min(84, qHsl.l + 14));

  const chords = palette.tertiary;
  const pad = hslToHex(tHsl.h, Math.min(100, tHsl.s * 1.12), Math.min(88, tHsl.l + 11));
  const texture = ensureMinContrast(
    hslToHex(tHsl.h, tHsl.s * 0.75, Math.max(24, tHsl.l - 16)),
    surface,
    3.1,
    'lighter'
  );
  const custom = hexWithAlpha(palette.quinary, 0.6);

  return {
    drums,
    percussion,
    sampler,
    bass,
    lead,
    arp,
    chords,
    pad,
    texture,
    custom,
    qHsl,
    tHsl,
  };
}

/**
 * Derives the complete CSS custom property dictionary from a 5-colour `StudioPalette`.
 * Includes all new semantic/role/scale tokens as well as every legacy token used by
 * existing CSS and components, mapped strictly to the palette + derived neutrals.
 */
export function deriveThemeTokens(
  palette: StudioPalette = DEFAULT_PALETTE
): Record<string, string> {
  const p = sanitizePalette(palette);
  const {
    deepestBg,
    darkerBg,
    bg,
    surface,
    raised,
    hover,
    border,
    borderStrong,
  } = deriveNeutralScale(p.quaternary);

  const roles = deriveRoleShades(p, surface);
  const { qHsl, tHsl } = roles;

  const text = p.quinary;
  const textDim = p.tertiary;
  const mutedSeed = hslToHex(tHsl.h, Math.min(tHsl.s, 40), Math.max(20, tHsl.l - 22));
  const textMuted = ensureMinContrast(
    ensureMinContrast(
      ensureMinContrast(mutedSeed, raised, 4.6, 'lighter'),
      surface,
      4.6,
      'lighter'
    ),
    bg,
    4.6,
    'lighter'
  );
  const ink = bg;

  const primaryTint = p.primary;
  const secondaryTint = p.secondary;
  const quaternaryTint = p.quaternary;
  const tertiaryTint = p.tertiary;
  const quinaryTint = p.quinary;

  const vizHueStart = Math.round(tHsl.h);
  const vizHueSpan = Math.round(((qHsl.h - tHsl.h + 540) % 360) - 180);
  const vizSat = `${Math.round(qHsl.s)}%`;
  const vizLight = `${Math.round((tHsl.l + qHsl.l) / 2)}%`;

  return {
    // New semantic neutrals & text (§7B.1, D18)
    '--bg': bg,
    '--surface': surface,
    '--raised': raised,
    '--border': border,
    '--border-strong': borderStrong,
    '--hover': hover,
    '--text': text,
    '--text-dim': textDim,
    '--text-muted': textMuted,
    '--ink': ink,

    // Palette identity & semantic actions (§7B.2)
    '--primary': p.primary,
    '--secondary': p.secondary,
    '--tertiary': p.tertiary,
    '--quaternary': p.quaternary,
    '--quinary': p.quinary,
    '--accent': p.primary,
    '--accent-secondary': p.quaternary,
    '--select': p.secondary,
    '--soft': hexWithAlpha(tertiaryTint, 0.14),
    '--status-ok': p.quaternary,
    '--status-warn': p.secondary,
    '--status-err': p.primary,

    // Role colours (§7B.3)
    '--role-drums': roles.drums,
    '--role-percussion': roles.percussion,
    '--role-sampler': roles.sampler,
    '--role-bass': roles.bass,
    '--role-lead': roles.lead,
    '--role-arp': roles.arp,
    '--role-chords': roles.chords,
    '--role-pad': roles.pad,
    '--role-texture': roles.texture,
    '--role-custom': roles.custom,

    // Code syntax highlighting (§7B.2)
    '--syntax-keyword': p.primary,
    '--syntax-string': p.secondary,
    '--syntax-fn': p.quaternary,
    '--syntax-number': p.tertiary,
    '--syntax-comment': textMuted,
    '--syntax-punct': hexWithAlpha(quinaryTint, 0.65),

    // Analyser tokens (§7B.2)
    '--viz-bar-low': p.tertiary,
    '--viz-bar-high': p.quaternary,
    '--viz-peak': p.secondary,
    '--viz-wave': p.quaternary,
    '--viz-idle-line': hexWithAlpha(quinaryTint, 0.12),
    '--viz-bar-hue-start': String(vizHueStart),
    '--viz-bar-hue-span': String(vizHueSpan),
    '--viz-bar-sat': vizSat,
    '--viz-bar-light': vizLight,

    // Scale, motion & typography (§7B.4)
    ...TOKEN_SCALE_AND_TYPE,

    // Legacy surface & border tokens remapped to derived neutrals
    '--bg-deep': bg,
    '--bg-panel': surface,
    '--bg-surface': raised,
    '--bg-elevated': hover,
    '--bg-hover': mixHex(raised, border, 0.6),
    '--bg-transport': `linear-gradient(180deg, ${surface} 0%, ${bg} 100%)`,
    '--bg-lcd': darkerBg,
    '--bg-led-off': border,
    '--bg-viz': deepestBg,
    '--bg-input-dark': bg,
    '--bg-chip': mixHex(bg, surface, 0.35),
    '--bg-step-led-off': mixHex(bg, surface, 0.5),
    '--bg-notation': mixHex(bg, surface, 0.4),
    '--bg-code-input': darkerBg,
    '--bg-euclid': mixHex(bg, surface, 0.45),
    '--bg-pad-sharp': mixHex(bg, surface, 0.55),
    '--bg-rack': mixHex(bg, surface, 0.35),
    '--bg-adsr': darkerBg,
    '--bg-popover': surface,
    '--bg-code-editor': deepestBg,
    '--scrollbar-thumb-hover': borderStrong,
    '--border-subtle': border,

    // Legacy text tokens remapped to palette text
    '--text-primary': text,
    '--text-secondary': textDim,
    '--text-on-accent': ink,
    '--text-on-accent-dark': ink,
    '--color-white': p.quinary,

    // Legacy accent & status tokens remapped strictly to the 5-colour palette
    '--accent-cyan': p.quaternary,
    '--accent-amber': p.secondary,
    '--accent-green': p.quaternary,
    '--accent-red': p.primary,
    '--accent-gold': p.secondary,
    '--accent-magenta': roles.percussion,
    '--accent-lime': p.tertiary,
    '--accent-violet': roles.arp,
    '--accent-coral': p.primary,
    '--accent-teal': p.quaternary,
    '--accent-pink': roles.percussion,
    '--accent-green-bright': roles.arp,
    '--accent-yellow': p.secondary,
    '--accent-amber-mute': mixHex(p.secondary, surface, 0.2),
    '--accent-red-soft': roles.percussion,
    '--accent-red-light': mixHex(p.primary, p.quinary, 0.45),

    // Legacy alpha tints, borders & shadows derived from palette colours
    '--tint-cyan-04': hexWithAlpha(quaternaryTint, 0.04),
    '--tint-cyan-06': hexWithAlpha(quaternaryTint, 0.06),
    '--tint-cyan-08': hexWithAlpha(quaternaryTint, 0.08),
    '--tint-cyan-12': hexWithAlpha(quaternaryTint, 0.12),
    '--tint-cyan-14': hexWithAlpha(quaternaryTint, 0.14),
    '--tint-cyan-15': hexWithAlpha(quaternaryTint, 0.15),
    '--tint-cyan-16': hexWithAlpha(quaternaryTint, 0.16),
    '--tint-cyan-18': hexWithAlpha(quaternaryTint, 0.18),
    '--tint-cyan-25': hexWithAlpha(quaternaryTint, 0.25),
    '--border-cyan-35': hexWithAlpha(quaternaryTint, 0.35),
    '--border-cyan-45': hexWithAlpha(quaternaryTint, 0.45),

    '--tint-red-12': hexWithAlpha(primaryTint, 0.12),
    '--tint-red-16': hexWithAlpha(primaryTint, 0.16),
    '--tint-red-20': hexWithAlpha(primaryTint, 0.2),
    '--tint-red-24': hexWithAlpha(primaryTint, 0.24),
    '--tint-red-25': hexWithAlpha(primaryTint, 0.25),
    '--border-red-45': hexWithAlpha(primaryTint, 0.45),
    '--border-red-50': hexWithAlpha(primaryTint, 0.5),
    '--rec-pulse-shadow-start': `0 0 0 0 ${hexWithAlpha(primaryTint, 0.5)}`,
    '--rec-pulse-shadow-end': `0 0 0 5px ${hexWithAlpha(primaryTint, 0)}`,

    '--tint-green-12': hexWithAlpha(quaternaryTint, 0.12),
    '--tint-green-18': hexWithAlpha(quaternaryTint, 0.18),
    '--tint-green-28': hexWithAlpha(quaternaryTint, 0.28),
    '--border-green-35': hexWithAlpha(quaternaryTint, 0.35),
    '--border-green-55': hexWithAlpha(quaternaryTint, 0.55),

    '--tint-yellow-12': hexWithAlpha(secondaryTint, 0.12),
    '--border-yellow-35': hexWithAlpha(secondaryTint, 0.35),

    '--tint-amber-22': hexWithAlpha(secondaryTint, 0.22),
    '--tint-amber-24': hexWithAlpha(secondaryTint, 0.24),
    '--border-amber-70': hexWithAlpha(secondaryTint, 0.7),
    '--shadow-drop-target': `0 0 14px ${hexWithAlpha(secondaryTint, 0.65)}`,

    '--border-gold-55': hexWithAlpha(secondaryTint, 0.55),

    '--tint-white-02': hexWithAlpha(quinaryTint, 0.02),
    '--tint-black-40': hexWithAlpha(deepestBg, 0.4),
    '--shadow-popover': `0 12px 32px ${hexWithAlpha(deepestBg, 0.7)}`,
    '--shadow-dialog': `0 24px 64px ${hexWithAlpha(deepestBg, 0.75)}`,
    '--backdrop-dialog': hexWithAlpha(deepestBg, 0.78),

    // Rotary knob
    '--knob-body-fill': raised,
    '--knob-body-stroke': borderStrong,
    '--knob-track-stroke': border,
    '--knob-pointer': p.quinary,
    '--knob-pointer-mod': p.secondary,

    // Frame palette (3 families, Butter reserved for selection/playhead)
    '--frame-color-0': roles.drums,
    '--frame-color-1': roles.lead,
    '--frame-color-2': roles.chords,
    '--frame-color-3': roles.percussion,
    '--frame-color-4': roles.arp,
    '--frame-color-5': roles.pad,
    '--frame-color-6': roles.sampler,
    '--frame-color-7': roles.bass,

    // Drum hit pad palette (strictly palette + role shades)
    '--hit-bd': roles.drums,
    '--hit-sd': roles.percussion,
    '--hit-cp': p.secondary,
    '--hit-hh': roles.lead,
    '--hit-oh': roles.arp,
    '--hit-rim': roles.chords,
    '--hit-lt': roles.sampler,
    '--hit-mt': roles.bass,
    '--hit-ht': roles.pad,
    '--hit-cb': roles.texture,
    '--hit-rd': p.quinary,
    '--hit-cr': mixHex(p.primary, p.secondary, 0.5),
  };
}

/** Formats derived CSS variables into a `:root` stylesheet with reduced-motion support. */
export function formatTokensCss(tokens: Record<string, string>): string {
  const lines = Object.entries(tokens).map(([name, value]) => `  ${name}: ${value};`);
  return [
    ':root {',
    ...lines,
    '}',
    '',
    '@media (prefers-reduced-motion: reduce) {',
    '  :root {',
    '    --motion-fast: 0ms;',
    '    --motion-base: 0ms;',
    '  }',
    '}',
    '',
  ].join('\n');
}

/** Applies derived theme tokens to `target` (defaults to `document.documentElement`). */
export function applyThemeTokensToRoot(
  palette: StudioPalette = DEFAULT_PALETTE,
  target?: HTMLElement
): Record<string, string> {
  const tokens = deriveThemeTokens(palette);
  const root =
    target ?? (typeof document !== 'undefined' ? document.documentElement : undefined);
  if (root) {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    for (const [name, value] of Object.entries(tokens)) {
      const resolved =
        prefersReducedMotion && (name === '--motion-fast' || name === '--motion-base')
          ? '0ms'
          : value;
      root.style.setProperty(name, resolved);
    }
  }
  return tokens;
}

/** Evaluates WCAG 2.1 contrast pairs for text (`>= 4.5`) and UI controls/roles (`>= 3.0`). */
export function evaluateThemeContrast(
  palette: StudioPalette = DEFAULT_PALETTE
): ContrastCheckResult[] {
  const tokens = deriveThemeTokens(palette);
  const pairs: Array<{
    id: string;
    label: string;
    category: 'text' | 'ui';
    fgToken: string;
    bgToken: string;
    minRatio: number;
  }> = [
    { id: 'text-on-bg', label: 'Primary text on bg', category: 'text', fgToken: '--text', bgToken: '--bg', minRatio: 4.5 },
    { id: 'text-on-surface', label: 'Primary text on surface', category: 'text', fgToken: '--text', bgToken: '--surface', minRatio: 4.5 },
    { id: 'text-on-raised', label: 'Primary text on raised', category: 'text', fgToken: '--text', bgToken: '--raised', minRatio: 4.5 },
    { id: 'text-dim-on-bg', label: 'Secondary text on bg', category: 'text', fgToken: '--text-dim', bgToken: '--bg', minRatio: 4.5 },
    { id: 'text-dim-on-surface', label: 'Secondary text on surface', category: 'text', fgToken: '--text-dim', bgToken: '--surface', minRatio: 4.5 },
    { id: 'text-dim-on-raised', label: 'Secondary text on raised', category: 'text', fgToken: '--text-dim', bgToken: '--raised', minRatio: 4.5 },
    { id: 'text-muted-on-bg', label: 'Muted text on bg', category: 'text', fgToken: '--text-muted', bgToken: '--bg', minRatio: 4.5 },
    { id: 'text-muted-on-surface', label: 'Muted text on surface', category: 'text', fgToken: '--text-muted', bgToken: '--surface', minRatio: 4.5 },
    { id: 'text-muted-on-raised', label: 'Muted text on raised', category: 'text', fgToken: '--text-muted', bgToken: '--raised', minRatio: 4.5 },
    { id: 'ink-on-primary', label: 'Ink text on Primary', category: 'text', fgToken: '--ink', bgToken: '--primary', minRatio: 4.5 },
    { id: 'ink-on-secondary', label: 'Ink text on Secondary', category: 'text', fgToken: '--ink', bgToken: '--secondary', minRatio: 4.5 },
    { id: 'ink-on-tertiary', label: 'Ink text on Tertiary', category: 'text', fgToken: '--ink', bgToken: '--tertiary', minRatio: 4.5 },
    { id: 'ink-on-quaternary', label: 'Ink text on Quaternary', category: 'text', fgToken: '--ink', bgToken: '--quaternary', minRatio: 4.5 },
    { id: 'primary-on-bg', label: 'Primary accent on bg', category: 'text', fgToken: '--primary', bgToken: '--bg', minRatio: 4.5 },
    { id: 'primary-on-surface', label: 'Primary accent on surface', category: 'text', fgToken: '--primary', bgToken: '--surface', minRatio: 4.5 },
    { id: 'secondary-on-surface', label: 'Secondary accent on surface', category: 'text', fgToken: '--secondary', bgToken: '--surface', minRatio: 4.5 },
    { id: 'tertiary-on-surface', label: 'Tertiary accent on surface', category: 'text', fgToken: '--tertiary', bgToken: '--surface', minRatio: 4.5 },
    { id: 'quaternary-on-surface', label: 'Quaternary accent on surface', category: 'text', fgToken: '--quaternary', bgToken: '--surface', minRatio: 4.5 },

    { id: 'border-strong-on-surface', label: 'Strong border on surface', category: 'ui', fgToken: '--border-strong', bgToken: '--surface', minRatio: 3.0 },
    { id: 'primary-on-raised', label: 'Primary accent on raised', category: 'ui', fgToken: '--primary', bgToken: '--raised', minRatio: 3.0 },
    { id: 'quaternary-on-raised', label: 'Quaternary accent on raised', category: 'ui', fgToken: '--quaternary', bgToken: '--raised', minRatio: 3.0 },
    { id: 'role-drums-on-surface', label: 'Drums role on surface', category: 'ui', fgToken: '--role-drums', bgToken: '--surface', minRatio: 3.0 },
    { id: 'role-percussion-on-surface', label: 'Percussion role on surface', category: 'ui', fgToken: '--role-percussion', bgToken: '--surface', minRatio: 3.0 },
    { id: 'role-sampler-on-surface', label: 'Sampler role on surface', category: 'ui', fgToken: '--role-sampler', bgToken: '--surface', minRatio: 3.0 },
    { id: 'role-bass-on-surface', label: 'Bass role on surface', category: 'ui', fgToken: '--role-bass', bgToken: '--surface', minRatio: 3.0 },
    { id: 'role-lead-on-surface', label: 'Lead role on surface', category: 'ui', fgToken: '--role-lead', bgToken: '--surface', minRatio: 3.0 },
    { id: 'role-arp-on-surface', label: 'Arp role on surface', category: 'ui', fgToken: '--role-arp', bgToken: '--surface', minRatio: 3.0 },
    { id: 'role-chords-on-surface', label: 'Chords role on surface', category: 'ui', fgToken: '--role-chords', bgToken: '--surface', minRatio: 3.0 },
    { id: 'role-pad-on-surface', label: 'Pad role on surface', category: 'ui', fgToken: '--role-pad', bgToken: '--surface', minRatio: 3.0 },
    { id: 'role-texture-on-surface', label: 'Texture role on surface', category: 'ui', fgToken: '--role-texture', bgToken: '--surface', minRatio: 3.0 },
    { id: 'ink-on-role-bass', label: 'Ink on Bass role fill', category: 'ui', fgToken: '--ink', bgToken: '--role-bass', minRatio: 3.0 },
    { id: 'ink-on-role-sampler', label: 'Ink on Sampler role fill', category: 'ui', fgToken: '--ink', bgToken: '--role-sampler', minRatio: 3.0 },
    { id: 'ink-on-role-texture', label: 'Ink on Texture role fill', category: 'ui', fgToken: '--ink', bgToken: '--role-texture', minRatio: 3.0 },
  ];

  return pairs.map((pair) => {
    const fg = tokens[pair.fgToken];
    const bg = tokens[pair.bgToken];
    const ratio = contrastRatio(fg, bg);
    return {
      id: pair.id,
      label: pair.label,
      category: pair.category,
      fg,
      bg,
      fgToken: pair.fgToken,
      bgToken: pair.bgToken,
      ratio,
      minRatio: pair.minRatio,
      pass: ratio >= pair.minRatio,
    };
  });
}
