# Brief P1d: Lossless v2 → v3 Migration & v3 Storage Schema

## Spec Excerpt (OVERHAUL.md §5, §6.3, §8, §9 P1d)
- **Migration v2→v3 (§5):** Convert every existing track/frame losslessly using §6.3 role mapping.
- **Role map (§6.3):**
  - `drum` → `Drums` (`'drums'`, each distinct step sound becomes a lane)
  - `scale` → `Lead Synth` (`'lead'`, `pitchInput: 'degrees'`, `key: { mode: 'follow' }`)
  - `note` → `Lead Synth` (`'lead'`, `pitchInput: 'notes'`, `key: { mode: 'free' }`)
  - `chord` → `Chords` (`'chords'`, `pitchInput: 'chords'`, `key: { mode: 'follow' }`)
  - `custom` → `Custom` (`'custom'`, `pitchInput: 'none'`, `key: { mode: 'free' }`)
  - **Keyword override (§6.3):** If a v2 frame name/sound strongly implies another role (e.g. name has `bass`/`303`/`sub` or sound `bass*`, `moog`, `jvbass`, `jungbass` ⇒ `'bass'`; chord frame name has `pad` (and not `chord pad`) ⇒ `'pad'`; chord frame name has `arp` ⇒ `'arp'`), assign that role while **preserving the exact `pitchInput` and `key.mode` of the v2 source** so compilation stays lossless!
- **Persistence (§8):**
  - Primary key: `strudel_studio_project_v3`.
  - Migrate from `strudel_studio_project_v2`, **keep `_v2` as backup, never delete it**.

## Files to Touch
- Create `src/storage/projectSchemaV3.ts`
- Create `src/storage/__tests__/projectSchemaV3.test.ts`

**Do NOT modify any other files and do NOT run `git commit`.**

## Exact Design

### 1. `src/storage/projectSchemaV3.ts`
Read `src/types/studio.ts`, `src/engine/frameHelpers.ts`, `src/storage/projectSchema.ts`, and `src/data/soundCatalog.ts`.
Export:
- `export const CURRENT_SCHEMA_VERSION_V3 = 3;`
- `export const PROJECT_STORAGE_KEY_V3 = 'strudel_studio_project_v3';`
- `export const LEGACY_PROJECT_STORAGE_KEY_V2 = 'strudel_studio_project_v2';`
- `export type ValidationResultV3 = { ok: true; project: V3StudioProject } | { ok: false; error: string };`
- `export type MigrationResultV3 = { ok: true; project: V3StudioProject; migratedFrom: number } | { ok: false; error: string };`
- `export function mapV2RoleToV3(v2Role: Role, name: string, sound: string): { role: V3Role; pitchInput: PitchInputMode; key: FrameKeyConfig }`
- `export function migrateV2FrameToV3(v2Frame: Frame): V3Frame`:
  - Uses `mapV2RoleToV3(v2Frame.role, v2Frame.name, v2Frame.params.sound)`.
  - If `v2Role === 'drum'`:
    - Split `v2Frame.steps` into aligned `Lane[]`:
      - Collect distinct hit sounds (`s.value.trim()`) where `s.value.trim() !== '' && s.value.trim() !== '~'` in order of first appearance.
      - `len = Math.max(1, v2Frame.steps.length)`.
      - If 0 distinct sounds: create 1 lane (`sound: v2Frame.params.sound || 'bd'`, `cells` = `len` empty cells).
      - Else for each `hit`: build a `Lane` (`id: ln_...`, `sound: hit`, `cells` of length `len`: at index `i`, if `v2Frame.steps[i].value.trim() === hit`, convert step preserving `id`, `notes: [hit]`, `length: 1`, `active`, `variant`, `subdiv`, `probability`, `altValues`; else `makeEmptyCell()`).
    - Set `stepsPerBar: v2Frame.steps.length > 0 ? v2Frame.steps.length : 16`.
  - Else if `v2Role === 'custom'`:
    - `cells: []`, `customCode: v2Frame.customCode`.
  - Else (`scale`, `note`, `chord`):
    - Convert each `StepItem` to `Cell`: if `!s.value.trim() || s.value.trim() === '~'` → inactive empty cell (`notes: []`, `length: 1`, `active: false`, preserving `id`); else → `{ id: s.id, notes: [s.value.trim()], length: 1, active: s.active, variant, subdiv, probability, altValues }`.
    - Set `stepsPerBar: v2Frame.steps.length > 0 ? v2Frame.steps.length : 16`.
  - Set `source: { sound: v2Frame.params.sound, ...(v2Frame.params.bank ? { bank: v2Frame.params.bank } : {}) }`, `octave: v2Frame.params.noteOctave`.
- `export function validateProjectV3(input: unknown): ValidationResultV3`:
  - Validates/sanitizes `V3StudioProject` (`schemaVersion: 3`, `key: { root, scale }`, `loopBars` in `{1,2,4,8}` else `1`, `grid` in `GRID_RESOLUTIONS` else `'1/16'`, non-empty `frames`, `lanes`/`cells` sanitized with `length >= 1` and total steps clamped to `MAX_STEPS_PER_FRAME`, `params` & `transforms` backfilled via `createDefaultParams` / `createDefaultTransforms`, `snapshots` sanitized, `bpm` clamped `40..240`, `masterGain` clamped `0..1.5`).
- `export function migrateProjectToV3(input: unknown): MigrationResultV3`:
  - Rejects non-objects.
  - Reads `schemaVersion` (default `2` if undefined). Rejects non-integer, `< 1`, or `> 3`.
  - If `schemaVersion === 3`: validates via `validateProjectV3`, returning `{ ok: true, project, migratedFrom: 3 }`.
  - If `schemaVersion === 1 || schemaVersion === 2`:
    - Validates v2 shape using `validateProject` from `./projectSchema` (so both `{ frames, snapshots, activeSnapshotId }` and `{ tracks, scenes, activeSceneId }` work!).
    - Converts project, all frames, and all snapshots to v3, validates via `validateProjectV3`, and returns `{ ok: true, project, migratedFrom: rawVersion }`.
- Storage helpers (accepting optional `storage?: ProjectStorage`):
  - `loadStoredProjectV3(fallback: V3StudioProject, storage?): V3StudioProject`:
    1. Try reading `PROJECT_STORAGE_KEY_V3` (`strudel_studio_project_v3`); if valid v3, return it.
    2. Else try reading `LEGACY_PROJECT_STORAGE_KEY_V2` (`strudel_studio_project_v2`); if present and `migrateProjectToV3` succeeds, write the migrated v3 project to `PROJECT_STORAGE_KEY_V3` (and **NEVER remove or overwrite `LEGACY_PROJECT_STORAGE_KEY_V2`**!) and return it.
    3. Else return deep clone of `fallback` stamped with `schemaVersion: 3`.
  - `saveStoredProjectV3(project: V3StudioProject, storage?): void`
  - `parseImportedProjectV3(rawJson: string): MigrationResultV3` (parses JSON and calls `migrateProjectToV3` — handles v2 and v3 exports seamlessly).

### 2. Tests (`src/storage/__tests__/projectSchemaV3.test.ts`)
- Multi-hit drum track splits into aligned lanes of equal length preserving `variant`, `subdiv`, `probability`, and `active: false` steps.
- Role mapping rules: `303 Acid Bass` (`scale`) → `role: 'bass', pitchInput: 'degrees', key: { mode: 'follow' }`; `note` track → `key: { mode: 'free' }`; `Liquid Pad Chords` → `role: 'pad'`; `Dub Chord Stab` → `role: 'chords'`; `custom` → `role: 'custom'`.
- All 6 factory projects + 8 snapshots from `createFactoryProjects()` migrate cleanly to v3 with `migratedFrom: 2` and `schemaVersion: 3`.
- Storage migration: `strudel_studio_project_v2` in storage auto-migrates to `strudel_studio_project_v3` on `loadStoredProjectV3` while `strudel_studio_project_v2` remains intact and untouched!
- `parseImportedProjectV3` imports both legacy `{ tracks, scenes }` v2 JSON and v3 JSON, and rejects `schemaVersion: 99` or corrupt JSON.
Run `npm test` and `npm run build`, both must exit 0.
