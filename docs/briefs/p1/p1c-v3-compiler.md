# Brief P1c: v3 Compiler & Output-Stage Master Gain

## Spec Excerpt (OVERHAUL.md §2 D5–D7, D11, D14–D15, §4 G13, §5)
- **Drums (`D14`):** `stack(lane1chain, lane2chain, …)` — each non-muted lane gets frame params + its overrides (`bank`, `gain`, `tune` → `.speed`). Single audible lane compiles directly without unnecessary `stack()`.
- **Melodic (`D15`, §5):** tokens in order; `length > 1` ⇒ `value@length` weights; multi-note (`notes.length > 1`) ⇒ `[c3,e3,g3]`; empty/inactive ⇒ `~`.
- **Degrees vs Notes vs Free (`D5`, `D6`, §5):** `pitchInput === 'degrees'` ⇒ `n(...).scale(...)` using `resolveEffectiveKey(frame.key, project.key)`; `pitchInput === 'notes'` or `'chords'` ⇒ `note(...)`; `key.mode === 'free'` ⇒ **never emit `.scale`**.
- **Pending cells (`D11`, §5):** `pendingUntilCycle` cells compile as rests `~` while `opts?.currentCycle !== undefined && opts.currentCycle < cell.pendingUntilCycle` (compiler stays pure).
- **Multi-bar loops (`D7`, §5):** `loopBars > 1` ⇒ emit `.slow(loopBars)` before user `fast`/`slow`/combinator transforms (documented in comment + test).
- **Master Volume (G13 Option 1, user-approved):** Apply `project.masterGain` at the audio output stage (`masterTrim` in `src/engine/strudelRuntime.ts`), NOT multiplied into per-frame/per-lane `.gain(...)` in the compiler!

## Files to Touch
- Create `src/engine/compilerV3.ts`
- Edit `src/engine/strudelRuntime.ts`
- Create `src/engine/__tests__/compilerV3.test.ts`

**Do NOT modify any other files and do NOT run `git commit`.**

## Exact Design

### 1. `src/engine/compilerV3.ts`
Read `src/types/studio.ts`, `src/engine/frameHelpers.ts`, `src/engine/compiler.ts`, and `src/engine/musicTheory.ts`.
Export:
- `export interface CompileOptions { currentCycle?: number; }`
- `export function compileCellAtom(raw: string, pitchInput: PitchInputMode, octave?: number): string`
  - Cleans `raw` (`safeStr`). If `!clean || clean === '~'`, returns `'~'`.
  - If `pitchInput === 'chords'` and `!/^[a-g][#b]?-?[0-8]$/.test(clean)`, returns `expandChordSymbol(clean, octave)`.
  - Otherwise returns `clean`.
- `export function compileCellsMini(cells: Cell[], pitchInput: PitchInputMode, octave = 3, isDrum = false, opts?: CompileOptions): string`
  - If `cells.length === 0`, return `'~'`.
  - Loop `let i = 0; while (i < cells.length)`:
    - `cell = cells[i]`.
    - `isPending = opts?.currentCycle !== undefined && cell.pendingUntilCycle !== undefined && opts.currentCycle < cell.pendingUntilCycle`.
    - If `!cell.active || isPending || cell.notes.length === 0`: push `'~'`, `i += 1`, continue.
    - Format base token:
      - If `cell.altValues && cell.altValues.length > 1`: `<${cell.altValues.map(a => compileCellAtom(a, pitchInput, octave)).join(' ')}>`.
      - Else if `cell.notes.length > 1`: `[${cell.notes.map(n => compileCellAtom(n, pitchInput, octave)).filter(n => n !== '~').join(',')}]` (if empty after filter, `'~'`).
      - Else: `compileCellAtom(cell.notes[0], pitchInput, octave)`.
    - If base token === `'~'`, push `'~'`, `i += 1`, continue.
    - Apply variant (when `isDrum && typeof cell.variant === 'number' && cell.variant > 0 && !token.includes(':')`): `${token}:${Math.round(cell.variant)}`.
    - Apply length weight: `len = Math.max(1, Math.round(cell.length || 1))`. If `len > 1`, append `@${len}` to `token`.
    - Apply subdiv (`> 1`, max 8): `*${subdiv}`.
    - Apply prob (`> 0 && < 0.99`): `?${fmt(prob, 2)}`.
    - Push `token`.
    - Advance `i`: start `consume = 1`; while `consume < len && i + consume < cells.length`, inspect `next = cells[i + consume]`: if `(!next.active || next.notes.length === 0 || (next.notes.length === 1 && next.notes[0] === '~')) && Math.max(1, Math.round(next.length || 1)) === 1`, increment `consume`; else break. Then `i += consume`.
  - If every token in output is `'~'`, return `'~'`, else `tokens.join(' ')`.
- `export function compileLaneV3(lane: Lane, frame: V3Frame, project: V3StudioProject, opts?: CompileOptions): string | null`
  - If `lane.mute`, return `null`.
  - Normalize lane cells: if an active cell has empty `notes`, substitute `[lane.sound]`? Wait: only if it wasn't intentionally empty — actually in a `Lane`, empty rest cells have `active: false, notes: []` and active hit cells have `notes: [lane.sound]`. Just pass `lane.cells` directly to `compileCellsMini(lane.cells, 'none', frame.octave, true, opts)`!
  - If `mini === '~'`, return `null`.
  - Build chain starting with `s("${mini}")`, effective bank (`lane.bank !== undefined ? lane.bank : (frame.source.bank ?? frame.params.bank)`), frame synth/filter/drive/space params, **lane overrides**:
    - `laneTune = lane.tune ?? 1`; `effSpeed = p.speed * laneTune` → emit `.speed(...)` when modulated or `Math.abs(effSpeed - 1) > 0.01`.
    - `laneGain = lane.gain ?? 1`; `effGain = Math.max(0, Math.min(1.5, p.gain * laneGain))` → emit `.gain(...)` when modulated or `Math.abs(effGain - 0.8) > 0.02` (**NO `project.masterGain`!**).
    - `.orbit(...)`, then `// Multi-bar loop scaling (.slow(loopBars)) runs before user .fast/.slow transforms` + `.slow(project.loopBars)` if `project.loopBars > 1`, then frame `transforms` (excluding `.off` on drums).
- `export function compileFrameV3(frame: V3Frame, project: V3StudioProject, opts?: CompileOptions): string | null`
  - `custom` role: return `frame.customCode.trim() || null`.
  - Lane roles (`isLaneRole(frame.role)`):
    - If `frame.useRawMini && frame.rawMini.trim()` OR `frame.transforms.euclid?.enabled`: compile ONCE at frame level with `s("${mini}")` + frame bank + frame params + `loopBars` + transforms (so Euclidean/rawMini does not duplicate across lanes!).
    - Else compile all `frame.lanes ?? []` via `compileLaneV3`, filter non-null. If 0 → `null`, if 1 → `audible[0]`, if ≥2 → `stack(\n    ${audible.join(',\n    ')}\n  )`.
  - Non-lane roles (`bass`, `lead`, `chords`, `pad`, `arp`, `sampler`, `texture`):
    - Determine `mini`: `useRawMini` -> `safeStr(rawMini)`, else `euclid.enabled` -> euclid mini, else `compileCellsMini(frame.cells ?? [], frame.pitchInput, frame.octave, false, opts)`.
    - If `!mini || mini === '~'` return `null`.
    - Root expression:
      - `degrees`: `n("${mini}")`, plus `.scale("${safeStr(effKey.root)}${oct}:${safeStr(effKey.scale)}")` ONLY when `effKey = resolveEffectiveKey(frame.key, project.key)` is non-null, plus `.s("${sound}")`.
      - `notes` or `chords`: `note("${mini}")` + `.s("${sound}")`.
      - `none`: `s("${mini}")` + optional `.bank(...)`.
    - Emit shared params (using unscaled `p.gain` — **NO `project.masterGain`!**), `.orbit(...)`, then `.slow(project.loopBars)` if `project.loopBars > 1` (before user `fast`/`slow`/combinators), then user `transforms`.
- `export function compileProjectV3(project: V3StudioProject, opts?: CompileOptions): string`
  - Respects `customCodeOverride`, `bpm / 4` CPM (`10..90`), `solo`/`muted`, single-frame vs `stack(...)`, empty `silence`.

### 2. `src/engine/strudelRuntime.ts` (G13 Option 1)
- Add `private masterTrimNode: GainNode | null = null;` and `private masterGain = 0.9;`.
- In `installMasterTap(ctx)`: set `this.masterTrimNode = masterTrim;` and `masterTrim.gain.value = 0.58 * this.masterGain;`.
- Add `public setMasterGain(gain: number): void`:
  - Clamps `Number.isFinite(gain) ? Math.max(0, Math.min(1.5, gain)) : 0.9` into `this.masterGain`.
  - If `this.masterTrimNode`: if `this.audioCtx && this.audioCtx.state === 'running'`, call `this.masterTrimNode.gain.setTargetAtTime(0.58 * this.masterGain, this.audioCtx.currentTime, 0.015)`, else set `this.masterTrimNode.gain.value = 0.58 * this.masterGain`.
- Add `public getMasterGain(): number { return this.masterGain; }`.
- Clear `this.masterTrimNode = null;` when recovering from closed `AudioContext`.

### 3. Tests (`src/engine/__tests__/compilerV3.test.ts`)
Cover every rule above: multi-lane drums + mute/gain/tune/bank + single-lane + euclid, multi-note stacks `[c3,e3,g3]`, `length > 1` (`@len` with 16-step rest-consuming grid AND compact array), per-frame key (`follow`, `custom`, `free` never emitting `.scale`), `pendingUntilCycle`, `loopBars > 1` `.slow(loopBars)` order, G13 Option 1 (`masterGain` does not alter compiled `.gain`, `strudelRuntime.setMasterGain` clamps `0..1.5`).
Run `npm test` and `npm run build`, both must exit 0.
