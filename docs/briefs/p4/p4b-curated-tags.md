# Brief: Task P4b — Curated Sound Tag Table (~80 Entries)

## Goal
Create `src/data/soundTags.ts` with curated role tags (`bestRoles`, `compatibleRoles`, optional `label`, `description`, `tags`) for ~80 high-value sounds verified in Spike S4 (`docs/spikes/s4-soundmap-dump.json`), plus unit tests in `src/data/__tests__/soundTags.test.ts`.

## Exact Files to Touch
1. `src/data/soundTags.ts` (new):
   - Export `CuratedTagEntry`:
     ```ts
     export interface CuratedTagEntry {
       label?: string;
       description?: string;
       bestRoles: Role[];
       compatibleRoles?: Role[];
       tags?: string[];
     }
     ```
   - Export `CURATED_SOUND_TAGS: Record<string, CuratedTagEntry>` with ~80 entries (75–95 entries).
   - Use key conventions:
     - Kits: `'kit:rolandtr909'`, `'kit:rolandtr808'`, `'kit:rolandtr707'`, `'kit:rolandtr606'`, `'kit:linndrum'`, `'kit:akailinn'`, `'kit:emusp12'`, `'kit:bossdr110'`, `'kit:oberheimdmx'`, plus top kits from S4 such as `'kit:akaimpc60'`, `'kit:mpc1000'`, `'kit:alesishr16'`, `'kit:alesissr16'`, `'kit:casiorz1'`, `'kit:casiosk1'`, `'kit:emudrumulator'`, `'kit:korgm1'`, `'kit:korgkr55'`, `'kit:linn9000'`, `'kit:linnlm1'`, `'kit:rolandcompurhythm78'`, `'kit:rolandmc303'`, `'kit:rolandr8'`, `'kit:sequentialcircuitsdrumtracks'`, `'kit:simmonssds5'`, `'kit:yamaharx5'`, `'kit:yamahary30'`.
     - Drum hits: `'hit:bd'`, `'hit:sd'`, `'hit:cp'`, `'hit:hh'`, `'hit:oh'`, `'hit:rim'`, `'hit:lt'`, `'hit:mt'`, `'hit:ht'`, `'hit:cb'`, `'hit:rd'`, `'hit:cr'`, `'hit:perc'`, `'hit:misc'`.
     - Built-in synths & noises: `'supersaw'`, `'sawtooth'`, `'square'`, `'triangle'`, `'sine'`, `'pulse'`, `'goabd'`, `'sbd'`, `'bytebeat'`, `'zzfx'`, `'white'`, `'pink'`, `'brown'`, `'crackle'`, `'z_sine'`, `'z_sawtooth'`, `'z_triangle'`, `'z_square'`, `'z_tan'`, `'z_noise'`.
     - Live samples from S4: `'piano'`, `'casio'`, `'east'`, `'jazz'`, `'metal'`, `'space'`, `'wind'`, `'crow'`, `'insect'`, `'numbers'`, plus EmuSP12 unprefixed `'bd'`, `'sd'`, `'cp'`, `'hh'`, `'oh'`, `'rim'`, `'lt'`, `'mt'`, `'ht'`, `'cb'`, `'rd'`, `'cr'`, `'perc'`, `'misc'`, and fallback entries for classic Dirt-Samples (`'bass'`, `'bass3'`, `'moog'`, `'jvbass'`, `'jungbass'`, `'stab'`, `'rave'`, `'pluck'`, `'arpy'`, `'amen'`, `'breaks125'`, `'tabla'`, `'hand'`, `'glitch'`).
   - Valid `Role` values (from `src/types/studio.ts`): `'drums' | 'percussion' | 'bass' | 'lead' | 'chords' | 'pad' | 'arp' | 'sampler' | 'texture' | 'custom'`.
2. `src/data/__tests__/soundTags.test.ts` (new):
   - Assert entry count is between 75 and 100.
   - Assert every key is lowercase, every `bestRoles` array is non-empty, and all `bestRoles` / `compatibleRoles` values are valid `Role` IDs.

Do not touch any other files.
