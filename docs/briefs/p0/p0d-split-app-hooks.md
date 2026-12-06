# Brief P0d: Split `App.tsx` into Container + Hooks (`useProject`, `useRuntime`, `useShortcuts`)

## Spec Excerpt (OVERHAUL.md §2 D12, §4 G1–G2, §8, §9e)
- **G1–G2 / P0d:** Split `App.tsx` (638 lines) into a thin container + hooks (`useProject`, `useRuntime`, `useShortcuts`), wiring up:
  - Global Undo/Redo (`Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z`, `Ctrl+Y`, 100 steps) with pointer-gesture coalescing for knobs/sliders.
  - `schemaVersion` validation & migration (`loadStoredProject`, `saveStoredProject`, `parseImportedProject`).
  - Persisted panel open/collapse state via `loadPrefs()` / `updatePrefs()`.
- **Zero visual change:** Exact same rendered UI, props, and v1 behaviour (except Undo/Redo now works).

## Files to Touch
- Create `src/hooks/useProject.ts`
- Create `src/hooks/useRuntime.ts`
- Create `src/hooks/useShortcuts.ts`
- Create `src/hooks/__tests__/useShortcuts.test.ts`
- Edit `src/App.tsx`

**Do NOT modify any other files (do not edit `TopTransportBar.tsx` or other components).**

## Existing Modules to Reuse (already implemented in P0b/P0c/P0e)
- `src/state/projectReducer.ts`: `ProjectAction`, `createTrackForMode`, `duplicateTrackItem`
- `src/state/historyReducer.ts`: `createHistoryState`, `historyReducer`, `canUndo`, `canRedo`
- `src/storage/projectSchema.ts`: `CURRENT_SCHEMA_VERSION`, `loadStoredProject`, `saveStoredProject`, `parseImportedProject`
- `src/storage/prefs.ts`: `loadPrefs`, `updatePrefs`

## Design & Requirements

### 1. `src/hooks/useProject.ts`
- Accepts `factoryProjects: StudioProject[]` and `onError?: (err: string | null) => void`.
- Initializes `useReducer(historyReducer, factoryProjects[0], (fallback) => createHistoryState(loadStoredProject(fallback)))`.
- `project = history.present`, `compiledCode = useMemo(() => compileProject(project), [project])`.
- Persists `project` via `saveStoredProject(project)` in `useEffect`.
- Manages `selectedTrackId` (initialized to `project.tracks[0]?.id || ''`) and `selectedStepId` (`string | null`).
- Syncs selection cleanly if undo/redo/delete removes the selected track or step:
  - `selectedTrack = useMemo(() => project.tracks.find((t) => t.id === selectedTrackId) || project.tracks[0], [project.tracks, selectedTrackId])`
  - `selectedStepIndex` and `selectedStep` derived from `selectedTrack` and `selectedStepId`.
- Pointer gesture coalescing:
  - Register `window` listeners (`pointerdown`, `pointerup`, `pointercancel`):
    - On `pointerdown`, if `(e.target as HTMLElement | null)?.closest('.knob-dial, input[type="range"]')`, set a `gestureActiveRef.current = true` and dispatch `{ type: 'BEGIN_GESTURE' }`.
    - On `pointerup` / `pointercancel`, if `gestureActiveRef.current`, set `gestureActiveRef.current = false` and dispatch `{ type: 'END_GESTURE' }`.
- Expose `undo`, `redo`, `canUndo: canUndo(history)`, `canRedo: canRedo(history)`.
- Expose all existing mutation handlers from `App.tsx`, dispatching `PROJECT_ACTION`:
  - `setBpm`, `setScale`, `setMasterGain`
  - `updateTrack`, `handleAddTrack`, `handleDuplicateTrack`, `handleDeleteTrack`
  - `handleStampOrReplace` (preserve all 4 exact branches from `App.tsx` lines 284–373, including the v1 `steps.length >= 32` cap)
  - `handleApplyBank`, `handleApplySynth`, `handleUpdateSelectedTrack`, `handlePadPress`, `handleRemoveLastStep`, `handleUpdateSelectedStep`, `handleDeleteSelectedStep`, `handleToggleStepActive`, `handleClearSelectedStep`
  - `handleToggleOverride`, `handleChangeCustomCode` (clear error on toggle)
  - `handleLoadFactoryProject`, `handleTriggerScene`, `handleCaptureScene`
  - `handleExportProject` (exports `{ ...project, schemaVersion: CURRENT_SCHEMA_VERSION }`)
  - `handleImportProject` (reads file, uses `parseImportedProject`, sets error on failure, dispatches `LOAD_PROJECT` and resets selection + clears error on success).

### 2. `src/hooks/useRuntime.ts`
- Accepts `compiledCode: string`, `customCodeOverride: string | null`.
- Subscribes to `strudelRuntime` (`runtimeStatus`), runs live throttled `strudelRuntime.updatePatternLive(compiledCode, ...)` when playing and `customCodeOverride === null`, runs the quantized `requestAnimationFrame` playhead clock (`cycleNow`), and manages `evalError` / `setEvalError`.
- Exposes `{ runtimeStatus, cycleNow, evalError, setEvalError, handleTogglePlay, handleHush, handleEvalCustomNow }`.

### 3. `src/hooks/useShortcuts.ts`
- Export a pure function `resolveShortcutAction(e: Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>, ctx: { isEditingText: boolean; helpOpen: boolean; hasSelectedStep: boolean; sceneCount: number })` returning one of:
  - `{ type: 'HUSH' }` (`Escape` when `!helpOpen`, even if editing text)
  - `null` if `isEditingText`
  - `{ type: 'UNDO' }` (`(ctrlKey || metaKey) && !altKey && !shiftKey && key.toLowerCase() === 'z'`)
  - `{ type: 'REDO' }` (`(ctrlKey || metaKey) && !altKey && shiftKey && key.toLowerCase() === 'z'`, OR `ctrlKey && !metaKey && !altKey && !shiftKey && key.toLowerCase() === 'y'`)
  - `{ type: 'TOGGLE_PLAY' }` (`e.code === 'Space' && !e.ctrlKey && !e.metaKey && !e.altKey`)
  - `{ type: 'CLEAR_SELECTED_STEP' }` (`(e.key === 'Delete' || e.key === 'Backspace') && hasSelectedStep`)
  - `{ type: 'TRIGGER_SCENE'; index: number }` (`/^[1-6]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey` and `index < sceneCount`)
  - `null` otherwise.
- Export `useShortcuts(options)` hook registering the `window` `keydown` listener, checking `isEditingText` (`INPUT`, `TEXTAREA`, `SELECT`, `isContentEditable`), calling `e.preventDefault()` when an action matches, and invoking the corresponding callback (`onHush`, `onUndo`, `onRedo`, `onTogglePlay`, `onClearSelectedStep`, `onTriggerScene`).

### 4. `src/hooks/__tests__/useShortcuts.test.ts`
- Unit-test `resolveShortcutAction` for:
  - `Ctrl+Z` / `Cmd+Z` → `UNDO`
  - `Ctrl+Shift+Z` / `Cmd+Shift+Z` / `Ctrl+Y` → `REDO`
  - `isEditingText: true` blocks `Ctrl+Z`, `Space`, `Delete`, `1-6`, while `Escape` still fires `HUSH` when `!helpOpen`
  - `Escape` ignored when `helpOpen: true`
  - `Space`, `Delete`/`Backspace` (with and without `hasSelectedStep`), and `1`–`6` (within and out of `sceneCount` bounds).

### 5. `src/App.tsx`
- Slim container component using `useProject`, `useRuntime`, `useShortcuts`, plus `loadPrefs().panels` / `updatePrefs({ panels: ... })` for `browserOpen`, `codeOpen`, `rackOpen`, and `useState<PadInteractionMode>('stamp')` + `useState(false)` for `helpOpen`.
- Renders the exact same JSX tree and props as before (zero visual change).

### 6. Verification
- Run `npm test` and `npm run build`, both must exit 0.
