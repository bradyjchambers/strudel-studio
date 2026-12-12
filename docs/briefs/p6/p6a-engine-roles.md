# Brief: Task P6a — Engine-Backed Arp, Sampler/Breaks & Texture/FX Model, Compiler, Schema & Catalog

## Goal
Add dedicated engine-backed models, compilation rules (following locked Spike S6 & S7 semantics in `docs/spikes/s6-s7-arp-sampler.md`), schema sanitization, undo coalescing, starters, presets, and macros for **Arp**, **Sampler / Breaks**, and **Texture / FX** (`OVERHAUL.md` §6.1–§6.5, §9 P6).

## Exact Files to Edit
1. `src/types/studio.ts`:
   - Export `ArpMode = 'up' | 'down' | 'updown' | 'downup' | 'converge' | 'diverge' | 'random'`.
   - Export `ArpConfig = { enabled: boolean; mode: ArpMode; rate: number; octaves: 1 | 2 | 3; gate: number }`.
   - Export `SamplerMode = 'slice' | 'splice' | 'chop'`.
   - Export `SamplerConfig = { mode: SamplerMode; sliceCount: number; loopAt: LoopBars | null; fit: boolean }`.
   - Export `TextureFilterMode = 'lpf' | 'hpf' | 'bpf'` and `TextureConfig = { filterMode: TextureFilterMode; movementCycles: number }`.
   - Add optional `arp?: ArpConfig`, `sampler?: SamplerConfig`, `texture?: TextureConfig` on `Frame`.
2. `src/storage/projectSchema.ts`:
   - Sanitize & preserve `frame.arp`, `frame.sampler`, `frame.texture` in `sanitizeFrame()` so saved/imported v3 projects preserve them cleanly.
3. `src/state/projectReducer.ts`:
   - In `deriveCoalesceKey`, detect changes to `frame.arp`, `frame.sampler`, `frame.texture` (and `params.mods`) so knob drags coalesce into 1 undo step.
4. `src/engine/compiler.ts`:
   - **Follow `docs/spikes/s6-s7-arp-sampler.md` chain ordering:**
     - **Arp:** When `(frame.role === 'arp' && frame.arp?.enabled !== false) || frame.arp?.enabled === true` (and `!frame.useRawMini && !tf.euclid?.enabled`):
       - Defaults if `frame.arp` omitted: `{ enabled: true, mode: 'up', rate: 1, octaves: 1, gate: 1 }`.
       - Expand chord note stacks across `arp.octaves` (`1 | 2 | 3`) when `pitchInput === 'chords'` (adding +12/+24 semitone transposed notes per chord stack so `.arp()` sweeps across `octaves`).
       - Compute per-bar hits: `Math.max(1, Math.round(getEffectiveStepsPerBar(frame, project.grid) * arp.rate))`.
       - Build `.arp("...")` index mini string from `arp.mode` (`up`, `down`, `updown`, `downup`, `converge`, `diverge`, `random` using `"[0|1|2|3]*N"` scaled to stack length or `0..octaves*4-1`).
       - Emit `.slow(project.loopBars)` (if `> 1`) **BEFORE** `.arp("...")`!
       - If `Math.abs(arp.gate - 1) > 0.02`, emit `.clip(${fmt(arp.gate, 2)})` (avoiding duplicate `.clip()` if already at `arp.gate`).
     - **Sampler (`frame.role === 'sampler'` and `!frame.useRawMini && !tf.euclid?.enabled`):**
       - Defaults if `frame.sampler` omitted: `{ mode: 'slice', sliceCount: 8, loopAt: null, fit: false }`.
       - Export `compileSamplerSliceMini(frame, opts)`: active cells emit slice index `0 .. sliceCount - 1` (reading numeric `'0'..'31'`, trailing `:N`, or `cell.variant ?? 0`), respecting `@length`, `subdiv`, `probability`, `altValues`, and `pendingUntilCycle`.
       - Emit per Spike S7:
         - `mode === 'slice'`: `s("${sound}")` (+ `.bank(...)` if set) + `.slice(${sliceCount}, "${sliceMini}")` -> `.slow(loopBars)` (if `loopBars > 1 && !loopAt`) -> `.fit()` (if `fit`) or `.loopAt(${loopAt})` (if `loopAt`).
         - `mode === 'splice'`: `s("${sound}")` (+ `.bank(...)` if set) + `.splice(${sliceCount}, ${loopBars > 1 ? `"${sliceMini}".slow(${loopBars})` : `"${sliceMini}"`})` (no extra `.slow(loopBars)`).
         - `mode === 'chop'`: `s("${chopMini}")` (+ `.bank(...)` if set) + `.chop(${sliceCount})` -> `.loopAt(${loopAt})` (if `loopAt`) else `.slow(loopBars)` (if `loopBars > 1`).
       - Omit `.speed(...)` when `splice`, `fit`, or `loopAt` is active (per Spike S7).
   - **CRITICAL:** Keep all 15 `src/engine/__tests__/factoryGoldens.test.ts` snapshots 100% unchanged!
5. `src/data/roleCatalog.ts`:
   - Extend `RolePreset` with optional `arp?: Partial<ArpConfig>`, `sampler?: Partial<SamplerConfig>`, `texture?: Partial<TextureConfig>` and wire them into `buildStarterFrame` and `applyPresetToFrame` (while preserving all 31 preset IDs/names/sounds).
   - Update `buildStarterFrame('arp')` (§6.2): **One chord, length `targetCount` (whole bar)**, `pitchInput: 'chords'`, `arp: { enabled: true, mode: 'up', rate: 1, octaves: 1, gate: 1 }`.
   - Update `buildStarterFrame('sampler')`: `8` slices `'0'..'7'` (length 2 on 16-step bar), `sampler: { mode: 'slice', sliceCount: 8, loopAt: null, fit: false }`.
   - Update `buildStarterFrame('texture')`: whole-bar noise hit + `texture: { filterMode: 'lpf', movementCycles: 4 }`.
   - Update `ROLE_MACROS`:
     - `arp[0]` (`Rate`): drives `frame.arp.rate` (`0.5..4`, step `0.5`, `.arp()`).
     - `sampler[1]` (`Chop`): drives `frame.sampler.sliceCount` (`2..32`, step `1`, `.slice()/.chop()`, formatted `${Math.round(v)} sl`).
     - `texture[1]` (`Movement`): drives active `frame.texture?.filterMode ?? (frame.params.mods.hpf?.enabled ? 'hpf' : 'lpf')` LFO depth, preserving `movementCycles` and wave (`'saw'` for HPF, `'sine'` for LPF).
6. Tests:
   - Update `src/data/__tests__/roleCatalog.test.ts` for new P6 `arp`, `sampler`, `texture` starters/macros.
   - Add thorough P6 tests in `src/engine/__tests__/compiler.test.ts` covering all 7 `ArpMode`s, multi-octave arp, multi-bar `.slow(loopBars)` before `.arp()`, `.slice` / `.splice` / `.chop` / `.loopAt` / `.fit`, legacy `variant` cell compatibility, and Texture sweep.

Run `npm test` and `npm run build` before finishing and report exact results.
