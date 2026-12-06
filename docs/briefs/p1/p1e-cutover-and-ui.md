# Brief P1e: Full v3 Cutover, Remove Old v2 Paths & Silent Mode Switching, 256-Step Cap & Minimal P1 UI

## Spec Excerpt (OVERHAUL.md §0.1 #6, §2 D3–D7, D14–D15, §4 G5–G9, G13, §9 P1)
- **§0.1 #6:** Delete old v2 model/compiler/schema code paths once v3 cutover completes (`compilerV3.ts` replaces `compiler.ts`; `projectSchemaV3.ts` replaces `projectSchema.ts`; no `V3*` duplicate types).
- **D4 / G5:** Roles NEVER lock or auto-switch on sound/bank drop! Remove `role: 'drum'` / `role: f.role === 'drum' ? 'scale' : f.role` in `APPLY_BANK`, `APPLY_SYNTH`, `handleStampOrReplace`, `FrameRow.tsx` `handleDropOnStep`, and `handleDropOnRow`. Instead, `APPLY_BANK` sets `source.bank` & `params.bank`, and `APPLY_SYNTH` sets `source.sound` & `params.sound`, preserving `frame.role`.
- **D5 / G8:** Per-frame key: `Follow Project` | `Custom` (`root` + `scale`) | `Free`. Changing project key only affects frames with `key.mode === 'follow'`.
- **D6:** Per-frame pitch input toggle (`Notes` | `Degrees`) for `bass`/`lead`; `chords`/`pad`/`arp` use `Chords`.
- **D7 / G6:** Global `loopBars` (`1 | 2 | 4 | 8`) & `grid` (`1/4`, `1/8`, `1/16`, `1/8T`, `1/16T`). Raise 32-step cap to `MAX_STEPS_PER_FRAME = 256` everywhere (`useProject`, `projectReducer`, `FrameRow`).
- **D14 / G9:** Drum/Percussion frames render `Lane[]` rows (`+ Lane`, per-lane sound select, mute `M`, delete lane when `lanes.length > 1`, cells per lane) so multiple hits trigger simultaneously on the same step!
- **G13 Option 1:** `useRuntime` calls `strudelRuntime.setMasterGain(project.masterGain)` whenever `project.masterGain` changes; compiler never multiplies `masterGain` into `.gain(...)`.
- **Token rule (P0g):** Zero `#hex`, `rgb(`, or `rgba(` literals in `studio.css` or `src/components/**/*.tsx` (`tokens.test.ts` must pass!).

## Files to Touch

### 1. Promote v3 & Delete Duplicate v2/v3 Bridges
- `src/types/studio.ts`: Replace `Role`, `Frame`, `Snapshot`, `StudioProject` directly with the v3 definitions (remove `StepItem` and remove `V3` prefixes from `V3Role`, `V3Frame`, `V3Snapshot`, `V3StudioProject` — keep `RoleId`, `Role = RoleId | 'custom'`).
- `src/engine/frameHelpers.ts`: Update imports/references from `V3Role`/`V3Frame` to `Role`/`Frame`.
- `src/engine/compiler.ts`: Replace entirely with the v3 compiler (`compileProject`, `compileFrame`, `compileLane`, `compileCellsMini`, `compileCellAtom`, `compileFrameMiniNotation` backward-compat helper if needed by `FrameRow` or update `FrameRow` to call `compileFrameMiniNotation` / `compileCellsMini`). **Delete** `src/engine/compilerV3.ts` and merge all tests into `src/engine/__tests__/compiler.test.ts` (deleting `src/engine/__tests__/compilerV3.test.ts`).
- `src/storage/projectSchema.ts`: Replace with `projectSchemaV3.ts` logic, exporting `CURRENT_SCHEMA_VERSION = 3`, `PROJECT_STORAGE_KEY = 'strudel_studio_project_v3'`, `LEGACY_PROJECT_STORAGE_KEY_V2 = 'strudel_studio_project_v2'`, `validateProject`, `migrateProject`, `loadStoredProject`, `saveStoredProject`, `parseImportedProject`, `mapV2RoleToV3`, `migrateV2FrameToV3` (self-contained — includes v2 sanitization inside so no old duplicate file is needed!). **Delete** `src/storage/projectSchemaV3.ts` and merge all tests into `src/storage/__tests__/projectSchema.test.ts` (deleting `src/storage/__tests__/projectSchemaV3.test.ts`).

### 2. Native v3 Factory Projects & Updated Goldens
- `src/data/factoryProjects.ts`: Convert `createFactoryProjects()` to native v3 `StudioProject`s (`schemaVersion: 3`, `key: { root, scale }`, `loopBars: 1`, `grid: '1/16'`, multi-lane drums for multi-hit drum parts, `bass`/`lead`/`chords`/`pad` roles, `Cell[]` & `Lane[]` preserving exact musical content and `stepsPerBar`). Export `makeCell` (and `makeStep` alias only if useful, or update tests to `makeCell`).
- `src/engine/__tests__/factoryGoldens.test.ts`: Update for `snapshot.key`, `snapshot.loopBars`, `snapshot.grid`. Run `npx vitest run -u src/engine/__tests__/factoryGoldens.test.ts` once to update `.snap` deliberately (reflecting v3 lane stacks + G13 Option 1 unscaled `.gain`), then verify `npm test` passes deterministically without `-u`.

### 3. State, Reducer & Hooks
- `src/utils/dragPayload.ts`: Update `step` drag payload to `{ kind: 'step'; frameId: string; cellId: string; laneId?: string }` and `token` payload `role?: Role`.
- `src/state/projectReducer.ts`:
  - Update `createFrameForRole(role: Role, existingFrameCount: number, loopBars?: LoopBars, grid?: GridResolution): Frame` covering all 10 roles (using `isLaneRole` for `drums`/`percussion` creating initial `Lane[]`, `cells` for melodic/chord/sampler/texture, `customCode` for `custom`).
  - Keep `duplicateFrameItem` cloning `lanes` / `cells` with fresh IDs (`cl_...`, `ln_...`).
  - Actions:
    - `SET_PROJECT_KEY` (`{ root: string; scale: string }`)
    - `SET_LOOP_BARS` (`{ loopBars: LoopBars }`) — resizes every frame's `cells` and every lane's `cells` using `resizeCellsToCount(arr, getTargetCellCount(frame, loopBars, state.grid))`.
    - `SET_GRID` (`{ grid: GridResolution }`) — updates `state.grid`; for frames without explicit `frame.stepsPerBar`, resizes `cells` / `lanes[*].cells` to `getTargetCellCount(frame, state.loopBars, grid)`.
    - `APPLY_BANK` / `APPLY_SYNTH` — update `source` and `params` ONLY; **NEVER change `frame.role` (G5 / D4)!**
    - `ADD_LANE` (`{ frameId, sound? }`), `DELETE_LANE` (`{ frameId, laneId }`, guard `>= 1` lane), `UPDATE_LANE` (`{ frameId, laneId, updater }`).
    - Cell actions accepting optional `laneId`: `TOGGLE_CELL_ACTIVE`, `CLEAR_CELL`, `UPDATE_CELL`, `DELETE_CELL`, `REMOVE_LAST_CELL`.
    - `TRIGGER_SNAPSHOT` / `CAPTURE_SNAPSHOT` preserving `key`, `loopBars`, `grid`.
    - `deriveCoalesceKey` still coalesces continuous frame params/transforms/name/rawMini/customCode, `bpm`, `masterGain`, `customCode`.
- `src/hooks/useRuntime.ts`: Accept `masterGain: number` (3rd param) and sync `strudelRuntime.setMasterGain(masterGain)` via `useEffect`.
- `src/hooks/useProject.ts`:
  - Track `selectedCellId` + `selectedLaneId` (replacing `selectedStepId`).
  - Expose `setProjectKey`, `setLoopBars`, `setGrid`, `addLane`, `deleteLane`, `updateLane`, `handleToggleCellActive`, `handleClearSelectedCell`, `handleUpdateSelectedCell`, `handleDeleteSelectedCell`, `handleRemoveLastCell`, `handleStampOrReplace` (supporting both lane cells and melodic cells, `MAX_STEPS_PER_FRAME = 256`, NO role switching!).
- `src/hooks/useShortcuts.ts`: Update `hasSelectedStep` → `hasSelectedCell` and `onClearSelectedStep` → `onClearSelectedCell`.
- Update `src/state/__tests__/projectReducer.test.ts`, `src/state/__tests__/historyReducer.test.ts`, and `src/hooks/__tests__/useShortcuts.test.ts` (including tests for: `APPLY_BANK`/`APPLY_SYNTH` keeping `role` unchanged, 256-step capacity, `ADD_LANE`/`DELETE_LANE`, `SET_LOOP_BARS` resizing cells, and per-frame key updates).

### 4. Minimal P1 UI Controls
- `src/App.tsx`: Wire `project.masterGain` to `useRuntime`, `project.key` / `setProjectKey`, `setLoopBars`, `setGrid`, `selectedLaneId` / `selectedCellId` to `SceneRack` & `PerformancePadStrip`.
- `src/components/TopTransportBar.tsx`:
  - Wire `KEY` selects to `project.key.root` / `project.key.scale` (using `onProjectKeyChange`).
  - Add compact `LOOP` (`1B`, `2B`, `4B`, `8B`) and `GRID` (`1/4`, `1/8`, `1/16`, `1/8T`, `1/16T`) `<select>` controls right next to `KEY`.
- `src/components/SceneRack.tsx`:
  - Update add-frame buttons to v3 roles: `+ Drums`, `+ Bass`, `+ Lead`, `+ Chords`, `+ Raw Code`.
  - Compute playhead step using `frame.lanes?.[0]?.cells.length ?? frame.cells?.length ?? 0` and `(safeCycle / project.loopBars) * speedFactor` so multi-bar loops track playhead accurately!
- `src/components/FrameRow.tsx`:
  - Role `<select>` with all 10 v3 roles; changing role adapts `pitchInput`, `key`, and initializes `lanes` (when entering `drums`/`percussion`) or `cells` (when entering melodic/sampler/texture) if missing.
  - For `isLaneRole(frame.role)`: render each `Lane` row (sound `<select>` across `DRUM_HITS` + `DIRT_SAMPLES`, mute `M` toggle, remove lane button when `lanes.length > 1`, and its `Cell[]` grid) + `+ Lane` button. Support dropping tokens onto lane cells and swapping cells within a lane.
  - For melodic/chord roles (`bass`, `lead`, `chords`, `pad`, `arp`, `sampler`, `texture`): render `frame.cells` (multi-note display `c3+e3`, length badge `×2` when `cell.length > 1`). For `bass`/`lead`, show compact `Notes`/`Degrees` toggle; for `bass`/`lead`/`chords`/`pad`/`arp`, show compact Key mode `<select>` (`Follow` / `Custom` [with root+scale selects] / `Free`).
  - Step count buttons (`−`, `+1`, `+4`, `×2`) work up to `MAX_STEPS_PER_FRAME = 256` (updating `frame.stepsPerBar` and resizing all lanes or `frame.cells`).
  - Remove `role: 'drum'` / `role: 'scale'` switching from `handleDropOnStep` and `handleDropOnRow`!
- `src/components/PerformancePadStrip.tsx`:
  - Support v3 roles (`isLaneRole`, `pitchInput === 'degrees'`, `'notes'`, `'chords'`, `'none'`), `resolveEffectiveKey(frame.key, projectKey)` (if `Free`, default degree/chord display to `projectKey` while noting Free), and `Cell` editing in Step Inspector:
    - Comma-separated **Notes / Hits** input (allowing multi-note stacks like `c3,e3,g3`!).
    - **Length** number input (`1..16`) for held notes (ties).
    - Keep Variant (when `isLaneRole`), Ratchet, Probability, Cycle Alt.
- `src/components/SoundBrowser.tsx` & `src/components/DeviceChainRack.tsx`:
  - Update `frame.role` / `frame.source` / `isLaneRole` checks (`DeviceChainRack` writes `octave` + `params.noteOctave`, `source` + `params` cleanly).
- `src/styles/studio.css`: Add clean minimal layout rules for `.drum-lanes-stack`, `.drum-lane-row`, `.drum-lane-head`, `.step-len-badge`, and `.frame-key-controls` using **ONLY existing CSS custom properties from `tokens.css`** (zero hex/rgb/rgba literals!).

### 5. Verification
- Run `npm test` and `npm run build` — both must pass with 0 errors (`tokens.test.ts` passing, goldens passing deterministically without `-u`).
