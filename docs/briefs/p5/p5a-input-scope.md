# Brief: Task P5a — Input Layer & Input Scope Manager

## Goal
Create the abstracted `NoteEvent` / `SustainEvent` layer (`src/input/noteEvents.ts`), locked physical `KeyboardEvent.code` instrument mappings (§7.6), and prioritized `InputScopeManager` (`text > modal > perform > scene`) replacing the flat key handler in `src/hooks/useShortcuts.ts` (G7, D10, §7.6, §7.8).

## Relevant Spec Excerpts (OVERHAUL.md §7.5, §7.6, §7.8, G7, D10)
- **Normalized `NoteEvent` & `SustainEvent` (`src/input/noteEvents.ts`):**
  - `NoteEvent`: `{ kind: 'on' | 'off'; note?: number; padIndex?: number; velocity: number; timestamp: number; source: 'keyboard' | 'midi' | 'pointer' }`
  - `SustainEvent`: `{ kind: 'sustain'; held: boolean; timestamp: number; source: 'midi' | 'keyboard' }`
  - Physical `KeyboardEvent.code` maps (ignoring `e.repeat`), computer keyboard velocity = `0.8`:
    - **4×4 Pads (Drums, Percussion, Sampler):**
      - Row 1 (bottom): `KeyZ` (0), `KeyX` (1), `KeyC` (2), `KeyV` (3)
      - Row 2: `KeyA` (4), `KeyS` (5), `KeyD` (6), `KeyF` (7)
      - Row 3: `KeyQ` (8), `KeyW` (9), `KeyE` (10), `KeyR` (11)
      - Row 4 (top): `Digit1` (12), `Digit2` (13), `Digit3` (14), `Digit4` (15)
    - **Piano (`notes`):** `KeyA, KeyW, KeyS, KeyE, KeyD, KeyF, KeyT, G->KeyG, Y->KeyY, H->KeyH, U->KeyU, J->KeyJ, K->KeyK, O->KeyO, L->KeyL, P->KeyP, Semicolon` = semitones 0..16 from `(octave + 1) * 12` (so octave 4 C = MIDI 60); `KeyZ` = octave −1, `KeyX` = octave +1.
    - **Degrees (`degrees`):** `KeyA, KeyS, KeyD, KeyF, KeyG, KeyH, KeyJ, KeyK` = degrees 0..7; `KeyQ, KeyW, KeyE, KeyR, KeyT, KeyY, KeyU, KeyI` = degrees 7..14 (octave up); `KeyZ`/`KeyX` = octave −/+1.
    - **Chords (`chords`/`pad`/`arp`):** `KeyA, KeyS, KeyD, KeyF, KeyG, KeyH, KeyJ` = diatonic chord indices 0..6 (`I..vii°`); `Shift` = add 7th, `Alt` = inversion up; `KeyZ`/`KeyX` = octave −/+1.
  - Export `DEFAULT_DRUM_PAD_SOUNDS` (12 hits: `['bd','sd','cp','hh','oh','rim','lt','mt','ht','cb','rd','cr']`), `midiNoteToStrudelName(midi)`, `strudelNameToMidiNote(name)`, and `mapKeyboardCodeToPerformInput(code, role, pitchInput, octave, modifiers)`.
- **Input Scope Manager (`src/input/inputScopeManager.ts`):**
  - Scopes in strict priority order: `'text' | 'modal' | 'perform' | 'scene'`.
  - **`text`:** only `Escape` (if `modalOpen` or `performModeOpen`, handled cleanly by caller/close; otherwise blurs/ignored). Blocks all other keys.
  - **`modal`:** blocks all `scene` and `perform` keys except `Escape` (`CLOSE_MODAL`).
  - **`perform`:**
    - Control keys: `Space` (`TOGGLE_PLAY`), `Enter` (`TOGGLE_ARM`), `Backspace` (`UNDO_TAKE`), `Escape` (`EXIT_PERFORM`), `Tab` (`TOGGLE_TRIAL`), `BracketLeft` (`LOOP_BARS_DEC`), `BracketRight` (`LOOP_BARS_INC`), `ArrowLeft/Right/Up/Down` (`TRIAL_NAV`), `Ctrl/Cmd+Z` (`UNDO`), `Ctrl/Cmd+Shift+Z` (`REDO`).
    - Instrument keys (any key mapped for the active Perform role/pitchInput, plus `KeyZ`/`KeyX` octave shift) are claimed by `perform` (`PERFORM_INSTRUMENT_KEY` / `PERFORM_OCTAVE_SHIFT`) and NEVER leak to `scene` (e.g., `1–4` in pad mode won't trigger Snapshots!).
  - **`scene`:** preserves all existing shortcuts (`Escape` -> `HUSH`, `Ctrl/Cmd+Z` -> `UNDO`, `Ctrl/Cmd+Shift+Z` / `Ctrl+Y` -> `REDO`, `Space` -> `TOGGLE_PLAY`, `Delete`/`Backspace` -> `CLEAR_SELECTED_CELL`, `1–6` -> `TRIGGER_SNAPSHOT`, `/` -> `FOCUS_EXPLORER_SEARCH`), PLUS `KeyP` (unmodified) -> `ENTER_PERFORM`.

## Exact Files to Touch
1. `src/input/noteEvents.ts` (new)
2. `src/input/inputScopeManager.ts` (new)
3. `src/hooks/useShortcuts.ts` (update to delegate to `inputScopeManager`, keeping `resolveShortcutAction`, `classifyShortcutTarget`, `ShortcutContext`, `ShortcutAction` backward-compatible for existing tests + adding Perform/Modal callbacks)
4. `src/input/__tests__/noteEvents.test.ts` (new)
5. `src/input/__tests__/inputScopeManager.test.ts` (new)
6. `src/hooks/__tests__/useShortcuts.test.ts` (expand with `P` -> `ENTER_PERFORM` and modal/perform scope coverage)

Do not touch UI components yet (P5b will wire Perform Mode UI). Run `npm test` and `npm run build` before finishing.
