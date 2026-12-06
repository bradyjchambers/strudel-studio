# Brief P2a: Resizable 4-Region Layout Shell, Top-Bar Undo/Redo & Multi-Bar Playhead

## Spec Excerpt (OVERHAUL.md §7.1, §7.9, §4 G12, §9 P2)
- **4 regions (§7.1 + §7.9):**
  - **Explorer** (left, collapsible): default width `280 px` (resizable `220–420 px`).
  - **Centre column** stacked vertically: **Scene → Step Editor (collapsible) → Sound Designer (bottom, full centre width, default height `260 px`, resizable `160–420 px`, collapsible to a `36 px` bar)**.
  - **Code** (right, collapsible): default width `360 px` (resizable `280–560 px`).
- **First-load defaults (§7.1):** Explorer open (`true`), Sound Designer open (`true`), Step Editor open (`true`), **Code closed (`false`)**. Collapse state + widths/heights persist in `strudel_studio_prefs_v1`.
- **< 1280 px width (§7.1):** Explorer and Code become overlay drawers, open **one at a time** (opening one closes the other; backdrop click closes).
- **Top Bar (§7.1, §9 P2):** Add **Undo / Redo** buttons (`canUndo`, `canRedo`, `onUndo`, `onRedo`) alongside existing Loop/Grid selectors.
- **Per-frame playhead for multi-bar loops (G12):** Each frame computes its own playhead step & bar index accounting for `loopBars`, `muted`, `solo`, `fast`, `slow`, `rev`, `palindrome`, and `earlyLate`.
- **Token rule (P0g):** Zero `#hex`, `rgb(`, or `rgba(` literals in any `.tsx` or `studio.css`.

## Files to Touch
- Edit `src/storage/prefs.ts` and `src/storage/__tests__/prefs.test.ts`
- Create `src/engine/playhead.ts` and `src/engine/__tests__/playhead.test.ts`
- Create `src/hooks/useLayout.ts` and `src/hooks/__tests__/useLayout.test.ts`
- Edit `src/App.tsx`
- Edit `src/components/TopTransportBar.tsx`
- Edit `src/components/SoundBrowser.tsx`
- Edit `src/components/SceneRack.tsx`
- Edit `src/components/FrameRow.tsx`
- Edit `src/components/PerformancePadStrip.tsx`
- Edit `src/components/DeviceChainRack.tsx`
- Edit `src/components/CodeInspectorDrawer.tsx`

*(Minimal CSS additions needed for layout/handles/drawers can wait for P2.2 or add only minimal structural inline width/height styles on the panels — do NOT edit `studio.css` in P2a unless needed to avoid broken layout; P2.2 will polish all CSS cleanly! Actually, leave `studio.css` untouched in P2a so P2.2 owns `studio.css` cleanly.)*

**Do NOT run `git commit`.**

## Exact Design

### 1. `src/storage/prefs.ts`
- Export `PANEL_LIMITS`:
  ```ts
  export const PANEL_LIMITS = Object.freeze({
    browser: Object.freeze({ min: 220, max: 420, default: 280 }),
    code: Object.freeze({ min: 280, max: 560, default: 360 }),
    rack: Object.freeze({ min: 160, max: 420, default: 260 }),
  });
  ```
- Add `stepEditorOpen: boolean;` to `PanelPrefs`.
- Update `DEFAULT_PREFS.panels`:
  - `browserOpen: true`
  - `codeOpen: false` (Code closed on first load per §7.1!)
  - `rackOpen: true`
  - `stepEditorOpen: true`
  - `browserWidth: 280`
  - `codeWidth: 360`
  - `rackHeight: 260`
- In `sanitizePanels`, clamp finite numbers for `browserWidth` (`220..420`), `codeWidth` (`280..560`), `rackHeight` (`160..420`), defaulting to `PANEL_LIMITS.*.default` when invalid/missing, and default `stepEditorOpen` to `true`.
- Update `src/storage/__tests__/prefs.test.ts` to match new defaults and test clamping of `browserWidth`, `codeWidth`, `rackHeight`, and `stepEditorOpen`.

### 2. `src/engine/playhead.ts` & `src/engine/__tests__/playhead.test.ts`
- Export:
  ```ts
  export interface FramePlayhead {
    stepIndex: number;
    barIndex: number;
    totalBars: number;
    progress: number;
  }

  export function computeFramePlayhead(
    frame: Frame,
    cycleNow: number,
    loopBars: LoopBars,
    isPlaying: boolean,
    hasSolo: boolean
  ): FramePlayhead
  ```
- Rules:
  - Return `{ stepIndex: -1, barIndex: 0, totalBars: loopBars, progress: 0 }` when `!isPlaying || frame.muted || (hasSolo && !frame.solo) || frame.role === 'custom'`.
  - `len = frame.lanes?.[0]?.cells.length ?? frame.cells?.length ?? 0`. If `len <= 0`, return inactive.
  - `speedFactor = Math.max(0.0625, (frame.transforms.fast || 1) / (frame.transforms.slow || 1))`.
  - `shiftedCycle = Math.max(0, cycleNow - (frame.transforms.earlyLate || 0))`.
  - `loopPos = (shiftedCycle * speedFactor) / loopBars`.
  - `loopIter = Math.floor(loopPos)`.
  - `rawPhase = ((loopPos % 1) + 1) % 1`.
  - `palindromeFlip = Boolean(frame.transforms.palindrome) && Math.abs(loopIter) % 2 === 1`.
  - `reversed = Boolean(frame.transforms.rev) !== palindromeFlip`.
  - `phase = reversed ? (rawPhase === 0 ? 0.999999 : 1 - rawPhase) : rawPhase`.
  - `stepIndex = Math.min(len - 1, Math.floor(phase * len))`.
  - `barIndex = Math.min(loopBars - 1, Math.floor(phase * loopBars))`.
  - Return `{ stepIndex, barIndex, totalBars: loopBars, progress: phase }`.
- Write thorough tests in `src/engine/__tests__/playhead.test.ts`.

### 3. `src/hooks/useLayout.ts` & `src/hooks/__tests__/useLayout.test.ts`
- Export `COMPACT_BREAKPOINT = 1280`.
- Export `clampPanelSize(panel: 'browser' | 'code' | 'rack', value: number): number`.
- Export pure `computeNextPanelToggle(panels: PanelPrefs, target: 'browser' | 'code' | 'rack' | 'stepEditor', isCompact: boolean): PanelPrefs`:
  - `browser`: toggles `browserOpen`; if `isCompact && nextOpen`, forces `codeOpen: false`.
  - `code`: toggles `codeOpen`; if `isCompact && nextOpen`, forces `browserOpen: false`.
  - `rack`: toggles `rackOpen`.
  - `stepEditor`: toggles `stepEditorOpen`.
- Export `useLayout()` hook:
  - Loads initial `PanelPrefs` from `loadPrefs().panels`.
  - Tracks `isCompactViewport = typeof window !== 'undefined' ? window.innerWidth < COMPACT_BREAKPOINT : false` with a `window` `resize` listener.
  - When entering compact mode (or on initial compact mount when both `browserOpen` and `codeOpen` are true — or even if `browserOpen` is true on first compact load? Wait: if a user opens the app at 1024px for the first time, having Explorer NOT cover the whole Scene by default, i.e., if `isCompact` on mount and both open or on resize transition from desktop→compact, close overlay drawers cleanly so Scene is visible; user toggles Explorer or Code overlay open one at a time! Also persist only desktop open states OR persist all panel states cleanly via `updatePrefs({ panels })` — persisting `panels` cleanly ensures desktop collapse/resize survives reload!).
  - Wait: make sure on desktop (`>= 1280`), reloading restores exact saved `browserOpen`, `codeOpen`, `rackOpen`, `stepEditorOpen`, `browserWidth`, `codeWidth`, `rackHeight`!
  - Pointer drag-resize handlers:
    - `startResizeBrowser(e: React.PointerEvent)` — dragging right increases `browserWidth` (`220..420`).
    - `startResizeCode(e: React.PointerEvent)` — dragging left increases `codeWidth` (`280..560`).
    - `startResizeRack(e: React.PointerEvent)` — dragging up increases `rackHeight` (`160..420`).
    - Uses `window` `pointermove` + `pointerup` / `pointercancel` cleanup, updates live state + persists via `updatePrefs`.
  - Exposes `{ panels, isCompactViewport, resizingPanel, toggleBrowser, toggleCode, toggleRack, toggleStepEditor, closeOverlayDrawers, startResizeBrowser, startResizeCode, startResizeRack }`.

### 4. Component Updates
- `src/components/TopTransportBar.tsx`:
  - Add props `canUndo: boolean`, `canRedo: boolean`, `onUndo: () => void`, `onRedo: () => void`.
  - Import `Undo2`, `Redo2` from `lucide-react` and render two `.icon-btn` buttons right after the `GRID` selector (with `disabled={!canUndo}` / `disabled={!canRedo}`, `aria-label="Undo"` / `aria-label="Redo"`, `title="Undo (Ctrl+Z)"` / `title="Redo (Ctrl+Shift+Z)"`).
  - Update browser toggle title to `"Toggle Explorer"`, code toggle title to `"Toggle Code Panel"`.
- `src/components/SoundBrowser.tsx`:
  - Add optional props `width?: number`, `isOverlay?: boolean`.
  - Rename header title `SOUND BROWSER` → `EXPLORER` and collapsed rail label `SOUNDS` → `EXPLORER`.
  - When `open`, apply `className={\`sound-browser \${isOverlay ? 'is-overlay' : ''}\`}` and `style={!isOverlay && width ? { width } : undefined}`.
  - When `!open && isOverlay`, return `null` (in compact mode the top bar toggle button opens the overlay drawer; no collapsed rail steals Scene width!).
- `src/components/CodeInspectorDrawer.tsx`:
  - Add optional props `width?: number`, `isOverlay?: boolean`.
  - Rename header title `STRUDEL CODE ENGINE` → `CODE` and collapsed rail label `STRUDEL CODE` → `CODE`.
  - When `open`, apply `className={\`code-drawer \${isOverlay ? 'is-overlay' : ''}\`}` and `style={!isOverlay && width ? { width } : undefined}`.
  - When `!open && isOverlay`, return `null`.
- `src/components/SceneRack.tsx` & `src/components/FrameRow.tsx`:
  - Compute `hasSolo = frames.some(f => f.solo)` and `const ph = computeFramePlayhead(frame, cycleNow, loopBars, isPlaying, hasSolo)` per frame; pass `activePlayheadStep={ph.stepIndex}` and `activePlayheadBar={ph.barIndex}` to `FrameRow`.
  - In `FrameRow`, when `loopBars > 1 && activePlayheadStep >= 0 && activePlayheadBar !== undefined`, display a small `<span className="step-count-pill">B{activePlayheadBar + 1}/{loopBars}</span>` indicator next to the `ST` pill.
- `src/components/PerformancePadStrip.tsx`:
  - Add props `open: boolean`, `onToggleOpen: () => void` (remove `rackOpen` and `onToggleRack` props since Sound Designer now has its own header bar).
  - When `!open`, render a compact `<section className="step-editor-collapsed" aria-label="Step Editor (Collapsed)">` with `STEP EDITOR` title + expand button (`ChevronUp`).
  - When `open`, render `STEP EDITOR` header + collapse button (`ChevronDown`) right inside `.pad-mode-switch` alongside existing `STAMP/REPLACE/AUDITION`, `~ Rest`, backspace, and Step Inspector.
- `src/components/DeviceChainRack.tsx`:
  - Add props `open: boolean`, `height: number`, `onToggleOpen: () => void`, `onStartResize?: (e: React.PointerEvent) => void`, `isResizing?: boolean`.
  - Wrap in `<section className={\`sound-designer-shell \${open ? 'is-open' : 'is-collapsed'}\`} style={open ? { height } : undefined} aria-label="Sound Designer">`:
    - When `open && onStartResize`, render `<div className={\`resize-handle-y \${isResizing ? 'is-dragging' : ''}\`} role="separator" aria-orientation="horizontal" aria-label="Resize Sound Designer" onPointerDown={onStartResize} />`.
    - Render a `36px` `.sound-designer-bar` header with `SOUND DESIGNER`, selected frame name/role badge (or `"No frame selected"`), and collapse/expand button (`ChevronDown` / `ChevronUp`).
    - When `open`: if `!frame`, render `<div className="sound-designer-empty">Select a frame to shape its sound</div>`; else render `<div className="device-rack sound-designer-body">...existing modules...</div>`.
- `src/App.tsx`:
  - Replace local `panels` `useState` with `useLayout()`.
  - Pass `canUndo`, `canRedo`, `undo`, `redo` to `TopTransportBar`.
  - Apply `className={\`workspace-main \${isCompactViewport ? 'is-compact' : ''} \${resizingPanel ? 'is-resizing' : ''}\`}`.
  - Render desktop `.resize-handle-x` between Explorer and `.center-stage` (when `!isCompactViewport && panels.browserOpen`) and between `.center-stage` and Code (when `!isCompactViewport && panels.codeOpen`).
  - When `isCompactViewport && (panels.browserOpen || panels.codeOpen)`, render `<div className="drawer-backdrop" onClick={closeOverlayDrawers} aria-hidden="true" />`.

### 5. Verification
Run `npm test; if ($LASTEXITCODE -eq 0) { npm run build }` and ensure both exit 0.
