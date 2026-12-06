# Brief P1a: Vocabulary Rename (`Track` → `Frame`, `Scene` → `Snapshot`, `TrackMode` → `Role`)

## Spec Excerpt (OVERHAUL.md §2 D1–D2, §3, §8, §9 P1a, §0.1 #2/#6/#7)
- **D1:** **"Scene"** = the live play space (centre of the screen): all frames currently sounding. Old "Scene Launcher" (snapshots 1–6) is renamed **Snapshots** everywhere (`SceneSnapshot` → `Snapshot`).
- **D2:** **Frame** = one instrument lane in the Scene (`Track` → `Frame`, `TrackMode` → `Role`).
- **§0.1 #2:** Golden snapshots (`src/engine/__tests__/__snapshots__/factoryGoldens.test.ts.snap`) MUST keep passing **unchanged** — do NOT modify `.snap` and do NOT change compiled Strudel output text!
- **§0.1 #6:** Prefer deleting the old thing to supporting both (delete `TrackRack.tsx` and `TrackRow.tsx` after renaming to `SceneRack.tsx` and `FrameRow.tsx`).
- **§0.1 #7:** Do not use real trademarks as UI copy or comments (remove "Ableton-style" comment in `TopTransportBar.tsx`).

## Exact Rename Scope

### 1. Types (`src/types/studio.ts`)
- `TrackMode` → `Role` (keep exact union `'drum' | 'scale' | 'note' | 'chord' | 'custom'` for P1a; P1b expands roles).
- `TrackParams` → `FrameParams`
- `Track` → `Frame`
- `SceneSnapshot` → `Snapshot` (`tracks: Track[]` → `frames: Frame[]`)
- `StudioProject`: `tracks: Track[]` → `frames: Frame[]`, `scenes: SceneSnapshot[]` → `snapshots: Snapshot[]`, `activeSceneId: string | null` → `activeSnapshotId: string | null`

### 2. Data & Compiler
- `src/data/soundCatalog.ts`: `TRACK_COLORS` → `FRAME_COLORS` (referencing `var(--frame-color-0)`..`var(--frame-color-7)`). Update `TrackParams` → `FrameParams`.
- `src/data/factoryProjects.ts`: `makeTrack` → `makeFrame`, `cloneTracks` → `cloneFrames`, `makeScene` → `makeSnapshot`; update property names `tracks` → `frames`, `scenes` → `snapshots`, `activeSceneId` → `activeSnapshotId`, and types `Frame` / `Snapshot` / `StudioProject`.
  - **CRITICAL:** Do NOT change any factory frame's `.name` string or step/param values! Golden snapshots must remain 100% identical.
- `src/engine/compiler.ts`: `compileTrack` → `compileFrame`, `compileTrackMiniNotation` → `compileFrameMiniNotation`; update `project.tracks` → `project.frames`, `track` → `frame`, `TrackMode` → `Role`. Compiled output string must be **100% identical**.

### 3. State, Hooks & Utils
- `src/state/projectReducer.ts`:
  - Rename `ProjectAction` variants & payload keys:
    - `ADD_TRACK` (`track`) → `ADD_FRAME` (`frame`)
    - `DUPLICATE_TRACK` (`copy`) → `DUPLICATE_FRAME` (`copy`)
    - `DELETE_TRACK` (`trackId`) → `DELETE_FRAME` (`frameId`)
    - `UPDATE_TRACK` (`trackId`, `updater`) → `UPDATE_FRAME` (`frameId`, `updater`)
    - `TRIGGER_SCENE` (`sceneId`) → `TRIGGER_SNAPSHOT` (`snapshotId`)
    - `CAPTURE_SCENE` → `CAPTURE_SNAPSHOT` (snapshot default name `${idx} · Snapshot ${idx}`)
    - All step/bank/synth actions: `trackId` → `frameId`
  - Rename helpers: `createTrackForMode` → `createFrameForRole`, `duplicateTrackItem` → `duplicateFrameItem`.
  - Update `deriveCoalesceKey`: `track:${id}:...` → `frame:${id}:...`.
- `src/hooks/useProject.ts`: rename track/scene state, callbacks, and types to frame/snapshot/role (`selectedFrameId`, `selectedFrame`, `updateFrame`, `handleAddFrame`, `handleDuplicateFrame`, `handleDeleteFrame`, `handleUpdateSelectedFrame`, `handleTriggerSnapshot`, `handleCaptureSnapshot`, etc.).
- `src/hooks/useShortcuts.ts`: `sceneCount` → `snapshotCount`, `TRIGGER_SCENE` → `TRIGGER_SNAPSHOT`, `onTriggerScene` → `onTriggerSnapshot`.
- `src/utils/dragPayload.ts`: `mode?: Role`, `trackId` → `frameId`.

### 4. Storage Backward-Compatibility (`src/storage/projectSchema.ts`)
- Update validated output to use `frames`, `snapshots`, `activeSnapshotId` (and `snapshot.frames`).
- Update `DEFAULT_TRACK_COLOR` → `DEFAULT_FRAME_COLOR` (`'var(--frame-color-0)'` or `'#22d3ee'` — keeping `'var(--frame-color-0)'` or `'#22d3ee'` is fine; using `FRAME_COLORS[0]` or `'var(--frame-color-0)'` is cleaner).
- **CRITICAL backward-compatibility:** In `validateProject` / `migrateProject`, accept BOTH new `{ frames, snapshots, activeSnapshotId }` AND legacy v2 `{ tracks, scenes, activeSceneId }` (plus `scene.tracks` as fallback for `snapshot.frames`), normalizing them into `{ frames, snapshots, activeSnapshotId }`! That way existing `localStorage['strudel_studio_project_v2']` saves and exported JSON files still load cleanly.

### 5. Components & UI Copy
- Create `src/components/SceneRack.tsx` (replacing `TrackRack.tsx`; export `SceneRack`) and `src/components/FrameRow.tsx` (replacing `TrackRow.tsx`; export `FrameRow`). **Delete** `src/components/TrackRack.tsx` and `src/components/TrackRow.tsx`.
  - In `SceneRack.tsx`: update `aria-label="Scene Frames"`, toolbar title `SCENE · STACK()`, `+ Drum Track` → `+ Drum Frame`, and props (`frames`, `selectedFrameId`, `onSelectFrame`, `onUpdateFrame`, `onAddFrame`, `onDuplicateFrame`, `onDeleteFrame`).
  - In `FrameRow.tsx`: update props (`frame`, `onSelectFrame`, `onUpdateFrame`, `onDuplicateFrame`, `onDeleteFrame`), CSS custom prop `'--frame-color': frame.color`, tooltips/labels (`Duplicate Frame`, `Delete Frame`, etc.).
- Update `src/App.tsx`, `src/components/TopTransportBar.tsx`, `src/components/SoundBrowser.tsx`, `src/components/PerformancePadStrip.tsx`, `src/components/DeviceChainRack.tsx`, `src/components/ui/HelpModal.tsx`:
  - `TopTransportBar.tsx`: label `SCENES` → `SNAPSHOTS`, remove "Ableton-style" comment, update tooltips (`Snapshots (Keys 1–6) — switch full pattern snapshots seamlessly`, `Capture current mix into a new Snapshot slot`), CSS custom prop `'--snapshot-color': sc.color`, prop names `onTriggerSnapshot` / `onCaptureSnapshot`.
  - `HelpModal.tsx`: update copy `Visual Tracks` → `Visual Frames`, `Every Track` → `Every Frame`, `5 Track Modes` → `5 Frame Roles`, `raw Strudel code track` → `raw Strudel code frame`, `Trigger Scene Slots` → `Trigger Snapshot Slots`.
  - `SoundBrowser.tsx`, `PerformancePadStrip.tsx`, `DeviceChainRack.tsx`: update props (`selectedTrack` → `selectedFrame`, `track` → `frame`, `onUpdateTrack` → `onUpdateFrame`, `suggestedMode` → `suggestedRole`, etc.) and any visible "track" wording to "frame".

### 6. Styles & Tokens
- `src/styles/tokens.css`: rename `--track-color-0..7` → `--frame-color-0..7`.
- `src/styles/studio.css`: rename `var(--track-color, ...)` → `var(--frame-color, ...)` and `var(--scene-color, ...)` → `var(--snapshot-color, ...)`. Keep existing CSS class names (`.track-rack`, `.track-row`, `.scene-pill`, etc.) unchanged in P1a so zero styling breaks!
- `src/styles/__tests__/tokens.test.ts`: update `DYNAMIC_RUNTIME_VARS` from `'--track-color'`, `'--scene-color'` to `'--frame-color'`, `'--snapshot-color'`.

### 7. Tests
- Update all existing tests in `src/**/__tests__/*.test.ts` to use the renamed types, functions, actions, and fields (`frames`, `snapshots`, `activeSnapshotId`, `Role`, `Frame`, `Snapshot`, `compileFrame`, `snapshotCount`, etc.).
- In `src/storage/__tests__/projectSchema.test.ts`, add a test confirming a legacy `{ tracks, scenes, activeSceneId }` JSON object validates/migrates cleanly into `{ frames, snapshots, activeSnapshotId }`.
- **DO NOT modify** `src/engine/__tests__/__snapshots__/factoryGoldens.test.ts.snap`!
- Run `npm test` and `npm run build` — both must pass with 0 errors and all golden tests unchanged.
