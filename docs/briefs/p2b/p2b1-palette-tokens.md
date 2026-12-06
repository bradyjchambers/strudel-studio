# Brief P2b.1: Palette, Derived Token Engine, Contrast Tests & Theme Prefs

## Spec Excerpt (OVERHAUL.md §7B.1–§7B.4, D18, D19, §9 P2b)
- **User's 5-colour palette (ONLY in `src/theme/palette.ts`):**
  - `primary`: `#ed6a5a` (Coral)
  - `secondary`: `#f4f1bb` (Butter)
  - `tertiary`: `#9bc1bc` (Sage)
  - `quaternary`: `#5ca4a9` (Teal)
  - `quinary`: `#e6ebe0` (Paper)
- **Dark theme (D18):** Surfaces are deep teal-charcoal derived from `quaternary`'s hue (very low lightness):
  - `bg`: `#0f1d1f` · `surface`: `#16292b` · `raised`: `#1f3a3d` · `border`: `#2c4b4e`
  - `text`: `quinary` (`#e6ebe0`) · `text-dim`: `tertiary` (`#9bc1bc`)
  - `text-muted`: derived from `tertiary`/`quaternary` hue, **guaranteed ≥ 4.5 : 1 contrast on `surface`**!
  - `ink`: `#0f1d1f` (text on Coral/Teal/Sage/Butter fills)
  - **Zero off-palette hues** (no off-palette red, green, blue, purple!).
- **Role colours (§7B.3):**
  - Rhythm (Coral family): `drums: #ed6a5a`, `percussion: #f4a093`, `sampler: #c9503f`
  - Low & Lead (Teal family): `bass: #3f8187`, `lead: #5ca4a9`, `arp: #86c4c8`
  - Harmony & Space (Sage family): `chords: #9bc1bc`, `pad: #bcd8d3`, `texture: #6f9a95`
  - Custom: `quinary` at 60% alpha
- **Scale & Type tokens (§7B.4):**
  - `--space-1..8` (`4px, 8px, 12px, 16px, 24px, 32px`)
  - `--radius-panel: 10px`, `--radius-control: 6px`, `--radius-pill: 999px`
  - `--motion-fast: 120ms`, `--motion-base: 200ms`, `--ease-out: cubic-bezier(0.16, 1, 0.3, 1)`
  - `--font-sans: system-ui, -apple-system, 'Segoe UI', sans-serif`
  - `--font-mono: ui-monospace, 'Cascadia Code', 'Fira Code', Consolas, monospace`

## Files to Touch
- Create `src/theme/palette.ts`
- Create `src/theme/tokens.ts`
- Create `src/theme/__tests__/tokens.test.ts`
- Edit `src/styles/tokens.css`
- Edit `src/storage/prefs.ts` & `src/storage/__tests__/prefs.test.ts`
- Edit `src/main.tsx`

**Do NOT edit `studio.css` or any component `.tsx` files yet, and do NOT run `git commit`.**

## Exact Design

### 1. `src/theme/palette.ts`
- Export `StudioPalette`: `{ primary: string; secondary: string; tertiary: string; quaternary: string; quinary: string }`.
- Export `DEFAULT_PALETTE: Readonly<StudioPalette> = Object.freeze({ primary: '#ed6a5a', secondary: '#f4f1bb', tertiary: '#9bc1bc', quaternary: '#5ca4a9', quinary: '#e6ebe0' })` (the ONLY place these 5 hexes live in TS).
- Export `PALETTE_KEYS` and `PALETTE_META` (label, name, semantic description for Style Lab).
- Export pure colour/WCAG math: `isValidHex`, `normalizeHex`, `hexToRgb`, `rgbToHex`, `rgbToHsl`, `hslToHex`, `mixHex`, `hexWithAlpha`, `relativeLuminance`, `contrastRatio`, `ensureMinContrast(fgHex, bgHex, minRatio, dir?)`, `sanitizePalette`, `serializePaletteJson`, `parsePaletteJson`.

### 2. `src/theme/tokens.ts`
- Export `deriveThemeTokens(palette: StudioPalette = DEFAULT_PALETTE): Record<string, string>`:
  - Derives `bg`, `surface`, `raised`, `border`, `border-strong`, `hover` from `quaternary`'s hue (for `DEFAULT_PALETTE`, yielding `#0f1d1f`, `#16292b`, `#1f3a3d`, `#2c4b4e`, etc.).
  - Derives `text` (`quinary`), `text-dim` (`tertiary`), `text-muted` (via `ensureMinContrast` along `tertiary`'s hue to guarantee `>= 4.6 : 1` on `surface` and `bg`!), `ink` (`bg`).
  - Derives role colours (`--role-drums`, `--role-percussion`, `--role-sampler`, `--role-bass`, `--role-lead`, `--role-arp`, `--role-chords`, `--role-pad`, `--role-texture`, `--role-custom`) from family base hues (for `DEFAULT_PALETTE` matching §7B.3).
  - Sets semantic tokens (`--bg`, `--surface`, `--raised`, `--border`, `--border-strong`, `--hover`, `--text`, `--text-dim`, `--text-muted`, `--ink`, `--primary`, `--secondary`, `--tertiary`, `--quaternary`, `--quinary`, `--accent`, `--accent-secondary`, `--select`, `--soft`, `--status-ok`, `--status-warn`, `--status-err`).
  - Sets syntax tokens (`--syntax-keyword`, `--syntax-string`, `--syntax-fn`, `--syntax-number`, `--syntax-comment`, `--syntax-punct`), analyser tokens (`--viz-bar-low`, `--viz-bar-high`, `--viz-peak`, `--viz-wave`, `--viz-idle-line`), and scale/typography tokens (`--space-*`, `--radius-*`, `--motion-*`, `--ease-out`, `--font-sans`, `--font-mono`).
  - **CRITICAL:** Read `src/styles/tokens.css` first and ensure EVERY existing `--*` token currently declared in `tokens.css` (all `--bg-*`, `--text-*`, `--border-*`, `--accent-*`, `--tint-*`, `--knob-*`, `--frame-color-0..7`, `--hit-*`, `--shadow-*`, `--rec-pulse-*`, `--viz-*`, `--color-white`, etc.) is ALSO present in `deriveThemeTokens` and mapped purely to the 5-colour palette + derived neutrals (zero off-palette cyan/green/red/purple hexes!).
- Export `formatTokensCss(tokens: Record<string, string>): string`.
- Export `applyThemeTokensToRoot(palette: StudioPalette, target?: HTMLElement): Record<string, string>`.
- Export `ContrastCheckResult` and `evaluateThemeContrast(palette: StudioPalette): ContrastCheckResult[]` checking text pairs (`>= 4.5`) and UI pairs (`>= 3.0`).

### 3. `src/styles/tokens.css`
- Regenerate `:root { ... }` to match `deriveThemeTokens(DEFAULT_PALETTE)` 1:1, plus `@media (prefers-reduced-motion: reduce) { :root { --motion-fast: 0ms; --motion-base: 0ms; } }`.
- Ensure `src/styles/__tests__/tokens.test.ts` continues passing 100%!

### 4. `src/storage/prefs.ts` & `src/main.tsx`
- Add optional `themePalette?: StudioPalette` to `StudioPrefs` and `StudioPrefsPatch`, sanitized via `sanitizePalette`.
- In `src/main.tsx`, apply `loadPrefs().themePalette` on startup via `applyThemeTokensToRoot`.

### 5. `src/theme/__tests__/tokens.test.ts` & `src/storage/__tests__/prefs.test.ts`
- Assert all text contrast checks `>= 4.5` and UI checks `>= 3.0` on `DEFAULT_PALETTE`.
- Assert `src/styles/tokens.css` declares every key from `deriveThemeTokens(DEFAULT_PALETTE)` with identical values.
- Assert custom palette recalculates neutrals/roles and keeps `text-muted >= 4.5:1`.
- Assert `serializePaletteJson` / `parsePaletteJson` round-trip and invalid input rejection.
- Test `themePalette` persistence in `prefs.test.ts`.
- Run `npm test; if ($LASTEXITCODE -eq 0) { npm run build }` and ensure both exit 0.
