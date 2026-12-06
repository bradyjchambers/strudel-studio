# Brief P2b.3: Interactive Style Lab (`?lab` and Help → Style Lab)

## Spec Excerpt (OVERHAUL.md §7B.6, D19, §9 P2b)
- **Style Lab (§7B.6):** A dev-and-user page at `?lab` (also Help → Style Lab) showing:
  1. **Palette editor:** 5 colour pickers (`primary` Coral, `secondary` Butter, `tertiary` Sage, `quaternary` Teal, `quinary` Paper) + hex inputs — **live preview on the real CSS tokens** (`applyThemeTokensToRoot`) and persisted in `strudel_studio_prefs_v1`.
  2. **Derived-token table:** Shows all semantic & derived tokens (`--bg`, `--surface`, `--raised`, `--border`, `--text`, `--text-dim`, `--text-muted`, `--ink`, etc.) with swatches & values.
  3. **Contrast checker:** Powered by `evaluateThemeContrast(palette)`, flagging any text pair `< 4.5 : 1` and UI pair `< 3.0 : 1` with ✓ PASS / ⚠ FAIL badges.
  4. **Component gallery:** Every button (Primary Coral/ink, Secondary Teal outline, Ghost, Danger Coral outline + ⚠), status badge (`✓ ENGINE READY`, `⚠ EVAL ERR`), `RotaryKnob` (normal + LFO-active Butter dot), step chips (active, inactive, selected Butter ring, playhead), Explorer row, and highlighted Strudel code block.
  5. **Role colour chips:** All 10 roles grouped by family (Rhythm, Low & Lead, Harmony & Space, Custom) with swatches & `ink` contrast.
  6. **Export / Import theme JSON** (`serializePaletteJson` / `parsePaletteJson`) + **"Reset to default palette"** button.
- **Token rule (P0g):** `src/components/StyleLab.tsx` MUST contain ZERO `#hex`, `rgb(`, `rgba(`, `hsl(`, or `hsla(` literals (`tokens.test.ts` enforces this!). Import `DEFAULT_PALETTE`, `PALETTE_KEYS`, `PALETTE_META`, `serializePaletteJson`, `parsePaletteJson` from `../theme/palette` and `deriveThemeTokens`, `evaluateThemeContrast`, `applyThemeTokensToRoot` from `../theme/tokens`!

## Files to Touch
- Create `src/components/StyleLab.tsx`
- Edit `src/App.tsx` (wire `?lab` URL detection, `HelpModal` `onOpenStyleLab`, `palette` state + `applyThemeTokensToRoot` + `updatePrefs({ themePalette })`, and Style Lab full-page view with "← Back to Studio")
- Edit `src/styles/studio.css` (add Style Lab layout & gallery classes strictly using `tokens.css` variables)

**Do NOT run `git commit`.**

## Exact Design

### 1. `src/components/StyleLab.tsx`
Props:
```ts
interface StyleLabProps {
  palette: StudioPalette;
  onChangePalette: (next: StudioPalette) => void;
  onResetPalette: () => void;
  onBackToStudio: () => void;
}
```
- **Header:** `"← Back to Studio"` button, `"STYLE LAB"` title + subtitle `"Live 5-colour token editor — changes update the real studio theme immediately"`, `"Reset to default palette"` button.
- **Section 1 — 5-Colour Palette Editor:**
  - Map over `PALETTE_KEYS` (`primary`, `secondary`, `tertiary`, `quaternary`, `quinary`), reading `PALETTE_META[key]`.
  - Each card has `<input type="color" value={palette[key]} ... />` + hex text input (syncs on valid 6-digit hex via `isValidHex` + `normalizeHex`, commits live via `onChangePalette`).
- **Section 2 — WCAG Contrast Audit:**
  - Table of `evaluateThemeContrast(palette)` rows showing Pair label, Category (`TEXT >= 4.5` / `UI >= 3.0`), Ratio (`${ratio.toFixed(2)} : 1`), and badge (`✓ PASS` in Teal or `⚠ FAIL` in Coral).
- **Section 3 — Role Colour Chips:**
  - Group all 10 roles (`drums`, `percussion`, `sampler` | `bass`, `lead`, `arp` | `chords`, `pad`, `texture` | `custom`), showing swatch (`var(--role-${role})`), label, and resolved value from `deriveThemeTokens(palette)`.
- **Section 4 — Component Gallery (live on real tokens):**
  - Buttons: Primary (`PLAY`), Secondary (`+ Lane`), Ghost (`Cancel`), Danger (`Delete` with ⚠ icon).
  - Status pills: `✓ ENGINE READY` (ok), `● LOADING...` (warn), `⚠ EVAL ERR` (err).
  - Knobs: two `RotaryKnob`s (one standard Teal, one with `modConfig` enabled showing the Butter LFO dot!).
  - Step chips: Active (`bd`), Empty/Inactive (`+`), Selected (`.step-selected` Butter 2px ring), Playhead (`.playhead`).
  - Highlighted code snippet rendered via `tokenizeStrudelCode('setcpm(33.5)\ns("bd sd").bank("RolandTR909").gain(0.78)')`.
- **Section 5 — Derived Tokens Table:**
  - Display key semantic/derived tokens (`--bg`, `--surface`, `--raised`, `--border`, `--text`, `--text-dim`, `--text-muted`, `--ink`, `--accent`, `--accent-secondary`, `--select`, `--soft`) with colour swatch + resolved value.
- **Section 6 — Export / Import Theme JSON:**
  - "Copy Theme JSON" button (`navigator.clipboard.writeText(serializePaletteJson(palette))`) + "Download .json" button.
  - Textarea + "Apply JSON" button calling `parsePaletteJson(raw)`: on `ok`, calls `onChangePalette(res.palette)` and shows ✓ confirmation; on error, shows ⚠ error message.

### 2. `src/App.tsx`
- Read initial `styleLabOpen` from `typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('lab')`.
- Track `palette` state initialized from `loadPrefs().themePalette ?? DEFAULT_PALETTE`.
- When user edits palette: update state, call `applyThemeTokensToRoot(next)`, persist `updatePrefs({ themePalette: next })`.
- When user resets palette: reset to `DEFAULT_PALETTE`, call `applyThemeTokensToRoot(DEFAULT_PALETTE)`, persist `updatePrefs({ themePalette: undefined })`.
- When `onOpenStyleLab` is clicked from `HelpModal`: close `HelpModal` (`setHelpOpen(false)`), open Style Lab (`setStyleLabOpen(true)`).
- When `onBackToStudio` is clicked: close Style Lab (`setStyleLabOpen(false)`), and if URL has `?lab`, remove it cleanly via `window.history.replaceState(null, '', window.location.pathname)`.
- When `styleLabOpen` is true, render `<StyleLab ... />` instead of the studio workspace (or keep `HelpModal` closed).

### 3. `src/styles/studio.css`
- Style `.style-lab-page`, `.style-lab-header`, `.style-lab-grid`, `.style-lab-card`, `.palette-swatch-row`, `.contrast-table`, `.role-chip-grid`, `.gallery-row`, `.token-table` using **only CSS variables from `tokens.css`**!

### 4. Verification
- Run `npm test; if ($LASTEXITCODE -eq 0) { npm run build }` — confirm `tokens.test.ts` (no hex/rgb/rgba/hsl in `StyleLab.tsx` or `studio.css`) and all other tests + build pass!
