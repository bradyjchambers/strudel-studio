# Brief P0c: Schema Version, Validation & Migration Pipeline

## Spec Excerpt (OVERHAUL.md §4 G3, §8, §9c)
- **G3:** Currently `localStorage['strudel_studio_project_v2']` is parsed with `JSON.parse` and no validation or version field.
- **P0c:** Add `schemaVersion` + validate + migrate pipeline (v2→v2 baseline).
- **§8:** Persisted key stays `strudel_studio_project_v2` in P0 (`_v3` migration happens in P1).

## Files to Touch
- Edit `src/types/studio.ts` (add optional `schemaVersion?: number;` to `StudioProject`)
- Create `src/storage/projectSchema.ts`
- Create `src/storage/__tests__/projectSchema.test.ts`

**Do NOT modify any other files.**

## Design & Requirements

1. In `src/types/studio.ts`:
   Add `schemaVersion?: number;` to `StudioProject`.

2. In `src/storage/projectSchema.ts`:
   - `export const CURRENT_SCHEMA_VERSION = 2;`
   - `export const PROJECT_STORAGE_KEY = 'strudel_studio_project_v2';`
   - `export type ValidationResult = { ok: true; project: StudioProject } | { ok: false; error: string };`
   - `export type MigrationResult = { ok: true; project: StudioProject; migratedFrom: number } | { ok: false; error: string };`
   - `validateProject(input: unknown): ValidationResult`:
     - Must verify `input` is a non-null plain object.
     - Must verify `tracks` is a non-empty array of valid track objects (each has string `id`/`name`, valid `mode` in `['drum', 'scale', 'note', 'chord', 'custom']`, `steps` is an array of valid `StepItem` objects — sanitize missing `id`/`active` safely, reject non-object steps or missing string `value`).
     - Normalize/merge `params` with `createDefaultParams(...)` and `transforms` with `createDefaultTransforms(...)` so partial/legacy saved objects never have `undefined` nested fields.
     - Sanitize `bpm` (fallback `120`, clamp `40..240`) and `masterGain` (fallback `1`, clamp `0..1.5`), `scaleRoot` (fallback `'C'`), `scaleType` (fallback `'minor'`), `id`/`name` (fallback strings).
     - Sanitize `scenes`: if array, keep valid `SceneSnapshot` entries (sanitizing each scene's tracks too); if missing/invalid, default to `[]`.
     - Preserve `activeSceneId` (`string | null`) and `customCodeOverride` (`string | null`).
     - Stamp `schemaVersion: CURRENT_SCHEMA_VERSION`.
   - `migrateProject(input: unknown): MigrationResult`:
     - Reject non-objects (`"Invalid project data: expected an object."`).
     - Determine `rawVersion`: if `schemaVersion === undefined`, treat as `2` (legacy v2 pre-versioning).
     - If `typeof rawVersion !== 'number' || !Number.isInteger(rawVersion) || rawVersion < 1`: return `{ ok: false, error: 'Invalid project schemaVersion.' }`.
     - If `rawVersion > CURRENT_SCHEMA_VERSION`: return `{ ok: false, error: \`Unsupported project version v\${rawVersion} (max supported v\${CURRENT_SCHEMA_VERSION}).\` }`.
     - Run sequential migration pipeline (v1->v2 if ever needed, v2->v2 baseline normalization) then `validateProject`. Return `{ ok: true, project, migratedFrom: rawVersion }` or `{ ok: false, error }`.
   - Storage helpers (accepting optional `storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>`, defaulting to `typeof window !== 'undefined' ? window.localStorage : undefined`):
     - `loadStoredProject(fallback: StudioProject, storage?): StudioProject` — reads `PROJECT_STORAGE_KEY`, parses JSON, runs `migrateProject`; on missing/corrupt/invalid, returns a deep clone of `fallback` stamped with `schemaVersion: CURRENT_SCHEMA_VERSION`.
     - `saveStoredProject(project: StudioProject, storage?): void` — writes `JSON.stringify({ ...project, schemaVersion: CURRENT_SCHEMA_VERSION })` safely (catches storage quota/security errors).
     - `parseImportedProject(rawJson: string): MigrationResult` — `JSON.parse` wrapped in try/catch, then `migrateProject`.

3. Write thorough tests in `src/storage/__tests__/projectSchema.test.ts`:
   - Legacy v2 project without `schemaVersion` migrates cleanly with `migratedFrom: 2` and `schemaVersion: 2`.
   - Explicit v2 project validates & preserves all fields.
   - Partial `params`/`transforms` in stored track get backfilled cleanly with defaults.
   - Future `schemaVersion: 99` is rejected with clear error.
   - Corrupt JSON, empty `tracks`, non-object input, invalid track `mode` are rejected cleanly.
   - `loadStoredProject` falls back to cloned `fallback` on corrupt storage without throwing; `saveStoredProject` + `loadStoredProject` round-trips cleanly.
   - Lossless baseline test: all 6 factory projects from `createFactoryProjects()` migrate cleanly and `compileProject(migrated)` === `compileProject(original)` identically.
4. Run `npm test` and `npm run build`.
