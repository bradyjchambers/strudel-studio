# Brief: Task P5e — Web MIDI & Latency Calibration Settings Dialog (D10, §7.8)

## Goal
Implement Web MIDI input (`src/input/midiInput.ts`) and the Top Bar `⚙` **Settings Dialog** (`src/components/SettingsDialog.tsx`) with 8-click tap-test Latency Calibration, manual latency slider (`-200..+400 ms`), MIDI device connection/hot-plug, and persisted input preferences (`strudel_studio_prefs_v1`).

## Relevant Spec Excerpts (OVERHAUL.md §7.8, D10)
- **Web MIDI (`src/input/midiInput.ts`):**
  - Feature-detect `navigator.requestMIDIAccess`.
  - Enumerate MIDI input devices (`id`, `name`), handle `onstatechange` hot-plug auto-reconnect, and persist preferred `midiDeviceId` via `updatePrefs({ input: { midiDeviceId } })`.
  - Parse `noteon` (status `0x90..0x9F`, vel > 0), `noteoff` (`0x80..0x8F` or `0x90..0x9F` with vel 0), and CC64 sustain (`0xB0..0xBF`, controller `64`, value >= 64 held / < 64 released) across all channels into `NoteEvent` / `SustainEvent`.
  - Pad mapping for Drums/Percussion/Sampler: MIDI notes `36..51` -> `padIndex` `0..15` (GM drum convention); melodic roles: MIDI note numbers directly.
- **Settings Dialog (`src/components/SettingsDialog.tsx`):**
  - Opened via Top Bar `⚙` button (activates `modal` scope; `Esc` closes).
  - **Latency Calibration:**
    - `"Start 8-Click Tap Test"` at 100 BPM (uses `playClick` / `playMetronomeClick`): user taps `Space` or `"Tap"` button on each beat; computes median offset in ms (`computeMedianLatencyOffsetMs`) -> saves `latencyMs` to prefs.
    - Manual slider `-200 .. +400 ms` + numeric readout + `"Reset"` button (resets to `(ctx.outputLatency + ctx.baseLatency) * 1000` when > 0, else `150 ms`).
  - **MIDI Section:**
    - If `navigator.requestMIDIAccess` is supported: `"Connect MIDI"` button, device selector dropdown, live connection badge.
    - If unsupported (e.g. Firefox/Safari): hide `"Connect MIDI"` button and show `"MIDI needs Chrome or Edge"`.
  - **Recording Defaults:** Record Mode (`Fill Rests` / `Overdub` / `Replace`) and Count-in toggle synced with `prefs.input`.
- **Perform Mode Integration:**
  - MIDI `NoteEvent`s and `SustainEvent`s route into Perform Mode's audition + recording engine (`handlePerformMidiNoteEvent` / `handlePerformSustainEvent`).
  - Perform Mode Record bar displays live Input badge: `⌨ Keyboard` or `🎹 <MIDI device name>`.

## Exact Files to Touch
1. `src/input/midiInput.ts` (new)
2. `src/input/__tests__/midiInput.test.ts` (new)
3. `src/components/SettingsDialog.tsx` (new)
4. `src/App.tsx`, `src/components/PerformModeView.tsx`, `src/styles/studio.css` (token-only CSS, zero hard-coded colours)

Run `npm test` and `npm run build` before finishing.
