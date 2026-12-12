# Strudel Studio — Overhaul Spec (v2, orchestrator-ready)

> **Audience:** the orchestrator agent that will implement this. **Owner:** the user (non-coder, product driver).
> **Rule of the document:** every UX/CX/UI decision an implementer would otherwise have to make is made here. If something is _not_ covered, see §0.3 — stop and ask; do not improvise product decisions.
> Status of this doc: design locked for P0–P5; P6–P7 outlined. Changes go in the Evolution Log (§12).

---

## 0. How the orchestrator must work

### 0.1 Working agreements

1. **One phase = one git branch** (`overhaul/p0-foundations`, …). Merge to `main` only after the phase's **User Gate** (§9) is approved by the user.
2. **Never regress.** Before any change, snapshot `compileProject()` output for every factory project into golden test files (P0). Those goldens must keep passing unless a phase explicitly says an output changes.
3. **Every phase ends green:** `npm run build` (runs `tsc --noEmit` + vite) and `npm test` pass. Add tests for every new engine/compiler/migration function. UI is verified via the user-gate checklists, which must be provided to the user in plain English (no code terms) as a click-through script.
4. **Commit small, with clear messages.** Update this doc's Evolution Log at the end of each phase (what changed, what was learned, what deviated and why).
5. **The user cannot review code.** Report in product language: "what you can now do / what to click / what you should hear."
6. **Prefer deleting the old thing to supporting both.** No dual code paths for the old and new model once migration exists.
7. **Do not use real trademarks as UI copy.** Hardware bank names (TR-909 etc.) are fine as they are data identifiers; avoid copying another DAW's branding/trade dress.

### 0.2 Hard technical facts (verified from source — don't re-derive)

- Stack: React 18 + TypeScript + Vite + Vitest, `@strudel/web ^1.4.0`, `lucide-react`. No state library, no router, no CSS framework (one `studio.css`, 34 KB).
- `App.tsx` (638 lines) holds all state in `useState`; there is no reducer, no undo/redo.
- Persistence: `localStorage['strudel_studio_project_v2']`, parsed with `JSON.parse` and **no validation or version field**.
- Runtime (`engine/strudelRuntime.ts`): `initStrudel({latency: 0.2})`, `AudioContext({latencyHint:'playback'})`, master trim 0.58 + compressor limiter + analyser + MediaRecorder tap. Live edits re-`evaluate()` the whole compiled stack, throttled 50 ms. `audition()` calls `superdough()` directly (bypasses the pattern). `getCycleNow()` reads `repl.scheduler.now()`.
- Time model: `setcpm(bpm/4)` ⇒ **1 cycle = 1 bar of 4/4**. A frame's steps divide one cycle equally. Cap of 32 steps per track is hard-coded.
- Samples load async at runtime from `raw.githubusercontent.com/felixroos/dough-samples` (4 manifests). Offline ⇒ synths only.
- Compiler (`engine/compiler.ts`) is a pure function `compileProject(project) → string`; it is the single source of truth for audio. Keep it pure and unit-tested.

### 0.3 Escalate to the user (do NOT decide yourself)

- Anything that changes the vocabulary in §3 or the role list in §6.
- Any new top-level screen/panel, or removing an existing feature.
- Sound-design judgement ("does this preset sound good") → run the **Listening Gate** (§9, P3).
- Any dependency addition >50 KB gzip, or any network service/backend.
- If a Spike (§10) fails _and_ its listed fallback is not acceptable.

---

## 1. Product vision & principles

**Strudel Studio is a role-first beat & melody workstation for people who think in tracks, not code.** A user should be able to make a convincing 8-bar loop in minutes without knowing Strudel exists, then go as deep as the engine allows. Live Strudel code stays visible for learning and escape.

Principles (use these to break ties):

1. **Role is the anchor.** Users think "I need a bass", not `note().s("sawtooth").lpf()`. Frame roles are the primary entry point; engine words are secondary and always inspectable.
2. **Soft guardrails, never walls.** Roles _guide_ (defaults, recommended sounds, featured controls) but never _block_. Any sound on any frame.
3. **Hear it immediately.** Every action that selects a sound/note/preset makes noise right away (audition) and, if the loop is playing, in context.
4. **Non-destructive by default.** Recording and trial never overwrite without an easy undo (global Undo/Redo is mandatory).
5. **Global things are defaults, not locks.** Project key/bpm are _references_ frames may follow or override.
6. **Depth on demand.** Turnkey surface (6 macro knobs) on top; every Strudel-supported parameter one click below; raw code one click beyond.

---

## 2. Locked decisions

| ID  | Decision                                                                                                                                                                                                                                                                                                               | Notes / rationale                                                           |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| D1  | **"Scene" = the live play space (centre of the screen): all frames currently sounding.** The old "Scene Launcher" (snapshots 1–6) is renamed **Snapshots** everywhere (UI, code identifiers `SceneSnapshot→Snapshot`, README, help).                                                                                   | Resolves vocabulary collision. Keys 1–6 still launch Snapshots.             |
| D2  | **Frame** = one instrument lane in the Scene (was "Track"). Rename in UI and code (`Track→Frame`).                                                                                                                                                                                                                     |                                                                             |
| D3  | **Frame type = Role** (§6). 9 roles + Custom. Role sets _defaults, input surface, featured macros, library recommendations_. Role can be **changed later** (re-applies defaults only if user confirms).                                                                                                                | User-approved.                                                              |
| D4  | **Roles never lock sound.** Any sound can be dropped on any frame. Off-role sound shows a small neutral "off-role" tag, no warning/blocking. Current code that auto-switches mode when a sound is applied (`handleApplyBank/Synth`) is **removed**.                                                                    |                                                                             |
| D5  | **Key is per-frame, with project key as the default reference.** Each melodic frame has `key: Follow Project (default) \| Custom (root+scale) \| Free (no scale)`. Changing project key only affects frames set to Follow. **There is no global key lock.** Piano/keys _highlight_ in-key notes; never prevent others. | User: a locked key "would deject serious users".                            |
| D6  | **Pitch input is a per-frame toggle: Notes \| Degrees** (replaces separate Note Synth / Scale Synth). Chord-type roles use Chord input.                                                                                                                                                                                | Merges two overlapping modes. Degrees honour the frame's key.               |
| D7  | **Loop length is a global top-bar setting: 1, 2, 4, or 8 bars (default 1).** Grid resolution is global: 1/4, 1/8, 1/16, 1/8T, 1/16T (default 1/16). Steps per frame = bars × steps-per-bar. A frame may override its own steps-per-bar to create polyrhythm (kept from v1).                                            | Raise the 32-step hard cap to 256.                                          |
| D8  | **Recording default is "Fill Rests"** (writes only into empty steps; never overwrites). Alternates: **Overdub** (adds to existing), **Replace** (overwrites steps the user touches). Every take is one undoable unit. Count-in default **Off**.                                                                        | User: overdub-by-default isn't right; wants trial-and-error filling blanks. |
| D9  | **Trial ("Try-it")** is a first-class feature: select an empty slot, loop keeps playing, user flicks through candidates which sound _in context_, then commit or cancel (§7.7).                                                                                                                                        | Cheap: reuses live re-eval pipeline.                                        |
| D10 | **Input is abstracted:** computer keyboard and Web MIDI both emit the same `NoteEvent`s. MIDI is in scope for the first Perform Mode release.                                                                                                                                                                          | Chromium-only; feature-detect.                                              |
| D11 | **Instant sound + deferred pattern.** A played key sounds immediately via audition; the recorded step is written to the model immediately but is _held out of the compiled pattern until the next cycle boundary_ (`pendingUntilCycle`), preventing double-triggering/flams.                                           | Fallback in §10 S1.                                                         |
| D12 | **Global Undo/Redo** (Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, 100 steps) covers every project mutation. Knob drags coalesce into one undo step per gesture.                                                                                                                                                                      | Mandatory before Perform Mode.                                              |
| D13 | **Layout is 4 regions** (§7.1): Explorer (left), Scene (centre), Sound Designer (bottom, full centre width), Code (right). Top bar stays.                                                                                                                                                                              |                                                                             |
| D14 | **Drum frames are lanes**, like a drum rack: each lane = one hit sound + optional per-lane overrides (bank, gain, tune, mute). Compiles to a `stack()` of lane patterns.                                                                                                                                               | Enables simultaneous hits & beat-pad play.                                  |
| D15 | **Melodic steps support stacks (multi-note) and length (ties).**                                                                                                                                                                                                                                                       | Enables piano chords & held notes.                                          |
| D16 | **Library flagging is 3-tier, soft:** ★ Best fit (tagged for this role) · ○ Compatible (right source type) · dimmed "Other". A "Show all" toggle is always one click.                                                                                                                                                  |                                                                             |
| D17 | **Add Frame = instant create** (role picker → frame appears with a default preset, selected, audible). No multi-step wizard.                                                                                                                                                                                           |                                                                             |
| D18 | **Dark theme built on the user's 5-colour palette** (§7B); no off-palette hues; derived neutrals only.                                                                                                                                                                                                                 | User-confirmed.                                                             |
| D19 | **Theme is token-driven and user-editable via Style Lab** (§7B.4, §7B.6); hard-coded colours in components are forbidden.                                                                                                                                                                                              | Easy iteration after rebuild.                                               |
| D20 | Bottom panel = **Sound Designer**; pad/step strip = **Step Editor** (kept, §7.9).                                                                                                                                                                                                                                      | User-confirmed.                                                             |

---

## 3. Vocabulary (use exactly these words in UI and code)

| Term               | Meaning                                                                                                                                                | Replaces                                            |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------- |
| **Scene**          | The live play space: all frames currently sounding (centre of screen).                                                                                 | (new meaning)                                       |
| **Snapshot**       | A saved full arrangement the user can recall (keys 1–6).                                                                                               | old "Scene"                                         |
| **Frame**          | One role-based instrument lane in the Scene.                                                                                                           | "Track"                                             |
| **Role**           | A frame's type (Drums, Bass, …).                                                                                                                       | "TrackMode"                                         |
| **Lane**           | A single hit row inside a Drums/Percussion frame.                                                                                                      | (new)                                               |
| **Step / Cell**    | One grid slot in a frame.                                                                                                                              | StepItem                                            |
| **Preset**         | A named starting sound for a role (source + params).                                                                                                   | (new)                                               |
| **Step Editor**    | Strip under the Scene: pads/stamp modes + edit the selected step (variant, ratchet, probability, alternation). User's screenshot calls it "Inspector". | "PerformancePadStrip" / "Step Inspector"            |
| **Playground**     | The user's informal word for the Scene (centre). Use **Scene** in UI.                                                                                  |                                                     |
| **Macro**          | One of 6 featured knobs per role at the top of the Sound Designer.                                                                                     | (new)                                               |
| **Explorer**       | Left panel: browse all sound sources.                                                                                                                  | "SoundBrowser"                                      |
| **Sound Designer** | Bottom panel: every sound modifier of the _selected frame_ (macros + full tabs).                                                                       | "DeviceChainRack" ("all available sound modifiers") |
| **Perform Mode**   | Live-input takeover mode.                                                                                                                              | (new)                                               |
| **Take**           | One recorded pass, undoable as a unit.                                                                                                                 | (new)                                               |
| **Trial**          | Auditioning candidates in an empty slot, in context.                                                                                                   | (new)                                               |
| **Master**         | bpm, project key, master gain, limiter (top bar). Never lives in the Sound Designer.                                                                   |                                                     |

---

## 4. Audit: gaps in the current codebase (found by review, must be addressed)

| #   | Gap                                                                                                                                                                                                                                          | Impact                                                        | Resolved in                                                                                                                                 |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| G1  | `App.tsx` is a 638-line god component, all `useState`, mutations inlined everywhere                                                                                                                                                          | Perform Mode, undo, input scopes cannot be built safely on it | P0 (reducer + history)                                                                                                                      |
| G2  | No undo/redo                                                                                                                                                                                                                                 | Recording & trial are unsafe without it                       | P0                                                                                                                                          |
| G3  | No schema version or validation on localStorage/import (`parsed.tracks` truthy check only)                                                                                                                                                   | Model change in P1 would corrupt saved projects               | P0 (schemaVersion + migrate + validate)                                                                                                     |
| G4  | Tests: 9 total, compiler/theory only; no goldens on factory projects                                                                                                                                                                         | Regressions invisible                                         | P0                                                                                                                                          |
| G5  | `handleApplyBank`/`handleApplySynth` silently switch track mode                                                                                                                                                                              | Contradicts D4                                                | P1                                                                                                                                          |
| G6  | 32-step cap silently ignores input (`steps.length >= 32`)                                                                                                                                                                                    | Conflicts with D7                                             | P1                                                                                                                                          |
| G7  | Global key handler (Space, 1–6, Delete) has no concept of input scopes                                                                                                                                                                       | Collides with piano/pad keys                                  | P5 (Input scope manager)                                                                                                                    |
| G8  | `note`/`chord` modes ignore the project key; only `scale` uses it                                                                                                                                                                            | Violates D5                                                   | P1                                                                                                                                          |
| G9  | Drum track = one sequential lane; no simultaneous hits                                                                                                                                                                                       | Violates D14                                                  | P1                                                                                                                                          |
| G10 | `audition()` doesn't reflect LFO mods/transforms                                                                                                                                                                                             | "Tested sound" ≠ played sound                                 | S3 (§10), accepted limitation otherwise                                                                                                     |
| G11 | Hand-written sound catalog (186 lines); ids not validated against what actually loaded                                                                                                                                                       | Possible dead entries (e.g. README mentions `vox`)            | P4 (runtime validation)                                                                                                                     |
| G12 | Playhead/`cycleNow` is project-level; frames with different step counts have no per-frame playhead semantics for multi-bar loops                                                                                                             | Needed by D7                                                  | P2                                                                                                                                          |
| G13 | `masterGain` is multiplied into each track's gain at compile time; gain LFO ignores it                                                                                                                                                       | Master gain behaves inconsistently with LFO'd gain            | P1 (apply master gain at the output stage via master trim, not per-track code) — **escalate if this changes code text of existing goldens** |
| G14 | Samples load async; Explorer would show stale lists                                                                                                                                                                                          |                                                               | P4 (subscribe to load events)                                                                                                               |
| G15 | No keyboard-accessibility or screen-reader pass                                                                                                                                                                                              | Open-source/"access to many" goal                             | P7                                                                                                                                          |
| G16 | README markets as "commercial-grade/Ableton-inspired"                                                                                                                                                                                        | Positioning/trademark risk                                    | P7 (rewrite README)                                                                                                                         |
| G17 | **v2 spec omitted the current Pad Strip + Step Inspector** (stamp/replace/audition modes, per-step variant/ratchet/probability/alternation editing) seen in the user's screenshot                                                            | Would silently delete working features                        | §7.9 + P2/P5                                                                                                                                |
| G18 | v2 spec omitted the **Chords tab** of the browser (chord/progression stamping), the **Syntax Cheat Sheet**, **TAP tempo**, per-frame **MINI** text row, step-count buttons (−, +1, +4, ×2), per-frame VOL/PAN knobs, project preset dropdown | Same                                                          | §7.9                                                                                                                                        |
| G19 | All colours are hard-coded in one 34 KB `studio.css` (and role colours in `soundCatalog.ts`)                                                                                                                                                 | Re-theming and later iteration would be painful               | P0 (tokenise, no visual change) → §13                                                                                                       |
| G20 | The user's screenshot labels ("Playground", "Inspector") don't match my v2 names; the pad/step strip was called "Inspector" by the user                                                                                                      | Naming collision                                              | Resolved: bottom panel = **Sound Designer**; pad/step strip = **Step Editor** (§3, §7.9)                                                    |

---

## 5. Target data model (spec, not code)

Orchestrator designs exact TypeScript; these fields/semantics are required.

```
Project
  schemaVersion: 3
  name, bpm, masterGain
  key:        { root, scale }                 // the REFERENCE key
  loopBars:   1 | 2 | 4 | 8                   // D7
  grid:       '1/4'|'1/8'|'1/16'|'1/8T'|'1/16T'
  frames:     Frame[]
  snapshots:  Snapshot[]                      // max 6 (unchanged)
  activeSnapshotId, customCodeOverride
  input:      { latencyMs, recordMode:'fillRests'|'overdub'|'replace', countIn:boolean, midiDeviceId? }  // persisted app prefs, not exported in project file? -> prefs live in separate localStorage key

Frame
  id, name, color, role: RoleId | 'custom'
  muted, solo
  source:  { sound, bank? }                   // melodic/sampler; drums use lanes
  params:  (existing TrackParams, unchanged names)
  transforms: (existing)
  pitchInput: 'notes' | 'degrees' | 'chords' | 'none'
  key:     { mode:'follow'|'custom'|'free', root?, scale? }
  octave
  stepsPerBar?: number                        // polyrhythm override
  // content by input surface:
  lanes?:  Lane[]                             // Drums/Percussion
  cells?:  Cell[]                             // melodic / chord / arp / sampler (length = loopBars * stepsPerBar)
  presetId?, customCode (custom only)

Lane  { id, sound, bank?, cells: Cell[], gain?, tune?, mute? }    // tune compiles to .speed
Cell  { id, notes: string[] (empty = rest), length: number (>=1, in grid steps), active: boolean,
        variant?, subdiv?, probability?, altValues?, velocity?, pendingUntilCycle? }
```

Compiler requirements:

- Drums: `stack(lane1chain, lane2chain, …)` — each lane gets frame params + its overrides. Active (non-muted/solo) filtering as today.
- Melodic: tokens in order; `length>1` ⇒ `value@length` weights; multi-note ⇒ `[c3,e3,g3]`; empty ⇒ `~`.
- Degrees input ⇒ `n(...).scale(...)` using the frame's _effective_ key; Notes input ⇒ `note(...)`; Free key ⇒ never emit `.scale`.
- `pendingUntilCycle` cells compile as rests while `currentCycle < pendingUntilCycle` (the compiler stays pure: current cycle is an optional argument).
- `loopBars > 1`: frame cells span `loopBars` cycles ⇒ compile `.slow(loopBars)` around the cell pattern (compose with the user `slow/fast` transforms deterministically; document order in code comment + test).
- **Migration v2→v3** must convert every existing track losslessly (mode→role mapping in §6.3), and goldens of the _audible result_ for factory projects must remain equal in structure (same sounds/steps), though code text may be reformatted — tests compare _normalised_ output.

---

## 6. Roles (frame types)

### 6.1 Role catalog

| Role                 | One-liner (shown on role card)           | Color     | Input surface             | Pitch input               | Default sound            | Typical Strudel basis     |
| -------------------- | ---------------------------------------- | --------- | ------------------------- | ------------------------- | ------------------------ | ------------------------- |
| **Drums**            | Kick, snare, hats — the backbone         | `#ff5d6c` | Lane grid                 | none                      | bank `RolandTR909`       | `s().bank()` stacked      |
| **Percussion**       | Rimshots, toms, cowbells, rhythmic color | `#ff9f1c` | Lane grid                 | none                      | bank `RolandTR808`       | `s().bank()` stacked      |
| **Bass**             | Sub, acid, reese — the low end           | `#a87ffb` | Piano roll row            | Notes (default) / Degrees | `sawtooth`               | `note().s()` + filter env |
| **Lead Synth**       | The melody that sings on top             | `#00e5ff` | Piano roll row            | Degrees (default) / Notes | `sawtooth`               | `n().scale().s()`         |
| **Chords**           | Stabs, keys, harmony                     | `#8ac926` | Chord pads                | Chords                    | `supersaw`               | `note([..]).s()`          |
| **Pad**              | Long evolving harmonic bed               | `#58b4ff` | Chord pads                | Chords                    | `supersaw` (slow attack) | long env + room           |
| **Arp**              | Chords played as moving patterns         | `#f15bb5` | Chord pads + arp controls | Chords                    | `triangle`/pluck         | `.arp()`                  |
| **Sampler / Breaks** | Chopped loops, one-shots, vocals         | `#ffd166` | Slice grid                | none (slice index)        | `amen`                   | `.slice/.chop/.loopAt`    |
| **Texture / FX**     | Noise, risers, atmosphere                | `#2ec4b6` | Sparse step row           | none                      | `pink` noise             | noise sources, long env   |
| **Custom**           | Write raw Strudel                        | `#9aa4b2` | Code box                  | —                         | —                        | `customCode`              |

### 6.2 Defaults at creation (each role)

| Role           | Starter content (16 steps, 1 bar)                                                      | Starting key behaviour | Octave |
| -------------- | -------------------------------------------------------------------------------------- | ---------------------- | ------ |
| Drums          | Lanes: Kick (hits 1,5,9,13) · Clap (5,13) · Closed Hat (3,7,11,15) · Open Hat (empty)  | n/a                    | n/a    |
| Percussion     | Lanes: Rim (euclid-like 3 hits) · Cowbell (empty) · High Tom (empty) · Low Tom (empty) | n/a                    | n/a    |
| Bass           | Root note on steps 1, 4, 7, 11                                                         | Follow project         | 1      |
| Lead Synth     | Degrees `0 2 4 7` across steps 1,5,9,13                                                | Follow project         | 4      |
| Chords         | `i` and `iv` chords (diatonic to key) on steps 1 and 9                                 | Follow project         | 3      |
| Pad            | One chord, length 16 (whole bar)                                                       | Follow project         | 3      |
| Arp            | One chord, arp "up" at the grid rate                                                   | Follow project         | 3      |
| Sampler/Breaks | `amen` sliced into 8, in order                                                         | n/a                    | n/a    |
| Texture/FX     | Single noise hit length 16, lpf slow LFO preset                                        | n/a                    | n/a    |

Starter content must be **audible and musically inoffensive on the first play** — a new frame should never be silent.

### 6.3 Migration map (v2 → v3)

`drum→Drums` (each distinct step sound becomes a lane) · `scale→Lead Synth` (Degrees, key=Follow) · `note→Lead Synth` (Notes, key=Free) · `chord→Chords` · `custom→Custom`. If a v2 track name/sound strongly implies another role (e.g. sound `bass*`, `moog`, `jvbass` ⇒ Bass), assign that role instead.

### 6.4 Presets (starting points — **tuned by ear in the Listening Gate**; ids below must be verified against the runtime sound map, §P4)

Each role ships ≥3 presets. Frame header has a Preset dropdown; choosing one sets sound + param block, **not** the pattern.

| Role       | Presets (sound · key params)                                                                                                                                                                                        |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Drums      | **909 Club** (RolandTR909) · **808 Deep** (RolandTR808, kick decay long) · **Boom Bap** (AkaiLinn/EmuSP12, crush 12 light) · **Lo-Fi Dust** (BossDR110, crush 8, lpf 5000)                                          |
| Percussion | **808 Percs** (RolandTR808) · **Latin-ish** (RolandTR707) · **Metallic** (OberheimDMX, hpf 600)                                                                                                                     |
| Bass       | **Sub Sine** (sine, lpf off, oct 1, release .2) · **Acid 303** (sawtooth, lpf 600, lpq 12, lpenv 4, decay .2) · **Reese** (supersaw, detune .3, lpf 500) · **Moog Sample** (`moog`)                                 |
| Lead Synth | **Saw Lead** (sawtooth, lpf 3500, release .2, delay .25) · **Chip Square** (square, lpf 6000, decay .15) · **FM Bell** (sine, fm 2, fmh 3.5, decay .6, room .3) · **Supersaw Lead** (supersaw, detune .2, lpf 5000) |
| Chords     | **Super Stab** (supersaw, lpf 3000, sustain 0, decay .3, release .2) · **Warm Keys** (triangle, lpf 2500, release .4) · **House Piano** (`piano`) · **Rave Stab** (`stab`)                                          |
| Pad        | **Warm Pad** (supersaw, attack .8, release 1.5, lpf 1800, room .6) · **Glass Pad** (triangle, fm .5, attack .5, room .7) · **Dark Drone** (sawtooth, lpf 600, detune .25, attack 1.2)                               |
| Arp        | **Pluck Arp** (triangle, decay .2, sustain 0) · **Bright Arp** (square, lpf 5000, delay .3) · **Soft Arp** (sine, release .3, room .3)                                                                              |
| Sampler    | **Amen Chop** (`amen`) · **Break 125** (`breaks125`) · **Tabla Slices** (`tabla`)                                                                                                                                   |
| Texture/FX | **Vinyl Crackle** (`crackle`) · **Wind** (pink, lpf slow LFO, room .7) · **Riser** (white, hpf rising LFO 4 cycles, attack long)                                                                                    |

### 6.5 Macros (the 6 featured knobs at the top of the Sound Designer)

Macros are _aliases_ to existing parameters (no new engine features) and can be mapped to MIDI CC later.

| Role               | Macros (left → right)                                                                                 |
| ------------------ | ----------------------------------------------------------------------------------------------------- |
| Drums / Percussion | Tune (`speed`) · Decay (`release`) · Tone (`lpf`) · Punch (`shape`) · Space (`room`) · Level (`gain`) |
| Bass               | Cutoff · Resonance · Env Amount (`lpenv`) · Decay · Drive (`shape`) · Level                           |
| Lead Synth         | Cutoff · Resonance · Attack · Release · Delay · Level                                                 |
| Chords             | Cutoff · Attack · Release · Detune · Space · Level                                                    |
| Pad                | Attack · Release · Cutoff · Detune · Space · Level                                                    |
| Arp                | Rate (frame steps-per-bar multiplier) · Cutoff · Decay · Delay · Space · Level                        |
| Sampler            | Speed · Chop (slice count) · Tone (`lpf`) · Crush · Space · Level                                     |
| Texture/FX         | Cutoff · Movement (LFO depth on lpf) · Attack · Space · Delay · Level                                 |

Each macro shows a min/max sensible for the role (orchestrator picks ranges consistent with existing knob ranges; keep Shift fine-tune and double-click reset).

### 6.6 Library tagging (Explorer ★/○ logic, D16)

Data source: runtime sound map (spike S4) + a curated `soundTags` table.

- **Auto rules** (no curation needed):
  - sound type `synth` oscillators (sine/triangle/sawtooth/square/supersaw…) ⇒ ★ for Bass, Lead, Chords, Pad, Arp; ○ elsewhere.
  - `white/pink/brown/crackle` ⇒ ★ Texture/FX.
  - Drum-machine entries named `<Bank>_<hit>` ⇒ ★ Drums (hit: bd, sd, hh, …); toms/cowbell/rim/perc ⇒ ★ Percussion too.
  - Name keywords (`bass`→Bass, `pad`→Pad, `stab`→Chords, `pluck`→Lead/Arp, `break|amen`→Sampler, `kick|snare|hat`→Drums, `perc|tabla|shaker`→Percussion).
- **Curated overrides** for the ~80 most-used sounds from the existing hand-written catalog.
- Unknown sounds: **Uncategorized** (shown under Other, still usable everywhere).
- Tier is computed from `(sound, currentFrameRole)` — changing the selected frame changes ★ flags live.

---

## 7. UX specification

### 7.1 Layout (D13)

```
┌──────────────────────── TOP BAR (Master) ────────────────────────┐
│ ▶ ■ REC  BPM  Key  Loop(1·2·4·8 bars)  Grid  Master gain  Snapshots 1–6 · File · Help │
├─────────┬───────────────────────────────────────────┬────────────┤
│ EXPLORER│                 SCENE                      │   CODE     │
│ (left,  │   Frames stacked vertically, each with     │  (right,   │
│ collap.)│   header + input surface + mute/solo       │  collap.)  │
│         ├───────────────────────────────────────────┤            │
│         │   INSPECTOR (bottom, selected frame)       │            │
│         │   SOUND DESIGNER (bottom, selected frame)  │            │
└─────────┴───────────────────────────────────────────┴────────────┘
```

- **Explorer** width 280 px (resizable 220–420). **Code** 360 px (resizable 280–560). **Sound Designer** height 260 px default (resizable 160–420), collapsible to a 36 px bar.
- **Defaults on first load:** Explorer open, Sound Designer open, Code closed (Code was open in v1; it competes for space on 1366-px screens). Collapse state persists per region in `localStorage`.
- **< 1280 px width:** Explorer and Code become overlay drawers (open one at a time).
- **Scene** frame rows: min height 88 px; the Scene scrolls vertically; selected frame highlighted; Add Frame button pinned at the bottom of the Scene.
- Top bar keeps existing controls; add **Loop** and **Grid** selectors, rename Scenes→**Snapshots**, add **Perform** button (§7.5) and **Undo/Redo** buttons.
- The Sound Designer never contains project-level controls (bpm, project key, master gain) — those live only in the Top Bar.

### 7.2 Add Frame (D17)

1. Bottom of Scene: **`+ Add Frame`** button → opens a popover with the **9 role cards + Custom** (icon, name, one-liner, color from §6.1). Keyboard: arrows/Enter; Esc closes.
2. On click: frame is created immediately with §6.2 starter content and the role's **first preset**, selected, and—if the Scene is playing—audible at the next cycle; if not playing, an audition plays the preset once.
3. The Explorer auto-switches its ★ flags to that role (does **not** hide anything). The Sound Designer shows that role's macros.
4. Frame header contains: role icon + role name (click to change role → confirm dialog "Apply new role defaults? / Keep my sound"), editable name, **Preset dropdown**, mute, solo, duplicate, delete, collapse.

### 7.3 Explorer (left panel)

- **Search box** at top (filters by name/tag, debounced 120 ms, `/` focuses it).
- **Role chips** row: auto-set to the selected frame's role; user can pick another to browse; **`Show all`** toggle (default **off** → list sorted ★ first then ○ then Other with section headers; **on** → alphabetical flat).
- **Sections (collapsible):** Drum Kits (banks) · Drum Hits · Synths (oscillators, FM-capable) · Samples (instrument folders) · Noise/FX · Soundfonts/Wavetables **only if** spike S4 proves they're available.
- **Rows:** name, source-type icon, tier badge (★ / ○), size-light hint for samples. Rows are virtualised (render only visible) — the full list can exceed 1,000 items.
- **Click** = audition on the selected frame's settings (500 ms). **Double-click** or **drag** to a frame = apply to that frame (for kits: set bank; for hits: add as a lane (Drums) or set source; for synths/samples: set `source.sound`). **Drag onto a lane** replaces that lane's hit. **Drag onto Add Frame area** = create a frame whose role is the sound's best-fit role.
- Off-role drop ⇒ allowed, small neutral "off-role" tag on the frame header.
- Explorer lists **sound sources, not notes**. Notes belong to the frame input surface.
- While samples are still loading show a skeleton + "Loading sounds… (n of 4 packs)"; if offline show "Offline — synths only" banner (existing status text can be reused).
- **Favorites:** star icon per row, stored in `localStorage`, "★ Favorites" pinned section on top. (Different from the ★ best-fit marker — use a **heart** icon for favourites to avoid confusion.)

### 7.4 Sound Designer (bottom panel, selected frame only)

- **Row 1 – Macros:** the role's 6 macros (§6.5) as large rotary knobs (reuse `RotaryKnob`, keep LFO popover).
- **Row 2 – Tabs:** `Source · Envelope · Filter · Drive · Space · Modulation · Pattern FX · Frame`. Selected tab shows the full existing knob set for that area (existing modules map: Source/FM → Source; ADSR → Envelope; Filter → Filter; Drive/Lo-Fi → Drive; Space/Orbit → Space; per-knob LFO → Modulation overview list; Algorithmic Transformers → Pattern FX).
- **Frame tab** contains: role, pitch input toggle (Notes/Degrees), key mode (Follow / Custom / Free + root/scale pickers), octave, steps-per-bar override, bank, orbit.
- **Master section is not here** (see §7.1).
- If no frame selected: an empty-state message "Select a frame to shape its sound".

### 7.5 Perform Mode (D10, D11)

**Entry:** `Perform` button in the Top Bar, or key `P` when no text field is focused (Scene must have a selected frame; if none, select the first). **Exit:** `Esc` or the same button. Persisted state: none (always starts off).

**Layout change (takeover):** Explorer, Code, and the Scene's other frames collapse out of view (smoothly, 200 ms, no content loss). Shown instead:

```
TOP BAR (stays, + Record controls)
┌─────────────────────────────────────────────────────────────┐
│ PERFORM — <Frame name> · <Role> · Key: C minor (Follow)     │
│  Loop strip: selected frame's cells with playhead,           │
│  quantised notes appear as they are recorded                 │
├─────────────────────────────────────────────────────────────┤
│  INPUT SURFACE (big)                                          │
│   Drums/Percussion → 4×4 pad grid                             │
│   Bass/Lead (Notes) → 2-octave keyboard, in-key keys tinted   │
│   Lead (Degrees)    → 8 degree pads + octave up row           │
│   Chords/Pad/Arp    → 7 diatonic chord pads (I–vii°)          │
│   Sampler           → 8–16 slice pads                         │
├─────────────────────────────────────────────────────────────┤
│  MACRO STRIP: the role's 6 macros (live tweakable)            │
│  Record bar: [● Arm] Mode: Fill Rests ▾  Count-in ☐  [Undo take] [Trial] │
│  Takes list (last 5), Input badge: ⌨ Keyboard / 🎹 <MIDI name>│
└─────────────────────────────────────────────────────────────┘
```

Transport (play/stop, bpm, loop) remains operable. The other frames **keep playing** (can be muted via a compact "Scene mix" drawer at the right edge listing frames with mute/solo only).

**Recording behaviour (D8, D11):**

- **Arm** (button or `Enter`): if Scene stopped, press arm starts playback; recording begins at the **next loop start** and stays armed across loops until disarmed. Visual: pulsing red border + "REC".
- **Quantise:** nearest grid step (global grid, D7). Hits within the last 40% of a step round forward; compare to input time after latency compensation (§7.8).
- **Fill Rests (default):** a played note is written only if its target cell is empty; if occupied, ignore it (but it still sounds). **Overdub:** adds the note to the existing cell as a stack (drums: lane cell activated; melodic: appended note). **Replace:** the first hit on a cell clears it and writes the new one.
- **Held notes (length):** note-off time sets `length` (min 1 step, max to loop end). Keyboard without note-off info uses key-up. Sustain pedal (MIDI CC64) extends note-offs while held.
- **Velocity:** MIDI velocity stored per cell (`velocity`). Computer keyboard velocity fixed at 0.8. Compiles to `.velocity("…")` only when any cell deviates from 0.8 (spike if unsupported → ignore velocity v1).
- **Take:** from arm to disarm; each loop pass within a take is merged. **`Backspace`/Ctrl+Z** removes the whole last take. Takes list shows the last 5 with timestamp and note count.
- **Metronome:** optional click (Top Bar toggle, default off), accent on beat 1.

**Pending/held-out rule (D11):** the sound plays immediately via audition at the key press; the new cell is flagged `pendingUntilCycle = floor(cycleNow)+1`, shown with a dashed outline, and compiled as a rest until that cycle starts. On the next cycle it becomes a normal cell.

### 7.6 Keyboard maps (locked)

Use `KeyboardEvent.code` (physical keys), so non-QWERTY layouts work. Ignore `e.repeat`. In Perform Mode these keys are **captured** (do not trigger global shortcuts) unless a text input is focused.

**Drum / Percussion pads (4×4, bottom-left = pad 1):**

```
Row 4 (top):    1  2  3  4      → pads 13–16
Row 3:          Q  W  E  R      → pads 9–12
Row 2:          A  S  D  F      → pads 5–8
Row 1 (bottom): Z  X  C  V      → pads 1–4
```

Default Drums pad assignment: **1 Kick, 2 Snare, 3 Clap, 4 Closed Hat, 5 Open Hat, 6 Rim, 7 Low Tom, 8 Mid Tom, 9 High Tom, 10 Cowbell, 11 Ride, 12 Crash, 13–16 empty**. If a frame has lanes, pads map to lanes in lane order first. Pad assignment is editable by dropping an Explorer sound on a pad (creates a lane).

**Piano (Notes):** (Same physical layout as common computer-MIDI keyboards)
`A W S E D F T G Y H U J K O L P ;` = C C# D D# E F F# G G# A A# B C C# D D# E (from the current octave). `Z` octave −1, `X` octave +1 (display shows octave). White keys in-key tinted if key ≠ Free.

**Degrees (Lead):** `A S D F G H J K` = degrees 1–8; `Q W E R T Y U I` = degrees 8–15 (octave up). `Z/X` octave.

**Chord pads:** `A S D F G H J` = I ii iii IV V vi vii° (diatonic from the frame's effective key; with Free key, major scale of the project root). Hold `Shift` while pressing = add 7th (extended chord); `Alt/Option` = inversion up. `Z/X` octave.

**Sampler slices:** same 4×4 grid as drums mapped to slice 0–15.

**Perform Mode control keys (not used by instruments):** `Space` play/stop · `Enter` arm/disarm · `Backspace` undo last take · `Esc` exit · `Tab` toggles Trial · `[` / `]` loop bars −/+ · arrow keys reserved for Trial (§7.7).

### 7.7 Trial (D9)

Purpose: quickly try options to fill a blank.

1. In normal or Perform Mode, select an **empty cell/lane slot** (or in Perform press `Tab`; selection defaults to the next empty slot after the playhead). The slot shows a dashed "Trial" outline.
2. While the loop plays, the slot is temporarily filled with a _candidate_. **←/→** previous/next candidate on the horizontal axis; **↑/↓** change the vertical axis. Axes by role:
   - Drum lane slot: ←/→ = hit sound (in current bank order), ↑/↓ = sample variant `:0 … :n`.
   - Percussion: same as Drums.
   - Melodic (Notes): ←/→ = semitone in key-order (Free = chromatic), ↑/↓ = octave.
   - Melodic (Degrees): ←/→ = scale degree, ↑/↓ = octave.
   - Chord pads: ←/→ = diatonic chord, ↑/↓ = chord quality (triad / 7th / sus / 9th).
   - Sampler: ←/→ = slice index, ↑/↓ = different source sample.
3. The candidate is applied as a **non-persisted overlay** on the compiled project (the live re-eval pipeline already does the heavy lifting) and **audibly plays in each loop pass** at that slot. Also audition on change.
4. **Enter** commits (one undoable action); **Esc** cancels, restoring the exact previous state. Selecting another slot commits nothing.
5. Max candidate cycling speed throttled to ~4/s to protect the audio re-eval path.

### 7.8 Input layer & latency (D10, D11)

- **Architecture:** `InputSource` (keyboard, MIDI) → normalised `NoteEvent { kind: on|off, note|padIndex, velocity, timestamp(ms, performance domain), source }` → **Input scope manager** (decides who receives events: Scene, Perform Mode, text fields) → Perform engine (audition + record + trial).
- **Input scope manager** replaces the global key handler in `App.tsx`; scopes: `text`, `modal`, `scene`, `perform`. Highest scope that claims a key wins.
- **Timing:** event timestamp → audio time via `AudioContext.getOutputTimestamp()` mapping → minus **latency compensation** → cycle position (relationship to scheduler cycle is established by spike S2). Default compensation = `ctx.outputLatency + ctx.baseLatency` when available else 150 ms; user-adjustable.
- **Calibrate Latency** (Settings dialog, in the Top Bar ⚙): plays 8 clicks at 100 bpm, user taps along, we take the median offset → saved as `latencyMs`. Provide a manual slider (−200…+400 ms) plus "Reset".
- **MIDI:** feature-detect `navigator.requestMIDIAccess`. Button "Connect MIDI" in Settings; shows device list; auto-reconnect on hot-plug; `noteon/noteoff` all channels; CC64 sustain; **no MIDI-learn in v1**. Unsupported browsers (Firefox/Safari): hide the button, show "MIDI needs Chrome or Edge" in Settings. Percussion/pad mapping for MIDI: notes 36–51 = pads 1–16 (GM drum convention); melodic: note numbers directly.
- **Audition path:** instant sound = `superdough` call using the frame's _resolved_ params (macro/knob state). Known limitation: LFO/transform effects aren't in the audition (G10) — stated in the Perform Mode help tooltip.

---

### 7.9 Carry-over features from the current UI (must survive the overhaul)

Seen in the user's screenshot of the current app. Nothing here may be dropped without user approval (§0.3).

| Current feature                                                                                                                                                                                                                     | Where it lives after the overhaul                                                                                                                                                                                                                                                                         |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Top bar: **ENGINE READY** badge, PLAY, HUSH, **CYC** counter, BPM + CPM readout, **TAP** tempo, KEY/scale selectors, volume slider, REC, project dropdown (e.g. "Berlin 909 Hypnotic Tech"), import/export icons, Code toggle, Help | Top Bar, regrouped (§7B.5). Add Loop, Grid, Undo/Redo, Perform, Settings. CPM stays as small secondary text.                                                                                                                                                                                              |
| Scenes `1 2 3 +`                                                                                                                                                                                                                    | **Snapshots** `1–6 +` (D1)                                                                                                                                                                                                                                                                                |
| Sound Browser tabs **Kits / Drums / Samples / Synths / Chords**, search, bank-variant select, per-row **speaker preview** and **Use** button, drag handle                                                                           | Explorer (§7.3). Keep the visible **▶ preview** and **Use** buttons (more discoverable than double-click). The old **Chords tab** becomes a **Progressions** section (diatonic progressions in the frame's key, `Use` fills the selected Chords/Pad/Arp frame) shown first when such a frame is selected. |
| Sequencer header "CYCLE SEQUENCER — STACK()" + buttons `+ Drum Track / + Scale Synth / + Chord Pad / + Note Synth / + Raw Code`                                                                                                     | Replaced by **+ Add Frame** role picker (§7.2)                                                                                                                                                                                                                                                            |
| Per-frame row: color bar, name, mode select, bank select, S/M, **VOL/PAN knobs**, **step controls** (`4 ST`, −, +1, +4, ×2), duplicate, delete, step cells with sound label + variant + badges, **MINI** notation text row          | Frame row keeps: VOL/PAN knobs, step controls (now adjust steps-per-bar / loop), duplicate/delete, step cells with badges. **MINI row** stays, shown behind a small `</>` toggle on the frame (raw pattern text, editable).                                                                               |
| **Pad strip** `PADS · STAMP · REPLACE · AUDITION`, `~ Rest`, backspace, `FX Rack` toggle                                                                                                                                            | **Step Editor** strip (below the Scene, above the Sound Designer, collapsible). Stamp/Replace/Audition modes preserved. In Perform Mode the pad grid becomes the large input surface (§7.5). `FX Rack` toggle = Sound Designer collapse.                                                                  |
| **Step Inspector** (variant, ratchet, probability, alternation, mute)                                                                                                                                                               | Part of the Step Editor, to the right of the pads (same layout as today).                                                                                                                                                                                                                                 |
| Bottom device rack: 1 SOURCE/FM, 2 AMP ADSR (live curve), 3 FILTER/303 (acid env, vowel, A E I O U), 4 DRIVE, 5 SPACE, 6 Algorithmic Transformers                                                                                   | **Sound Designer** tabs (§7.4). All knobs retained; the 6 role macros are added on top.                                                                                                                                                                                                                   |
| Code panel: **Copy**, export, **Live Code Override**, live compiled code, **Syntax Cheat Sheet**                                                                                                                                    | Code panel unchanged in function; cheat sheet stays beneath it (collapsible).                                                                                                                                                                                                                             |

Updated layout (supersedes §7.1 box diagram for the centre column): **Scene → Step Editor → Sound Designer**, stacked, with Explorer left and Code right.

---

## 7B. Visual design system — UI refresh

### 7B.1 Palette (user-supplied, in order Primary → onward)

| Key        | Hex       | Name   | Contrast on `surface` `#16292b` |
| ---------- | --------- | ------ | ------------------------------- |
| Primary    | `#ed6a5a` | Coral  | 4.9 : 1                         |
| Secondary  | `#f4f1bb` | Butter | 13.1 : 1                        |
| Tertiary   | `#9bc1bc` | Sage   | 7.8 : 1                         |
| Quaternary | `#5ca4a9` | Teal   | 5.3 : 1                         |
| Quinary    | `#e6ebe0` | Paper  | 12.5 : 1                        |

**Decision D18 — Dark theme (user-confirmed).** The five colours are the _identity_; surfaces are deep teal-charcoal **derived from Quaternary's hue** (same hue, very low lightness). Derived neutrals (sample values; generated, not hand-typed):

| Token        | Value                                                   | Use                                                    |
| ------------ | ------------------------------------------------------- | ------------------------------------------------------ |
| `bg`         | `#0f1d1f`                                               | app background                                         |
| `surface`    | `#16292b`                                               | panels                                                 |
| `raised`     | `#1f3a3d`                                               | cards, inputs, inactive steps                          |
| `border`     | `#2c4b4e`                                               | hairlines                                              |
| `text`       | Quinary `#e6ebe0`                                       | primary text                                           |
| `text-dim`   | Tertiary `#9bc1bc`                                      | secondary text/labels                                  |
| `text-muted` | derived, **≥ 4.5 : 1** on `surface` (checked by a test) | hints                                                  |
| `ink`        | `#0f1d1f`                                               | text _on_ coral/teal/sage fills (contrast 5.6–8.8 : 1) |

The palette alone gives **no** mid-dark neutrals and no green/red, so: derived neutrals above are permitted; **no other hues are allowed anywhere** (no off-palette red, green, blue, purple). Status uses icon + colour, never colour alone.

### 7B.2 Semantic mapping (locked)

| Meaning                                                                   | Token                                                                                                            |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Primary action (Play, main CTA, active tab underline, focus accent)       | **Coral** fill, `ink` text                                                                                       |
| Secondary action / interactive default (buttons, toggles on, knob arcs)   | **Teal**                                                                                                         |
| Selection, playhead, "now", active step ring, LFO-active dot, drag target | **Butter** (2 px ring)                                                                                           |
| Hover/soft highlights, section headers, tag chips                         | **Sage** (low-opacity tints)                                                                                     |
| Record-armed / error                                                      | **Coral**, with pulsing dot / ⚠ icon                                                                             |
| Success / ready                                                           | **Teal** with ✓ icon                                                                                             |
| Hush / Stop                                                               | **Sage** outline                                                                                                 |
| Text on dark                                                              | Paper / Sage                                                                                                     |
| Spectrum analyser                                                         | Sage → Teal gradient, peak hold in Butter                                                                        |
| Code editor syntax                                                        | keywords Coral · strings Butter · functions/methods Teal · numbers Sage · comments muted · punctuation Paper-dim |

### 7B.3 Role colours (supersedes the neon colours in §6.1)

Family-coded so the Scene reads at a glance; each role differs by lightness within its family. Colour is a _hint_: role name + icon always shown.

| Family                 | Role             | Hex          |
| ---------------------- | ---------------- | ------------ |
| Rhythm (Coral)         | Drums            | `#ed6a5a`    |
|                        | Percussion       | `#f4a093`    |
|                        | Sampler / Breaks | `#c9503f`    |
| Low & Lead (Teal)      | Bass             | `#3f8187`    |
|                        | Lead Synth       | `#5ca4a9`    |
|                        | Arp              | `#86c4c8`    |
| Harmony & Space (Sage) | Chords           | `#9bc1bc`    |
|                        | Pad              | `#bcd8d3`    |
|                        | Texture / FX     | `#6f9a95`    |
| —                      | Custom           | Paper at 60% |

(Butter is reserved for selection/playhead, so no role uses it.)

### 7B.4 Token architecture (the key to easy iteration, D19)

- **`src/theme/palette.ts`** — the _only_ place the five base hexes live, named `primary, secondary, tertiary, quaternary, quinary`.
- **`src/theme/tokens.ts`** — pure function: palette → semantic tokens (`--bg, --surface, --raised, --border, --text, --accent, --select, …`) incl. derived neutrals (OKLCH/HSL maths from Quaternary's hue) and role colours.
- **`src/styles/tokens.css`** — generated CSS variables on `:root`. **All component CSS references semantic tokens only; hard-coded hex/rgb in components is forbidden** (a lint-style test greps for it).
- **Scale tokens:** spacing 4 px base (4/8/12/16/24/32), radius (panel 10, control 6, pill 999), elevation by _surface lightness_ not drop shadows, motion 120/200 ms ease-out (disabled under `prefers-reduced-motion`).
- **Type:** system font stacks only (no font downloads): UI `system-ui`, code/values `ui-monospace`. Sizes: 11 (labels, uppercase tracking +6%), 12 (controls), 13 (body), 16 (frame names), 20 (section titles). Numeric readouts use tabular numerals.
- **Light theme later = new token map only** (non-goal now, but nothing may prevent it).

### 7B.5 Component restyle specs

- **Top Bar (two rows, regrouped):** Row A (transport): engine status · PLAY (Coral) · HUSH · CYC · BPM(+CPM small) · TAP · KEY · LOOP · GRID · Undo/Redo. Row B (project): project dropdown · Snapshots 1–6 · REC · import/export · **Perform** · Settings · volume · Code toggle · Help. Height ≤ 88 px total.
- **Frame row:** 4 px role-colour bar on the left; header in `raised`; active steps filled with the frame's role colour with `ink` text; inactive steps `raised` with a `border` outline; selected step/frame gets the Butter ring; playhead column = Butter at 25% fill + 2 px line.
- **Knobs:** track `border`, value arc Teal (Coral when modulated by LFO is **not** used — LFO-active = Butter dot); label `text-dim` 11 px uppercase; numeric readout `text` mono.
- **Explorer rows:** `surface`, hover `raised`, selected Butter left bar; tier badge ★ in Butter, ○ in Sage; heart favourites in Coral.
- **Buttons:** primary = Coral/ink; secondary = Teal outline; ghost = text-dim; destructive confirm uses Coral outline + ⚠ (no red).
- **Perform Mode:** the selected frame's role colour becomes the _accent for the whole takeover_ (pads glow in role colour when hit, fade 300 ms); armed = Coral pulsing frame border.
- **Scrollbars, focus rings, tooltips, modals, menus, popovers, toasts, Help modal, Add Frame cards, Settings dialog** all restyled from tokens; no component left on the old look.

### 7B.6 Style Lab — built-in iteration tool (D19)

A dev-and-user page at `?lab` (also Help → Style Lab) showing: palette editor (five colour pickers, **live preview on the real tokens**), derived-token table, contrast checker (flags any text pair < 4.5 : 1 and UI pair < 3 : 1), component gallery (every button, knob, step, row, badge, modal state), role colour chips, and **Export/Import theme JSON** (saved in prefs; "Reset to default palette"). This is how the user iterates the look **without code or agent prompts**.

### 7B.7 Screenshot-based review

Every visual phase must save before/after screenshots at 1024, 1366, 1920 px under `docs/screenshots/<phase>/` and present them to the user with the User Gate checklist.

---

## 8. Cross-cutting rules

- **Naming in UI is final** (§3). Code identifiers renamed in P1 (one mechanical rename commit, tests green before and after).
- **Undo/redo scope:** every project mutation. Not undoable: transport state, panel layout, Explorer search, Perform Mode on/off.
- **Persisted keys:** `strudel_studio_project_v3` (project; migrate from `_v2`, keep `_v2` as backup, never delete), `strudel_studio_prefs_v1` (panel layout, favourites, input prefs, latencyMs, midi device id).
- **Performance budgets:** knob drag ≤ 1 re-eval per 50 ms (existing); Explorer list scroll 60 fps with 2,000 rows; Perform Mode input-to-sound (audition) under 30 ms excluding hardware latency.
- **Accessibility minimum (P7):** all controls reachable by Tab, visible focus ring, ARIA labels on knobs/pads, `prefers-reduced-motion` honoured.

---

## 9. Phased plan (agent pipeline) with User Gates

Each phase lists: **Goal · Deliverables · Acceptance tests · User Gate (what the user clicks/hears)**. Phases are ordered by dependency; do not start phase N+1 before N's gate passes.

### P0 — Foundations (no visible change)

- **Goal:** make the codebase safe to change.
- **Deliverables:** (a) reducer + typed actions replacing `useState` mutations; (b) global Undo/Redo history (D12) with gesture coalescing; (c) `schemaVersion` + validate + migrate pipeline (v2→v2 baseline); (d) golden tests: `compileProject` of every factory project saved as snapshots; (e) `App.tsx` split into container + hooks (`useProject`, `useRuntime`, `useShortcuts`); (f) prefs storage module.
- **Acceptance:** build + tests green; goldens pass; app behaves identically (manual regression list: add/delete/duplicate frame, stamp steps, knob drag live, snapshots, export/import, REC).
  (g) **Tokenise styling with zero visual change (G19):** extract every hard-coded colour in `studio.css`/`soundCatalog.ts` into CSS variables (`tokens.css`) mapped to the _current_ look, so §7B can restyle by changing tokens only.
- **Acceptance:** build + tests green; goldens pass; app behaves identically (manual regression list: add/delete/duplicate frame, stamp steps, knob drag live, snapshots, export/import, REC); pixel-diff of before/after screenshots shows no change from tokenisation.
- **User Gate:** open the app, play a factory project, add/edit/delete a track, press **Ctrl+Z / Ctrl+Shift+Z** and see it undo/redo; reload — project persists. "Nothing should look different except Undo/Redo working."

### P1 — Model, vocabulary, compiler

- **Goal:** implement §5 and D1–D6, D14, D15, D7 (loop/grid), G5, G6, G8, G9, G13.
- **Deliverables:** new types, compiler, migration v2→v3, mechanical renames (Track→Frame, Scene→Snapshot, TrackMode→Role); lanes; stacks; lengths; per-frame key; loopBars/grid in model (Top Bar selectors may be minimal here); removal of silent mode switching. Update tests/goldens deliberately (normalised comparison).
- **Acceptance:** all v2 factory projects migrate and compile; new unit tests for each compile rule in §5; old saved `_v2` projects load.
- **User Gate:** load each factory project and _listen_ — they should sound the same as before. In a Drums frame, two lanes hit at the same step. Switching the project key does not change a frame set to Free.

### P2 — Layout shell

- **Goal:** §7.1 layout with collapse/resize/persist; frames render in the Scene; Sound Designer at bottom (still showing current modules). Undo/Redo + Loop/Grid selectors in Top Bar. Per-frame playhead for multi-bar loops (G12).
- **Acceptance:** viewport widths 1024/1366/1920 verified via screenshots (store under `docs/screenshots/`); region collapse state persists; no horizontal scroll at 1366.
- **User Gate:** collapse/expand each region, reload and see it remembered; resize with mouse; check at a narrow window.

### P2b — Visual refresh (palette, tokens, Style Lab)

- **Goal:** §7B end to end on the P2 layout. Build `palette.ts`/`tokens.ts`, generate `tokens.css`, restyle all components, restyle code syntax and analyser, add Style Lab, add the contrast tests and the "no hard-coded colours" test.
- **Acceptance:** contrast tests pass; grep test passes; screenshots at 3 widths delivered; Style Lab edits live-update the real UI and export/import round-trips.
- **User Gate:** look at the app at your screen size; open Style Lab, change Primary, see everything update; click through every panel/dialog; tell us what feels off (notes become a **Visual Tweaks** list handled in a short follow-up pass — reserve one iteration budget here).

### P3 — Roles, presets, Add Frame, macros

- **Goal:** §6, §7.2, §7.4. Role catalog, starters, presets, macros, Frame tab, role change flow.
- **Acceptance:** each role creates an audible frame in <100 ms of UI time; every preset's sound id exists (or falls back to a synth with an inline "sample unavailable" tag); tests for starters and migration role mapping.
- **User Gate = Listening Gate:** orchestrator prepares a plain-English checklist: for each role × preset, "Add Frame → pick preset → press play: does it sound like a [role]?" The user listens and marks each ✅/❌/"tweak: …". Failed presets are tuned and re-presented. **Never self-approve sound design.**

### P4 — Explorer & library flagging

- **Goal:** §7.3, §6.6, G11, G14. Run spike S4 first; build the sound index service; tagging; ★/○/Other; search; virtualised list; favourites; drag/drop rules; audition on click.
- **Acceptance:** index builds from the live sound map; unit tests for tagging rules with fixtures; 2,000-row list scrolls smoothly; drag a kit onto a Drums frame sets its bank.
- **User Gate:** select a Bass frame → Explorer shows bass-appropriate sounds first; select Drums → drum kits first; "Show all" reveals everything; search "909"; drag a sound onto a frame.

### P5 — Input layer, Perform Mode, recording, Trial, MIDI

Order inside P5 (each sub-step demoable):

1. **P5a Input scope manager** replacing global shortcuts (no new UI).
2. **P5b Audition-from-keys** in Perform Mode UI (play pads/keys, hear instantly; no recording).
3. **P5c Recording engine** (spikes S1, S2 resolved first), Fill Rests/Overdub/Replace, takes, undo take, held-out pending cells.
4. **P5d Trial** (§7.7).
5. **P5e Web MIDI + latency calibration**.

- **Acceptance:** unit tests for quantisation, latency math, take merge, mode semantics; E2E-ish scripted test using synthetic `NoteEvent`s through the recorder; no double-triggers audible in a scripted 8-loop test (record cycle position of triggered haps vs. written cells).
- **User Gate:** (1) Play pads/keys with the loop running and hear them instantly. (2) Arm, play a hi-hat pattern in 2 loops; stop; the cells are filled; Ctrl+Z removes the take. (3) With an existing kick pattern, record Fill Rests: kick untouched, new hits only in blanks. (4) Trial: cycle through hat variants in an empty slot; Esc leaves it unchanged; Enter keeps it. (5) Plug in a MIDI keyboard, play a bassline, held notes become longer cells. (6) Latency calibration makes recorded hits feel on-beat.

### P6 — Role completion (new engine-backed roles)

Arp (`.arp`), Sampler/Breaks (`.slice/.chop/.loopAt`), Texture/FX specifics; their Sound Designer tabs and macros; presets. Needs spikes S6 (arp API in 1.4) and S7 (slice/chop semantics).

### P7 — Hardening & open-source readiness

Accessibility (§8), README rewrite (G16), in-app Help rewrite, error toasts for audio failures, empty states, Playwright smoke tests (optional), deploy workflow check, contribution guide.

---

## 10. Spikes (resolve before the dependent phase; each lists a fallback so nobody needs to escalate)

| ID  | Question                                                                                                                                | Method                                                                                                                   | Fallback if it fails                                                                                                                                        |
| --- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1  | Does committing a cell mid-cycle double-trigger? Does re-`evaluate()` preserve the cycle phase (no timing jump)?                        | Scripted test: add a cell while playing; log haps fired vs. time.                                                        | Use D11 (pending until next cycle) — it already assumes the worst case. If phase jumps on re-eval, **batch all edits to cycle boundaries** while recording. |
| S2  | How does `scheduler.now()` relate to audio time and to the audible moment (lookahead 0.2)? Need the exact `eventTime → cycle` function. | Instrument; play a click pattern; compare to `getOutputTimestamp()`.                                                     | Calibration-only approach: measure empirical offset with the tap test and trust it.                                                                         |
| S3  | Can audition reuse a frame's compiled chain (LFOs, transforms) via a one-shot evaluation?                                               | Try `evaluate` of a single-hap pattern in an isolated orbit, or `superdough` with signal values sampled at trigger time. | Accept G10: audition uses static params; document it.                                                                                                       |
| S4  | What does `soundMap`/the sample manifests expose (types, names, counts, tags)? Are soundfonts/wavetables loaded in `@strudel/web`?      | Dump at runtime into a JSON in `docs/`.                                                                                  | Curated catalog only + auto source-type.                                                                                                                    |
| S5  | Does comma-stacked or `stack()` lane output re-evaluate stably at live-knob speeds?                                                     | Stress test 8 lanes × knob drags.                                                                                        | Limit to 8 lanes; throttle to 80 ms.                                                                                                                        |
| S6  | `.arp()` modes and chord voicing availability in 1.4                                                                                    | Docs + REPL experiment (use the Strudel docs MCP / site).                                                                | Implement arp by expanding chord notes into steps ourselves.                                                                                                |
| S7  | `.slice`/`.chop`/`.splice` semantics with `amen`/`breaks125`                                                                            | REPL experiment.                                                                                                         | Offer `.chop` only.                                                                                                                                         |
| S8  | `.velocity` per-step compile approach                                                                                                   | REPL experiment.                                                                                                         | Drop velocity in v1 (store but ignore).                                                                                                                     |

---

## 11. Non-goals (v1 of the overhaul)

Audio export beyond the existing REC; plugin/VST; cloud sync/accounts/collab; MIDI-learn & CC mapping; automation lanes/arrangement timeline; sample upload; piano-roll with free-time (non-grid) editing; mobile layout.

---

## 12. Evolution log

| Date       | Change                                                                                                                                                                                                                                                                                                                                                                                          | By                 |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| 2026-12-05 | v1: three ideas captured and red-teamed against source.                                                                                                                                                                                                                                                                                                                                         | User + Antigravity |
| 2026-12-05 | v2.1: user screenshot reviewed → added Step Editor/carry-over table (§7.9), gaps G17–G20, renamed bottom panel to **Sound Designer**, added Visual Refresh (§7B, palette `#ed6a5a #f4f1bb #9bc1bc #5ca4a9 #e6ebe0`, dark theme D18, Style Lab D19), new phase P2b, tokenisation moved into P0. User approved keyboard maps (§7.6) and the phase order.                                          | User + Antigravity |
| 2026-12-05 | v2: user answers integrated (Scene=play space; Role = frame type; per-frame key, no global lock; Fill-Rests default recording; loop length global; MIDI in scope; order = model → layout → Perform). Rewritten as orchestrator-ready spec: locked decisions D1–D17, gaps G1–G16, data model, roles/presets/macros, UX specs, keyboard maps, phased plan with user gates, spikes with fallbacks. | User + Antigravity |
| 2026-12-06 | Phase P0 completion (`overhaul/p0-foundations`): completed all P0 deliverables (a–g): golden compile snapshots for all 6 factory projects + 8 scenes (15 tests), pure project reducer + 100-step Undo/Redo with knob/slider gesture coalescing (21 tests), `schemaVersion` v2 validation & migration pipeline (10 tests), persisted app preferences `strudel_studio_prefs_v1` (7 tests), full CSS & component colour tokenisation with zero visual change (4 tests + before/after 1366px screenshots), and `App.tsx` split into `useProject`/`useRuntime`/`useShortcuts` hooks (11 tests, including Undo/Redo shortcut support on non-text form controls caught in merge review). Verified: 9 test files, 77/77 tests passing, `npm run build` clean, before/after screenshots match with zero console errors. Model tier note: `flash` succeeded first try on P0a, P0e, P0g, P0b, and P0c before hitting quota on P0d, which succeeded first try on `inherit` (Neon High). All independent reviews passed cleanly. | Orchestrator + Workers |
| 2026-12-06 | Phase P0 merged into `main`. User approved G13 Option 1 for P1: apply `masterGain` at the audio output stage (master trim in `strudelRuntime.ts`) rather than multiplying into per-frame `.gain()` in the compiler, updating factory goldens deliberately in P1c/P1e. User requested pause after P1a to switch orchestrator model to Carbon for P1b–P1e. | User + Orchestrator |
| 2026-12-06 | Phase P1 completion (`P1a`–`P1e` committed on `main`):<br>- `P1a` renamed `Track`→`Frame`, `SceneSnapshot`→`Snapshot`, `TrackMode`→`Role` (`SceneRack`/`FrameRow`).<br>- `P1b` introduced v3 model (`RoleId`, `Lane`, `Cell`, `FrameKeyConfig`, `LoopBars`, `GridResolution`, `MAX_STEPS_PER_FRAME = 256`) + `frameHelpers.ts`.<br>- `P1c` implemented v3 compiler (`stack()` lanes, multi-note stacks, `@length` weights, per-frame `Follow`/`Custom`/`Free` key, `pendingUntilCycle`, `.slow(loopBars)`) + G13 Option 1 output-stage `masterGain` trim in `strudelRuntime.ts`.<br>- `P1d` implemented lossless v2→v3 migration (`strudel_studio_project_v3`, keeping `_v2` backup untouched, keyword role mapping, preserving `bank: ''` Dirt Default overrides caught in Carbon High contract review).<br>- `P1e` cut over UI/reducer/hooks/factory projects to v3, deleted temporary `*V3` bridges, removed silent mode switching (D4/G5), raised step cap to 256 (G6), added drum lanes + per-frame key + Loop/Grid controls, regenerated factory goldens, and verified horizontal drum lane layout in Chrome (`p1-sanity-1366.png`, zero console errors).<br>Verification: 10 test files, 98/98 tests passing, `npm run build` clean, Carbon High contract & merge reviews passed.<br>Model tier note: `flash_lite` needed escalation to `flash` on the large P1a cross-repo rename; `inherit` (Neon/Carbon High), `pro` (Carbon High), and `flash` (P1e cutover) all succeeded cleanly first try. | Orchestrator + Workers |
| 2026-12-06 | Phase P2 — Layout Shell completion (committed on `main`):<br>- Implemented resizable, collapsible 4-region shell (`useLayout.ts` + `prefs.ts` with `PANEL_LIMITS`: Explorer 220–420px / default 280px, Code 280–560px / default 360px, Sound Designer 160–420px / default 260px collapsible to 36px bar, Step Editor collapsible to 34px bar; first-load defaults Explorer/Sound Designer/Step Editor open, Code closed).<br>- Added `< 1280 px` responsive overlay drawers (one at a time with backdrop click to dismiss).<br>- Added Top Bar Undo/Redo buttons wired to `canUndo`/`canRedo`/`undo`/`redo`.<br>- Implemented per-frame multi-bar playhead (`src/engine/playhead.ts`, G12) honoring `loopBars`, `solo`/`muted`, `fast`/`slow`, `rev`, `palindrome`, and `earlyLate`, with bar indicator on multi-bar loops.<br>- Verification: 12 test files, 109/109 tests passing (including `tokens.test.ts`, `playhead.test.ts`, `useLayout.test.ts`), `npm run build` clean, screenshots verified at 1024, 1366, and 1920px (`docs/screenshots/p2/p2-1024.png`, `p2-1366.png`, `p2-1920.png`) with zero horizontal overflow and zero console errors.<br>- Model tier note: `flash` succeeded first try on both P2a layout shell and P2.2 responsive CSS; `inherit` (Neon High) handled independent reviews cleanly. |
| 2026-12-06 | Phase P2b Visual Refresh completed on main (P2b.1 palette & derived token engine + 33 WCAG contrast checks; P2b.2 full component & CSS restyle + role tokens; P2b.3 interactive Style Lab at ?lab & Help -> Style Lab; legacy frame.color QA fix; 4 screenshots at 1024/1366/1920 + ?lab; 14 test files / 122 tests passing). Model routing note: flash succeeded first try on P2b.1-P2b.3 implementation and inherit handled reviews cleanly. | Orchestrator (Neon High) / P2b workers |
| 2026-12-06 | Phase P3 — Roles, Presets, Add Frame & Macros completed on main (P3a role catalog for 10 roles, 31 presets across 9 roles, §6.2 starters, 6 role macros per role, offline synth fallback; P3b pinned + Add Frame 10-role popover with keyboard nav, frame preset dropdown, role-change confirm flow, collapse & </> MINI toggles, audition-on-create; P3c Sound Designer overhaul with 6 role macros, 8 tabs incl. Modulation overview & Frame tab, gesture coalescing for Movement/Crush; 4 screenshots at 1024/1366/1920 + Add Frame popover; 15 test files / 138 tests passing; awaiting user Listening Gate). Model routing note: flash handled P3a/P3b/P3c cleanly; inherit (Neon High) merge review caught 4 valuable edge cases (offline lane fallback, dynamic sample voice option, Movement macro undo coalescing, fixed role-picker popover). | Orchestrator (Neon High) / P3 workers |
| 2026-12-11 | Phase P4 — Explorer, Sound Index, Flagging, Search & Favourites completed on main:<br>- `S4` Sound map spike & manifest research (`docs/spikes/s4-soundmap-report.md`, G11 dead entries resolved).<br>- `P4a` Sound Index service (`soundIndex.ts`) indexing 71 drum kits, synths, and samples with async load subscription (`G14`).<br>- `P4b` Curated tagger (`soundTags.ts`) implementing 3-tier flagging (★ Best fit · ○ Compatible · Other), role recommendations, and chord progression presets.<br>- `P4c` Explorer UI (`Explorer.tsx`, `VirtualList.tsx`) with virtualised list (60 fps 2k rows), instant search + `/` shortcut, pinned `♥ Favorites` section, audition on click, double-click/Use apply, and robust drag-and-drop support (kit to frame, hit to lane, sound to `+ Add Frame`, off-role neutral badge).<br>- Screenshots saved under `docs/screenshots/p4/`.<br>- Test & build results: 18 test files, 160 tests passing, `npm run build` clean.<br>- Model tier notes: `flash` succeeded first try on S4, P4a, and P4c; `flash_lite` succeeded first try on P4b; `inherit` reviews passed cleanly. | Orchestrator + P4 workers |
| 2026-12-12 | Phase P5 — Input Layer, Perform Mode, Recording, Trial & Web MIDI completed on main:<br>- Spikes S1/S2/S3/S8 + Carbon High Checkpoint #2 timing architecture implemented (fixing `outputLatency` double-compensation, `+ clockDuration`, forward-wrap `pendingUntilCycle`, non-history maturation, `.velocity(...)` rule).<br>- `P5a` NoteEvent representation & prioritized `InputScopeManager`.<br>- `P5b` `PerformModeView`, static resolved `auditionHelper`, and top-bar metronome.<br>- `P5c` `recordingEngine` + Carbon High Checkpoint #3 (StrictMode `replace` purity, mid-take `takeBaseline` re-anchoring, count-in race, stale cell traits, and reload `pendingUntilCycle` stripping).<br>- `P5d` Trial (`try-it`) engine overlay.<br>- `P5e` `midiInput` service + `SettingsDialog` latency calibration & CC64 sustain pedal support.<br>- Verification: 24 test files / 228 tests passing, `npm run build` clean, 6 screenshots delivered under `docs/screenshots/p5/`.<br>- Model tier notes: `inherit` (Neon High) nailed S1/S2 spikes, P5c implementation, and reviews; `pro` (Carbon High) caught critical timing & StrictMode bugs; `flash` succeeded first try on P5a, P5b, P5d, P5e. | Orchestrator + P5 workers |
