# Brief P1b: v3 Data Model Types & Frame/Key/Grid Helpers

## Spec Excerpt (OVERHAUL.md §2 D3–D7, D14–D15, §5, §6.1)
- **D3 / §6.1:** 9 roles + `custom`: `'drums' | 'percussion' | 'bass' | 'lead' | 'chords' | 'pad' | 'arp' | 'sampler' | 'texture' | 'custom'`.
- **D5:** Each frame has `key: { mode: 'follow' | 'custom' | 'free', root?, scale? }`. Changing project key only affects `follow` frames.
- **D6:** Per-frame pitch input: `'notes' | 'degrees' | 'chords' | 'none'`.
- **D7:** Global `loopBars: 1 | 2 | 4 | 8` (default 1) and `grid: '1/4' | '1/8' | '1/16' | '1/8T' | '1/16T'` (default `'1/16'`). `stepsPerBar?: number` per-frame polyrhythm override. Raise 32-step cap to **256** (`MAX_STEPS_PER_FRAME = 256`).
- **D14:** Drum/Percussion frames are **lanes** (`Lane[]`): each lane = hit sound + optional `bank`, `gain`, `tune`, `mute`, `cells: Cell[]`.
- **D15:** `Cell` supports multi-note stacks (`notes: string[]`, empty = rest) and step length (`length >= 1`), plus `active`, `variant?`, `subdiv?`, `probability?`, `altValues?`, `velocity?`, `pendingUntilCycle?`.

## Files to Touch
- Edit `src/types/studio.ts` (ADD v3 types alongside existing v2 types so existing app continues compiling cleanly until P1e cutover)
- Create `src/engine/frameHelpers.ts`
- Create `src/engine/__tests__/frameHelpers.test.ts`

**Do NOT modify any other files and do NOT run `git commit`.**

## Exact Design

### 1. `src/types/studio.ts` (additions)
Keep all existing v2 types (`Role`, `StepItem`, `FrameParams`, `TransformConfig`, `Frame`, `Snapshot`, `StudioProject`, etc.) intact for now, and add:
```ts
export type RoleId =
  | 'drums'
  | 'percussion'
  | 'bass'
  | 'lead'
  | 'chords'
  | 'pad'
  | 'arp'
  | 'sampler'
  | 'texture';

export type V3Role = RoleId | 'custom';
export type LoopBars = 1 | 2 | 4 | 8;
export type GridResolution = '1/4' | '1/8' | '1/16' | '1/8T' | '1/16T';
export type PitchInputMode = 'notes' | 'degrees' | 'chords' | 'none';
export type FrameKeyMode = 'follow' | 'custom' | 'free';

export interface ProjectKey {
  root: string;
  scale: string;
}

export interface FrameKeyConfig {
  mode: FrameKeyMode;
  root?: string;
  scale?: string;
}

export interface FrameSource {
  sound: string;
  bank?: string;
}

export interface Cell {
  id: string;
  /** Empty array = rest (~). Single note/hit/chord or multi-note stack [c3,e3,g3]. */
  notes: string[];
  /** Length in grid steps (>= 1). */
  length: number;
  /** When false, compiles as '~' while preserving notes for non-destructive toggling. */
  active: boolean;
  variant?: number;
  subdiv?: number;
  probability?: number;
  altValues?: string[];
  velocity?: number;
  pendingUntilCycle?: number;
}

export interface Lane {
  id: string;
  sound: string;
  bank?: string;
  cells: Cell[];
  gain?: number;
  tune?: number;
  mute?: boolean;
}

export interface V3Frame {
  id: string;
  name: string;
  color: string;
  role: V3Role;
  muted: boolean;
  solo: boolean;
  source: FrameSource;
  params: FrameParams;
  transforms: TransformConfig;
  pitchInput: PitchInputMode;
  key: FrameKeyConfig;
  octave: number;
  stepsPerBar?: number;
  lanes?: Lane[];
  cells?: Cell[];
  rawMini: string;
  useRawMini: boolean;
  presetId?: string;
  customCode: string;
}

export interface V3Snapshot {
  id: string;
  name: string;
  color: string;
  bpm: number;
  key: ProjectKey;
  loopBars: LoopBars;
  grid: GridResolution;
  frames: V3Frame[];
}

export interface V3StudioProject {
  schemaVersion: 3;
  id: string;
  name: string;
  bpm: number;
  masterGain: number;
  key: ProjectKey;
  loopBars: LoopBars;
  grid: GridResolution;
  frames: V3Frame[];
  snapshots: V3Snapshot[];
  activeSnapshotId: string | null;
  customCodeOverride: string | null;
}

export const MAX_STEPS_PER_FRAME = 256;
```

### 2. `src/engine/frameHelpers.ts`
Export:
- `ROLE_IDS: readonly RoleId[]` (`['drums', 'percussion', 'bass', 'lead', 'chords', 'pad', 'arp', 'sampler', 'texture']`)
- `ALL_V3_ROLES: readonly V3Role[]` (`[...ROLE_IDS, 'custom']`)
- `LOOP_BAR_OPTIONS: readonly LoopBars[]` (`[1, 2, 4, 8]`)
- `GRID_RESOLUTIONS: readonly GridResolution[]` (`['1/4', '1/8', '1/16', '1/8T', '1/16T']`)
- `isLaneRole(role: V3Role): boolean` (`role === 'drums' || role === 'percussion'`)
- `defaultPitchInputForRole(role: V3Role): PitchInputMode`
  - `'bass'` → `'notes'`
  - `'lead'` → `'degrees'`
  - `'chords' | 'pad' | 'arp'` → `'chords'`
  - `'drums' | 'percussion' | 'sampler' | 'texture' | 'custom'` → `'none'`
- `defaultKeyModeForRole(role: V3Role): FrameKeyMode`
  - `'bass' | 'lead' | 'chords' | 'pad' | 'arp'` → `'follow'`
  - others → `'free'`
- `stepsPerBarForGrid(grid: GridResolution): number` (`'1/4'`→4, `'1/8'`→8, `'1/8T'`→12, `'1/16'`→16, `'1/16T'`→24)
- `getEffectiveStepsPerBar(frame: Pick<V3Frame, 'stepsPerBar'>, grid: GridResolution): number` (if `frame.stepsPerBar` is a finite number ≥ 1, return `Math.min(MAX_STEPS_PER_FRAME, Math.round(frame.stepsPerBar))`, else `stepsPerBarForGrid(grid)`)
- `getTargetCellCount(frame: Pick<V3Frame, 'stepsPerBar'>, loopBars: LoopBars, grid: GridResolution): number` (`Math.max(1, Math.min(MAX_STEPS_PER_FRAME, loopBars * getEffectiveStepsPerBar(frame, grid)))`)
- `resolveEffectiveKey(frameKey: FrameKeyConfig, projectKey: ProjectKey): ProjectKey | null`
  - `'follow'` → `{ root: projectKey.root, scale: projectKey.scale }`
  - `'custom'` → `{ root: frameKey.root || projectKey.root, scale: frameKey.scale || projectKey.scale }`
  - `'free'` → `null`
- `makeCell(notes: string[], opts?: Partial<Omit<Cell, 'id' | 'notes'>>): Cell`
  - generates unique id (`cl_...`), cleans notes (`notes.filter(Boolean)`), defaults `length: Math.max(1, Math.round(opts?.length ?? 1))`, `active: opts?.active ?? (notes.length > 0)`.
- `makeEmptyCell(id?: string): Cell` → `{ id: id || ..., notes: [], length: 1, active: false }`
- `makeLane(sound: string, cells: Cell[], opts?: Partial<Omit<Lane, 'id' | 'sound' | 'cells'>>): Lane`
- `resizeCellsToCount(cells: Cell[], targetCount: number): Cell[]`:
  - Clamps `target = Math.max(1, Math.min(MAX_STEPS_PER_FRAME, Math.round(targetCount)))`.
  - If `cells.length === 0`: return `target` empty cells.
  - If `cells.length === target`: return shallow-cloned array with lengths clamped so `i + length <= target`.
  - If growing (`cells.length < target`): tile existing `cells` cyclically (`cells[i % cells.length]`) with fresh unique `id`s (preserving notes, length, modifiers; clamping `length` so `i + length <= target`).
  - If shrinking (`cells.length > target`): slice `0..target`, clamping each cell's `length` to `Math.min(c.length, target - idx)`.
- `normalizeStrudelOutput(code: string): string` — strips `// ...` comment lines and collapses whitespace so tests can compare structural equivalence cleanly.

### 3. Tests (`src/engine/__tests__/frameHelpers.test.ts`)
Thorough unit tests covering every helper above (grid steps, target cell count capping at 256, `resolveEffectiveKey` for follow/custom/free, `resizeCellsToCount` grow-tiling/shrink-clamping/empty-input/256-cap, `makeCell`/`makeEmptyCell`/`makeLane`, `normalizeStrudelOutput`).
Run `npm test` and `npm run build`, both must exit 0.
