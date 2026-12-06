# Brief P0e: Persisted App Preferences Storage Module

## Spec Excerpt (OVERHAUL.md §8, §9f)
- Persisted key: `strudel_studio_prefs_v1` (panel layout, favourites, input prefs, latencyMs, midi device id).
- Not undoable: transport state, panel layout, Explorer search, Perform Mode on/off.
- P0 must preserve the exact current look (panels start open: `browserOpen: true, codeOpen: true, rackOpen: true`).

## Files to Touch
- Create `src/storage/prefs.ts`
- Create `src/storage/__tests__/prefs.test.ts`

**Do NOT modify any other files.**

## Design & Requirements
1. Export `export const PREFS_STORAGE_KEY = 'strudel_studio_prefs_v1';`.
2. Export types:
   ```ts
   export type RecordMode = 'fillRests' | 'overdub' | 'replace';

   export interface PanelPrefs {
     browserOpen: boolean;
     codeOpen: boolean;
     rackOpen: boolean;
     browserWidth?: number;
     codeWidth?: number;
     rackHeight?: number;
   }

   export interface InputPrefs {
     latencyMs: number;
     recordMode: RecordMode;
     countIn: boolean;
     midiDeviceId?: string;
   }

   export interface StudioPrefs {
     version: 1;
     panels: PanelPrefs;
     favorites: string[];
     input: InputPrefs;
   }
   ```
3. Export `DEFAULT_PREFS: StudioPrefs` (frozen or cloned on return) with:
   - `version: 1`
   - `panels: { browserOpen: true, codeOpen: true, rackOpen: true }`
   - `favorites: []`
   - `input: { latencyMs: 150, recordMode: 'fillRests', countIn: false }`
4. Accept an optional `storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>` defaulting to `typeof window !== 'undefined' ? window.localStorage : undefined` so unit tests run cleanly in Node without DOM globals.
5. Export functions:
   - `loadPrefs(storage?): StudioPrefs` — safely reads/parses JSON, validates/sanitizes every field against expected types (clamping `latencyMs` to `-200..400` if finite, validating `recordMode`, filtering `favorites` to non-empty unique strings, checking optional numeric widths/heights are finite positive numbers), merges over fresh defaults, and falls back to a fresh copy of `DEFAULT_PREFS` if missing, invalid, or storage throws.
   - `savePrefs(prefs: StudioPrefs, storage?): void` — writes JSON safely (ignores quota/security errors).
   - `updatePrefs(patch: { panels?: Partial<PanelPrefs>; favorites?: string[]; input?: Partial<InputPrefs> }, storage?): StudioPrefs` — loads current prefs, merges `panels` and `input` patches (and replaces `favorites` if provided), sanitizes, saves, and returns the updated `StudioPrefs`.
   - `resetPrefs(storage?): StudioPrefs` — removes key safely and returns a fresh copy of `DEFAULT_PREFS`.
6. Write thorough unit tests in `src/storage/__tests__/prefs.test.ts` covering defaults, load/save round-trip, partial updates preserving sibling fields, corrupt JSON fallback, invalid field type sanitization, and throwing storage resilience.
7. Run `npm test` and `npm run build` and ensure both pass.
