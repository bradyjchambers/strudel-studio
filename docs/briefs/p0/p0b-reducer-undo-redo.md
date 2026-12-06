# Brief P0b: Project Reducer & 100-Step Undo/Redo History

## Spec Excerpt (OVERHAUL.md §2 D12, §4 G1–G2, §8, §9a–b)
- **D12:** Global Undo/Redo (`Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z`, 100 steps) covers every project mutation. Knob drags coalesce into one undo step per gesture.
- **Undo/redo scope (§8):** every project mutation. Not undoable: transport state, panel layout, Explorer search, Perform Mode on/off.
- **P0:** Preserve exact v1 behaviour (e.g., `APPLY_BANK` / `APPLY_SYNTH` still switch mode as in v1; G5 removal happens in P1).

## Files to Touch
- Create `src/state/projectReducer.ts`
- Create `src/state/historyReducer.ts`
- Create `src/state/__tests__/projectReducer.test.ts`
- Create `src/state/__tests__/historyReducer.test.ts`

**Do NOT modify any other files (do not edit `App.tsx` — that happens in P0d).**

## Design & Requirements

### 1. `src/state/projectReducer.ts`
Read `src/types/studio.ts`, `src/data/soundCatalog.ts`, `src/data/factoryProjects.ts`, `src/engine/compiler.ts`, and `src/App.tsx` (for exact current mutation semantics).
- Export helper `createTrackForMode(mode: TrackMode, existingTrackCount: number): Track` matching `App.tsx` `handleAddTrack` defaults.
- Export helper `duplicateTrackItem(src: Track, existingTrackCount: number): Track` matching `App.tsx` `handleDuplicateTrack`.
- Export discriminated union `ProjectAction`:
  - `{ type: 'LOAD_PROJECT'; project: StudioProject }`
  - `{ type: 'SET_BPM'; bpm: number }`
  - `{ type: 'SET_SCALE'; scaleRoot: string; scaleType: string }`
  - `{ type: 'SET_MASTER_GAIN'; masterGain: number }`
  - `{ type: 'ADD_TRACK'; track: Track }`
  - `{ type: 'DUPLICATE_TRACK'; copy: Track }`
  - `{ type: 'DELETE_TRACK'; trackId: string }` (no-op returning `state` if `state.tracks.length <= 1` or not found)
  - `{ type: 'UPDATE_TRACK'; trackId: string; updater: (track: Track) => Track }` (returns `state` unchanged if track not found or `updater(t) === t`)
  - `{ type: 'TOGGLE_STEP_ACTIVE'; trackId: string; stepId: string }` (matches `App.tsx` lines 572–589)
  - `{ type: 'CLEAR_STEP'; trackId: string; stepId: string }` (sets `value: '~'`, `active: false`, clears `variant`, `subdiv`, `probability`, `altValues`)
  - `{ type: 'APPLY_BANK'; trackId: string; bank: string }` (sets `mode: 'drum'`, `params.bank = bank`)
  - `{ type: 'APPLY_SYNTH'; trackId: string; sound: string }` (sets `mode: t.mode === 'drum' ? 'scale' : t.mode`, `params.sound = sound`)
  - `{ type: 'REMOVE_LAST_STEP'; trackId: string }` (keeps at least 1 step)
  - `{ type: 'UPDATE_STEP'; trackId: string; stepId: string; updater: (step: StepItem) => StepItem }`
  - `{ type: 'DELETE_STEP'; trackId: string; stepId: string }` (keeps at least 1 step)
  - `{ type: 'TRIGGER_SCENE'; sceneId: string }` (clones scene tracks, sets bpm/scaleRoot/scaleType/tracks/activeSceneId/customCodeOverride=null)
  - `{ type: 'CAPTURE_SCENE'; id?: string }` (captures current project into `scenes` capped at 6 items, sets `activeSceneId`)
  - `{ type: 'TOGGLE_CODE_OVERRIDE'; enabled: boolean }` (when `enabled`, sets `customCodeOverride: compileProject({ ...state, customCodeOverride: null })`, else `null`)
  - `{ type: 'SET_CUSTOM_CODE'; code: string }`
- Export pure `projectReducer(state: StudioProject, action: ProjectAction): StudioProject`.
- Export `deriveCoalesceKey(prev: StudioProject, next: StudioProject, action: ProjectAction): string | undefined`:
  - `SET_BPM` -> `'bpm'`
  - `SET_MASTER_GAIN` -> `'masterGain'`
  - `SET_CUSTOM_CODE` -> `'customCode'`
  - `UPDATE_TRACK`: inspect `prevTrack` vs `nextTrack` (only when same track id and track existed):
    - If ONLY `name` changed -> `track:${id}:name`
    - If ONLY `rawMini` changed -> `track:${id}:rawMini`
    - If ONLY `customCode` changed -> `track:${id}:customCode`
    - If ONLY `params` changed and exactly 1 numeric param key changed (e.g. `lpf`, `gain`, `pan`, `release`, `detune`, `fm`, etc.) -> `track:${id}:param:${key}`
    - If ONLY `transforms` changed and only a numeric top-level field (`fast`, `slow`, `degradeBy`, `earlyLate`) changed -> `track:${id}:transform:${key}`
    - All discrete edits (`muted`, `solo`, `mode`, `steps`, `useRawMini`, `mods`, `vowel`, `juxRev`, etc.) -> `undefined` (NEVER coalesced).

### 2. `src/state/historyReducer.ts`
- Export `export const MAX_HISTORY = 100;`
- Export `export const COALESCE_WINDOW_MS = 600;`
- Export `interface HistoryState<T = StudioProject>`:
  ```ts
  export interface HistoryState<T = StudioProject> {
    past: T[];
    present: T;
    future: T[];
    lastCoalesceKey: string | null;
    lastCoalesceAt: number;
    gestureActive: boolean;
  }
  ```
- Export `createHistoryState(initial: StudioProject): HistoryState`
- Export `HistoryAction`:
  - `{ type: 'UNDO' }`
  - `{ type: 'REDO' }`
  - `{ type: 'BEGIN_GESTURE'; coalesceKey?: string }`
  - `{ type: 'END_GESTURE' }`
  - `{ type: 'RESET_HISTORY'; project: StudioProject }`
  - `{ type: 'PROJECT_ACTION'; action: ProjectAction; coalesceKey?: string; timestamp?: number }`
- Export `historyReducer(state: HistoryState, action: HistoryAction): HistoryState`:
  - `UNDO`: if `past.length === 0`, return `state`; pop last of `past` as `present`, prepend old `present` to `future`, clear coalesce state (`lastCoalesceKey: null, lastCoalesceAt: 0, gestureActive: false`).
  - `REDO`: if `future.length === 0`, return `state`; shift first of `future` as `present`, append old `present` to `past` (capped at `MAX_HISTORY`), clear coalesce state.
  - `BEGIN_GESTURE`: set `gestureActive: true` (and if `coalesceKey` provided, set `lastCoalesceKey`? Wait: only keep/clear coalesce key cleanly; if `lastCoalesceKey !== coalesceKey` on new gesture, reset `lastCoalesceKey = coalesceKey ?? null` so separate gestures don't merge).
  - `END_GESTURE`: `{ ...state, gestureActive: false, lastCoalesceKey: null, lastCoalesceAt: 0 }`.
  - `RESET_HISTORY`: return `createHistoryState(action.project)`.
  - `PROJECT_ACTION`:
    - `nextPresent = projectReducer(state.present, action.action)`.
    - If `nextPresent === state.present`, return `state`.
    - `key = action.coalesceKey ?? deriveCoalesceKey(state.present, nextPresent, action.action)`.
    - `ts = action.timestamp ?? Date.now()`.
    - Coalesce iff `Boolean(key)` && `key === state.lastCoalesceKey` && (`state.gestureActive` || `ts - state.lastCoalesceAt <= COALESCE_WINDOW_MS`).
    - When coalescing: replace `present: nextPresent`, `future: []`, `lastCoalesceAt: ts`, keep `past` unchanged.
    - When NOT coalescing: push `state.present` onto `past` (`const nextPast = [...state.past, state.present].slice(-MAX_HISTORY)`), set `present: nextPresent`, `future: []`, `lastCoalesceKey: key ?? null`, `lastCoalesceAt: ts`.
- Export `canUndo(state)` and `canRedo(state)`.

### 3. Tests
- `src/state/__tests__/projectReducer.test.ts`: test all actions, immutability, delete-last-track guard, scene trigger/capture, `deriveCoalesceKey` for knob params vs discrete toggles.
- `src/state/__tests__/historyReducer.test.ts`: test undo/redo, 100-step limit, future cleared on new edit after undo, rapid knob drag coalescing into 1 undo step, slow knob drag with `BEGIN_GESTURE`/`END_GESTURE`, `END_GESTURE` separating consecutive drags on same knob, discrete edits never coalescing, no-op actions not pushing history.
- Run `npm test` and `npm run build`.
