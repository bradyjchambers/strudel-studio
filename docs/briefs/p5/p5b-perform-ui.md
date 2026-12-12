# Brief: Task P5b — Perform Mode UI Shell, Resolved-Param Audition & Metronome

## Goal
Build the Perform Mode full-takeover UI (`src/components/PerformModeView.tsx`), resolved-parameter audition helper (`src/engine/auditionHelper.ts`), WebAudio metronome (`src/engine/metronome.ts`), and Top Bar **Perform**, **Metronome**, and **Settings (`⚙`)** buttons (`src/components/TopTransportBar.tsx`), wired into `src/App.tsx` so users can play pads/keys/chords/slices live with instant sound while other frames keep playing (§7.5, §7.6, §7B.5, G10).

## Relevant Spec Excerpts (OVERHAUL.md §7.5, §7.6, §7B.5, S3, G10)
- **Entry & Exit:** Top Bar **Perform** button or `P` key (selects first frame if none selected); Exit via `Esc` or **Perform** / `Exit (Esc)` button. Never persisted (always starts `false`).
- **Takeover Layout (§7.5, §7B.5):**
  - Explorer, Code, and Scene's other frames collapse smoothly (200 ms, no content loss; disabled under `prefers-reduced-motion`).
  - Selected frame's role colour (`roleColorToken(frame.role)`) accents the Perform Mode takeover.
  - Header: `PERFORM — <Frame name> · <Role> · Key: <effective key>`, G10 help tooltip (`AUDITION_LIMITATION_NOTE`: audition uses static resolved params; LFOs/transforms apply on loop playback), `Scene Mix` toggle button, and `Exit (Esc)` button.
  - Compact right-edge **"Scene mix"** drawer: lists all frames with Mute (`M`) / Solo (`S`) toggles so other frames keep playing and can be muted/soloed live.
  - **Loop strip:** selected frame's cells (or active lane cells for drum/percussion frames) with live playhead, pending-cell dashed outline, and Trial highlight support.
  - **Input surface (large, keyboard + pointer/touch, 300 ms role-colour hit glow):**
    - `drums` / `percussion`: 4×4 pad grid (`Z/X/C/V` bottom row -> `1/2/3/4` top row). Maps frame `lanes` in order first, then fills remaining slots up to 12 with `DEFAULT_DRUM_PAD_SOUNDS`. Supports dragging an Explorer sound (`explorer-sound`) onto a pad to assign/create a lane.
    - `bass` / `lead` with `pitchInput === 'notes'`: 2-octave piano keyboard (`A W S E D F T G Y H U J K O L P ;`), with in-key keys tinted when `frameKey.mode !== 'free'`, plus `Z` / `X` octave −/+1 controls.
    - `lead` with `pitchInput === 'degrees'`: 8 degree pads (`A–K`) + octave-up row (`Q–I`) + `Z` / `X` octave controls.
    - `chords` / `pad` / `arp`: 7 diatonic chord pads (`A S D F G H J` = `I..vii°` in effective key; `Shift` = 7th, `Alt` = inversion up) + `Z` / `X` octave controls.
    - `sampler`: 4×4 slice pad grid (`0..15`).
    - `texture` / `custom`: trigger pad(s) for instant audition.
  - **Macro strip:** the selected role's 6 macros (`RotaryKnob`s, live tweakable, matching `DeviceChainRack.tsx`).
  - **Record bar:** `[● Arm]` button, Mode selector (`Fill Rests` / `Overdub` / `Replace`), `Count-in` checkbox, `[Undo take]` button, `[Trial]` toggle button, last-5 Takes list placeholder, Input badge (`⌨ Keyboard` / `🎹 <MIDI name>`). (Recording & Trial engine state wired in P5c/P5d; keep clean props/callbacks ready!)
- **Resolved-Param Audition (`src/engine/auditionHelper.ts`):**
  - `buildAuditionParams(frame, opts)`: builds complete static `superdough(...)` payload from `frame.params` + optional `{ note, notes, sound, bank, sliceIndex, sliceCount, lane, velocity }` (applying `gain * velocity`, `bank`, `lpf/lpq/hpf/hpq/bpf/vowel/lpenv/lpa/lpd`, `attack/decay/sustain/release`, `shape/distort/crush/coarse`, `room/size/delay/delaytime/delayfeedback`, `pan`, `speed`, `detune`, `fm/fmh`).
  - For chords (`notes` array), trigger each note via `strudelRuntime.audition(...)` cleanly.
- **Metronome (`src/engine/metronome.ts`):**
  - `playMetronomeClick(ctx, accent, when?)`: crisp WebAudio sine/triangle click (higher pitch on beat 1).
  - Lightweight beat scheduler that ticks while `playing && metronomeEnabled`, reading `strudelRuntime.getCycleNow()` / `AudioContext` cleanly. Export `playMetronomeClick` so P5e Latency Calibration can reuse it.

## Exact Files to Touch
1. `src/engine/auditionHelper.ts` (new)
2. `src/engine/__tests__/auditionHelper.test.ts` (new)
3. `src/engine/metronome.ts` (new)
4. `src/engine/strudelRuntime.ts` (expose `getAudioContextSafe()` / `playClick(accent, when?)` if helpful)
5. `src/components/PerformModeView.tsx` (new)
6. `src/components/TopTransportBar.tsx` (add Perform, Metronome, Settings `⚙` buttons)
7. `src/App.tsx` (wire `performModeOpen`, `metronomeEnabled`, `P`/`Esc`/instrument key events -> audition, `Scene mix` mute/solo, and `Settings` stub button)
8. `src/styles/studio.css` (token-only CSS — zero hard-coded `#hex`/`rgb`/`hsl`)

Run `npm test` and `npm run build` before finishing.
