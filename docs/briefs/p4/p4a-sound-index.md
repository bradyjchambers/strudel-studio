# Brief: Task P4a — Live Sound Index Service & Runtime Pack Events

## Goal
Build the live `soundIndex` service (`src/engine/soundIndex.ts`), wire incremental sample-pack loading & preloading in `src/engine/strudelRuntime.ts`, and cover all §6.6 tagging, G11 validation, and G14 live-update rules with unit tests.

## Relevant Spec Excerpts (OVERHAUL.md §6.6, §7.3, G11, G14 & Spike S4)
- **§6.6 Auto-tagging rules:**
  - Synth oscillators (`sine`, `triangle`, `sawtooth`, `square`, `supersaw`, `pulse`, `z_sine`, `z_sawtooth`, `z_triangle`, `z_square`, `z_tan`, `sbd`, `bytebeat`, `zzfx`) -> Best fit (`★`) for `bass`, `lead`, `chords`, `pad`, `arp`; Compatible (`○`) elsewhere.
  - Noise (`white`, `pink`, `brown`, `crackle`, `z_noise`) -> `★` for `texture`; `○` for `drums`, `percussion`.
  - Drum-machine entries named `<Bank>_<hit>` -> bank kit entry (`kits` section) `★` for `drums` (and kits with `808`, `707`, `DMX`, `CR78`, `Compurhythm`, `Percusyn` also `★` for `percussion`); hits (`bd`, `sd`, `cp`, `hh`, `oh`, `rd`, `cr`) -> `★` `drums`; hits (`lt`, `mt`, `ht`, `cb`, `rim`, `perc`, `shaker`, `tabla`, `hand`, `conga`, `bongo`, `clave`, `tamb`, `cabasa`, `maraca`, `agogo`, `east`, `misc`) -> `★` `percussion` too (and `drums`).
  - Name keywords: `bass|sub|moog|jvbass` -> `bass`; `pad|string|choir|warm` -> `pad`; `stab|piano|organ|rhodes|keys|rave` -> `chords`; `pluck|lead|arp|bell|casio` -> `lead`, `arp`; `break|amen|loop|vox|vocal` -> `sampler`; `kick|snare|hat|clap` -> `drums`; `perc|tabla|shaker|tom|rim|cowbell|hand|metal|jazz|east|crow|insect` -> `percussion`; `fx|noise|wind|space|glitch|riser|sweep|crackle|numbers` -> `texture`.
  - Curated overrides (`CURATED_SOUND_TAGS` from `src/data/soundTags.ts`) take precedence over auto rules when present.
  - Unknown sounds -> Uncategorized (`bestRoles: []`, appears under `Other`, still usable everywhere).
- **Tier logic:** `getSoundTierForRole(item, role)` returns `'best' | 'compatible' | 'other'`. Changing the selected frame's role recomputes tiers live.
- **Spike S4 facts:** `soundMap.get()` keys are lowercased (e.g. `rolandtr909_bd`). `samples(url)` is safe to call without `AudioContext`. Soundfonts/wavetables are NOT bundled in `@strudel/web@^1.4.0`, so `SoundSection` is `'kits' | 'hits' | 'synths' | 'samples' | 'noise'`.
- **G11:** When `sampleStatus === 'ready'` and `rawSoundMap` has keys, only include external sample/kit/hit items that exist in `rawSoundMap` (never show dead entries). When `'idle'` or `'loading'`, seed with built-in synths/noises + `DRUM_BANKS` + `DRUM_HITS` + `DIRT_SAMPLES`. When `'offline-synths-only'`, include built-in synths/noises and mark/exclude unavailable external samples.

## Exact Files to Touch
1. `src/engine/strudelRuntime.ts`:
   - Add `loadedPackCount: number`, `totalPackCount: number` (4), `soundMapVersion: number` to `RuntimeStatus`.
   - Track the 4 manifest promises individually so `loadedPackCount` and `soundMapVersion` increment and `this.emit()` fires as each pack settles.
   - Add `preloadSampleManifests(): Promise<void>` (idempotent, shared with `prebake` so manifests are only fetched once) that calls `samples(url)` for the 4 manifests without requiring `AudioContext`. Call `preloadSampleManifests()` inside `prebake` as well.
   - Export `getLiveSoundMapSnapshot(): Record<string, unknown>` returning `soundMap?.get?.() ?? {}` safely.
   - Keep `BUILT_IN_SYNTH_SOUNDS` compatible (can add `pulse`, `goabd` or keep existing + read `type === 'synth'` from `rawSoundMap`).
2. `src/engine/soundIndex.ts` (new):
   - Export `SoundSection`, `SoundTier`, `IndexedSound`, `SoundIndex`, `buildSoundIndex`, `getSoundTierForRole`, `getBestFitRoleForSound`, `isFrameSourceOffRole`, `filterAndGroupSounds`.
   - Note: `isFrameSourceOffRole(frame, index)`: returns `false` for `custom` role or if no sound/bank is found; otherwise checks if the frame's primary source (`bank` for lane roles if set, else `source.sound`) has tier `'other'` for `frame.role`.
3. `src/engine/__tests__/soundIndex.test.ts` (new):
   - Comprehensive unit tests with realistic lowercased `soundMap` fixtures.

Do not touch any other files (P4b will create `src/data/soundTags.ts`; P4a can accept an optional `curatedTags` map defaulting to `{}` or import `CURATED_SOUND_TAGS` once P4b lands).
