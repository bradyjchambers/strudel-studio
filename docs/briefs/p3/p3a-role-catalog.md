# P3a — Role Catalog, Presets, Starters, Macros & Migration Map

## Scope
Implement Phase P3a backend/data/engine/state deliverables for Strudel Studio (without modifying `src/components/*`, `src/App.tsx`, or `src/styles/studio.css`, which belong to P3b/P3c).

## Files
1. `src/engine/musicTheory.ts` — Add `buildDiatonicChordSymbol` and `getDiatonicChordNotes`.
2. `src/data/roleCatalog.ts` — Single source of truth for Role Metadata (`ROLE_CATALOG`, `getRoleMeta`), 31 Presets (`ROLE_PRESETS`, `getPresetsForRole`, `getPresetById`, `getDefaultPresetForRole`), Starters (`buildStarterFrame`), `applyPresetToFrame`, `changeFrameRole`, and 6 Macros per non-custom role (`ROLE_MACROS`, `getMacrosForRole`).
3. `src/engine/compiler.ts` — Pass `frame.pitchInput === 'none'` as `isDrum` in `compileFrameMiniNotation` so sampler `variant` indices compile as `amen`, `amen:1`, etc.
4. `src/types/strudel.d.ts` & `src/engine/strudelRuntime.ts` — Type `soundMap` export, export `BUILT_IN_SYNTH_SOUNDS` and `isBuiltInSynthSound`, and add `strudelRuntime.isSoundAvailable(sound, bank?)`.
5. `src/state/projectReducer.ts` — Delegate `createFrameForRole` to `buildStarterFrame`; add `APPLY_PRESET` and `CHANGE_FRAME_ROLE` actions.
6. `src/storage/projectSchema.ts` — Verify §6.3 v2→v3 role mapping (`percussion`, `sampler`, `texture`, `pad`, `arp`, `bass`) while preserving all existing behavior.
7. `src/data/__tests__/roleCatalog.test.ts` — Unit tests covering roles, presets, starters, compilation, preset/role transitions, macros, and v2→v3 migration role mapping.

## Verification
Run `npm test` and `npm run build` and confirm all tests pass and TypeScript + Vite build succeed cleanly.
