# Brief P2b.2: Full Component, Syntax, Analyser & CSS Restyle

## Spec Excerpt (OVERHAUL.md §7B.1–§7B.5, D18, §9 P2b)
- **Zero off-palette hues:** Only the 5-colour palette (Coral `#ed6a5a`, Butter `#f4f1bb`, Sage `#9bc1bc`, Teal `#5ca4a9`, Paper `#e6ebe0`) and derived dark teal-charcoal neutrals (`--bg`, `--surface`, `--raised`, `--border`, `--ink`).
- **Semantic mapping (§7B.2):**
  - Primary action (`PLAY`, main CTA, active tab underline): **Coral** fill, **`ink`** text.
  - Secondary action / interactive default (buttons, toggles on, knob arcs): **Teal**.
  - Selection, playhead, "now", active step ring, LFO-active dot, drag target: **Butter** (`2px` ring).
  - Hover/soft highlights, section headers, tag chips: **Sage** (low-opacity tints).
  - Record-armed / error: **Coral** with pulsing dot / ⚠ icon.
  - Success / ready: **Teal** with ✓ icon.
  - Hush / Stop: **Sage** outline.
  - Spectrum analyser: **Sage → Teal** gradient, peak hold in **Butter**; Oscilloscope wave: **Teal**.
  - Code editor syntax: keywords **Coral** · strings **Butter** · functions/methods **Teal** · numbers **Sage** · comments **muted** · punctuation **Paper-dim**.
- **Role colours (§7B.3):** Rhythm (Coral family) · Low & Lead (Teal family) · Harmony & Space (Sage family) · Custom (`quinary` 60%). No role uses Butter.
- **Top Bar (§7B.5):** Two compact rows (≤ 88 px total height):
  - **Row A (transport):** Explorer toggle · Brand · Engine status badge (Teal ✓ / Coral ⚠ / Sage) · PLAY (Coral/ink) · HUSH (Sage outline) · CYC · BPM(+CPM) · TAP · KEY · LOOP · GRID · Undo/Redo.
  - **Row B (project):** Project dropdown · Snapshots 1–6 + · REC · Import/Export · Master Vol · Spectrum/Wave Analyser · Code toggle · Help.
- **Token hygiene (P0g):** Zero `#hex`, `rgb(`, `rgba(`, `hsl(`, or `hsla(` literals in `studio.css`, `soundCatalog.ts`, or `src/components/**/*.tsx`.

## Files to Touch
- Edit `src/engine/frameHelpers.ts` (export `roleColorToken(role: Role): string`)
- Edit `src/data/soundCatalog.ts` (`FRAME_COLORS` & `DRUM_HITS[*].color` mapped to 5-colour family tokens, no Butter/off-palette hues)
- Edit `src/data/factoryProjects.ts` (use `roleColorToken(role)` for frame/snapshot colors — golden compile outputs unchanged!)
- Edit `src/state/projectReducer.ts` (use `roleColorToken(role)` in `createFrameForRole`)
- Create `src/engine/syntaxHighlight.ts` & `src/engine/__tests__/syntaxHighlight.test.ts`
- Edit `src/components/CodeInspectorDrawer.tsx` (render syntax-highlighted tokens using `--syntax-*` classes)
- Edit `src/components/TopTransportBar.tsx` (2-row layout, ✓/⚠ status icons, Sage→Teal + Butter peak canvas analyser reading `--viz-*` tokens without `hsl()`)
- Edit `src/components/ui/RotaryKnob.tsx` (Teal default arc `var(--knob-arc)`, Butter LFO-active dot `.knob-lfo-dot`, tabular-nums readout)
- Edit `src/components/DeviceChainRack.tsx` (knobs default to Teal `var(--knob-arc)` per §7B.5)
- Edit `src/components/FrameRow.tsx` (4px role-colour bar, `raised` header, active step filled with role colour + `ink` text, Butter selection/playhead rings)
- Edit `src/components/SoundBrowser.tsx` & `src/components/PerformancePadStrip.tsx` (restyled token classes, clean icons)
- Edit `src/components/ui/HelpModal.tsx` (add optional `onOpenStyleLab?: () => void` button in footer/header)
- Edit `src/styles/studio.css` (full §7B restyle from tokens: surfaces by lightness, minimal shadows, 2px Butter selection/focus rings, scrollbars, modals, popovers, `@media (prefers-reduced-motion: reduce)`)
- Edit `src/styles/__tests__/tokens.test.ts` (ban `hsl(` / `hsla(` literals too)

**Do NOT edit `src/theme/*` or create `StyleLab.tsx` yet (P2b.3 handles Style Lab), and do NOT run `git commit`.**

## Exact Notes
1. Keep all existing golden snapshot outputs in `src/engine/__tests__/__snapshots__/factoryGoldens.test.ts.snap` passing 100% unchanged! (`compileProject` does not emit `frame.color`.)
2. In `TopTransportBar.tsx` canvas analyser:
   - Read `--viz-bar-low`, `--viz-bar-high`, `--viz-peak`, `--viz-wave`, `--viz-idle-line` via `getComputedStyle(document.documentElement)`.
   - Parse `rgb(...)` or `#rrggbb` with a tiny helper to linearly interpolate RGB from `--viz-bar-low` (Sage) to `--viz-bar-high` (Teal) for bar index `i / (bars - 1)`, and use `--viz-peak` (Butter) when `val > 0.8`.
   - Keep zero `#hex`/`rgb(`/`rgba(`/`hsl(` literals in `TopTransportBar.tsx`!
3. In `HelpModal.tsx`: keep `onOpenStyleLab` optional (`onOpenStyleLab?: () => void`) so `App.tsx` doesn't break before P2b.3 wires it!
4. Run `npm test; if ($LASTEXITCODE -eq 0) { npm run build }` and ensure both exit 0.
