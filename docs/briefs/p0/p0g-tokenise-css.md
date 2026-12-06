# Brief P0g: Tokenise CSS & Component Colours (Zero Visual Change)

## Spec Excerpt (OVERHAUL.md §4 G19, §9g)
- Tokenise styling with zero visual change: extract every hard-coded colour in `studio.css`, `soundCatalog.ts`, and components into CSS variables (`tokens.css`) mapped to the **current** look, so §7B can restyle later by changing tokens only.
- Acceptance: build + tests green; goldens pass; zero visual change from tokenisation.

## Files to Touch
- Create `src/styles/tokens.css`
- Edit `src/main.tsx` (import `./styles/tokens.css` before `./styles/studio.css`)
- Edit `src/styles/studio.css`
- Edit `src/data/soundCatalog.ts`
- Edit `src/components/ui/RotaryKnob.tsx`
- Edit `src/components/DeviceChainRack.tsx`
- Edit `src/components/PerformancePadStrip.tsx`
- Edit `src/components/TopTransportBar.tsx`
- Create `src/styles/__tests__/tokens.test.ts`

**Do NOT modify any other files.**

## Requirements
1. Move the existing `:root` block from `src/styles/studio.css` into `src/styles/tokens.css` and add semantic/palette CSS variables for **every** remaining hard-coded `#hex`, `rgb(...)`, and `rgba(...)` literal across:
   - `src/styles/studio.css`
   - `src/data/soundCatalog.ts` (`DRUM_HITS[*].color` and `TRACK_COLORS`)
   - `src/components/ui/RotaryKnob.tsx`
   - `src/components/DeviceChainRack.tsx`
   - `src/components/PerformancePadStrip.tsx`
   - `src/components/TopTransportBar.tsx`
2. **Zero visual change rule:** Every single token value in `tokens.css` must resolve to the exact original colour/alpha/gradient/shadow! Do not change any hue, opacity, gradient stop, or layout rule.
3. For `TRACK_COLORS` in `soundCatalog.ts` and `DRUM_HITS[*].color`: replace the literal hexes with `var(--track-color-0)`..`var(--track-color-7)` and `var(--hit-bd)`..`var(--hit-cr)` (or shared semantic vars) defined in `tokens.css`.
   - Verify SVG attributes (`stroke={track.color}`, `stroke={accentColor}`) and CSS `color-mix(in srgb, var(--track-color) ...)` still work properly in browsers when passed `var(--...)`! (Note: CSS `var(...)` works in SVG `stroke`/`fill`, inline `style={{ background: ... }}`, and `color-mix()`!)
4. For canvas rendering in `src/components/TopTransportBar.tsx` (lines ~94, 115, 121):
   - Read token values from `getComputedStyle(document.documentElement)` (cached per draw or per frame) for `--viz-idle-line`, `--viz-peak`, `--viz-wave`, and `--viz-bar-sat` / `--viz-bar-light` (or keep `hsl(${hue}, 95%, 56%)` only if there is no hex/rgb/rgba literal, OR compute from tokens cleanly without leaving any `#hex` or `rgb`/`rgba` literal in `.tsx`). Keep the exact rendered canvas colors identical!
5. Create `src/styles/__tests__/tokens.test.ts` (reading source files via `node:fs` + `node:path`) that asserts:
   - `src/styles/studio.css` contains zero `#hex`, `rgb(`, or `rgba(` literals.
   - `src/data/soundCatalog.ts` contains zero `#hex`, `rgb(`, or `rgba(` literals.
   - All `.tsx` files under `src/components/` contain zero `#hex`, `rgb(`, or `rgba(` literals.
   - Every `var(--foo)` used in `studio.css`, `soundCatalog.ts`, and `src/components/**/*.tsx` (except dynamic runtime vars `--track-color`, `--pad-accent`, `--scene-color`) is declared in `src/styles/tokens.css`.
6. Run `npm test` and `npm run build` and verify both pass cleanly (including `factoryGoldens.test.ts` if present).
