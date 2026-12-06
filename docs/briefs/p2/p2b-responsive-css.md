# Brief P2.2: Responsive `< 1280 px` Overlay Drawers, Resize Handles & Layout CSS Polish

## Spec Excerpt (OVERHAUL.md §7.1, §7.9, §9 P2)
- **4 regions:** Explorer (left, `280 px` default, `220–420`), Centre column stacked (**Scene → Step Editor → Sound Designer**, Sound Designer `260 px` default, `160–420`, collapsible to `36 px` bar), Code (right, `360 px` default, `280–560`).
- **< 1280 px width:** Explorer and Code become overlay drawers (open one at a time, with backdrop behind active drawer).
- **Scene frame rows:** `min-height: 88px`; Scene scrolls vertically.
- **No horizontal scroll at 1366 px** (or 1024 / 1920 px).
- **Token rule (P0g):** Zero `#hex`, `rgb(`, or `rgba(` literals anywhere in `studio.css` (add semantic tokens to `tokens.css` only if genuinely needed, mapped to current dark theme). `tokens.test.ts` MUST pass!

## Files to Touch
- Edit `src/styles/studio.css`
- Edit `src/styles/tokens.css` (ONLY if a new token such as `--drawer-backdrop` is needed)

**Do NOT edit TSX files unless strictly required by a CSS class mismatch, and do NOT run `git commit`.**

## Exact CSS Requirements
Inspect `src/App.tsx`, `src/components/TopTransportBar.tsx`, `src/components/SoundBrowser.tsx`, `src/components/PerformancePadStrip.tsx`, `src/components/DeviceChainRack.tsx`, `src/components/CodeInspectorDrawer.tsx`, `src/styles/tokens.css`, and `src/styles/studio.css`.

1. **Workspace shell & resizing:**
   - `.workspace-main` gets `position: relative;` so `< 1280 px` overlay drawers position inside it cleanly.
   - `.workspace-main.is-resizing` sets `user-select: none;` to prevent accidental text selection during drag-resizing.
   - `.resize-handle-x`: `width: 5px; flex-shrink: 0; cursor: col-resize; position: relative; background: transparent; z-index: 5;` with a subtle centered 1–2px indicator bar (`::after`) lighting up in `var(--accent-cyan)` on `:hover` and `.is-dragging`.
   - `.resize-handle-y`: `height: 5px; flex-shrink: 0; cursor: row-resize; position: relative; background: transparent; z-index: 5;` with a subtle centered horizontal bar (`::after`) lighting up in `var(--accent-cyan)` on `:hover` and `.is-dragging`.
2. **Explorer & Code widths & `< 1280 px` overlay drawers:**
   - Default `.sound-browser` width `280px` (overridden by inline `style={{ width }}` on desktop); `.code-drawer` default width `360px`.
   - `.drawer-backdrop`: `position: absolute; inset: 0; background: var(--tint-black-40); z-index: 40;` (or a token in `tokens.css` if darker backdrop needed).
   - `.sound-browser.is-overlay`: `position: absolute; top: 0; bottom: 0; left: 0; z-index: 45; width: min(300px, 85vw); max-width: 100%; box-shadow: var(--shadow-popover);`
   - `.code-drawer.is-overlay`: `position: absolute; top: 0; bottom: 0; right: 0; z-index: 45; width: min(360px, 90vw); max-width: 100%; box-shadow: var(--shadow-popover);`
3. **Scene & Frame rows:**
   - `.track-rack` (`SceneRack`): `flex: 1; min-height: 0;` so Scene always scrolls smoothly inside `.center-stage` when Sound Designer is resized taller.
   - `.track-row`: `min-height: 88px;`.
4. **Step Editor collapsed bar:**
   - `.step-editor-collapsed`: `height: 34px; flex-shrink: 0; display: flex; align-items: center; justify-content: space-between; padding: 0 12px; background: var(--bg-panel); border-top: 1px solid var(--border-strong);`
5. **Sound Designer shell & 36 px collapsed bar:**
   - `.sound-designer-shell`: `display: flex; flex-direction: column; flex-shrink: 0; background: var(--bg-rack); border-top: 1px solid var(--border-strong); min-height: 36px; overflow: hidden;`
   - `.sound-designer-shell.is-collapsed`: `height: 36px;`
   - `.sound-designer-bar`: `height: 36px; flex-shrink: 0; display: flex; align-items: center; justify-content: space-between; padding: 0 12px; background: var(--bg-panel); border-bottom: 1px solid var(--border-subtle);` (and `border-bottom: none;` when `.is-collapsed`).
   - `.sound-designer-body`: `flex: 1; min-height: 0; overflow-x: auto; overflow-y: auto; border-top: none;`
   - `.sound-designer-empty`: `flex: 1; display: flex; align-items: center; justify-content: center; font-size: 12px; color: var(--text-muted);`
6. **Top Bar Undo/Redo & zero horizontal overflow:**
   - `.icon-btn:disabled`: `opacity: 0.35; cursor: not-allowed; pointer-events: none;`
   - Ensure `.transport-bar` wraps cleanly at 1024px and 1366px with `max-width: 100%; overflow-x: hidden;` so there is NEVER horizontal page scroll!
   - Ensure `.studio-shell` has `width: 100%; max-width: 100vw; overflow: hidden;`.

## Verification
Run `npm test; if ($LASTEXITCODE -eq 0) { npm run build }` — confirm `tokens.test.ts` and all other tests + production build exit 0.
