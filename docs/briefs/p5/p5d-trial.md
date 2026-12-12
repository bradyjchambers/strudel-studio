# Brief: Task P5d — Trial ("Try-It" Candidate Overlay) (D9, §7.7)

## Goal
Implement the non-destructive **Trial ("Try-it")** feature so users can select any empty cell/lane slot (in normal Scene view or via `Tab` in Perform Mode), cycle through role-appropriate candidates with arrow keys (`←/→`, `↑/↓`) while hearing them in context in the live loop, then press `Enter` to commit as one undoable action or `Esc` (or selecting another slot) to cancel cleanly (§7.7, D9).

## Relevant Spec Excerpts (OVERHAUL.md §7.7, D9)
- **Trigger:** Select an empty cell/lane slot in Scene or press `Tab` in Perform Mode (finds the next empty slot after the playhead, or first empty slot). Shows a dashed Butter `"Trial"` outline.
- **Candidate axes by role:**
  - `drums` / `percussion`: `←/→` = hit sound in current bank order (`DRUM_HITS`), `↑/↓` = sample variant `:0 … :15`.
  - Melodic (`pitchInput === 'notes'`): `←/→` = semitone in effective key order (chromatic when `Free`), `↑/↓` = octave.
  - Melodic (`pitchInput === 'degrees'`): `←/→` = scale degree (`0..7`), `↑/↓` = octave.
  - `chords` / `pad` / `arp`: `←/→` = diatonic chord (`I..vii°`), `↑/↓` = chord quality (`triad` / `7th` / `sus` / `9th`).
  - `sampler`: `←/→` = slice index (`0..15`), `↑/↓` = source sample from `soundIndex`.
- **Non-persisted overlay:** `applyTrialOverlay(project, trialState)` overlays the candidate onto a cloned project fed into `compileProject` so the live re-eval pipeline plays it in context on every loop pass without polluting `history` or `localStorage`.
- **Audition + Throttle:** Max candidate cycling speed throttled to ~4/s (250 ms) to protect live re-eval, and audition the candidate immediately on change.
- **Commit / Cancel:** `Enter` commits as one undoable `UPDATE_CELL` action; `Esc` or selecting another cell cancels cleanly restoring exact previous state.

## Exact Files to Touch
1. `src/engine/trialEngine.ts` (new): pure state, candidate axes for all roles, `stepTrialCandidate(...)`, `findNextEmptySlot(...)`, `applyTrialOverlay(...)`.
2. `src/engine/__tests__/trialEngine.test.ts` (new): unit tests for all role axes, key-order vs chromatic Free key, chord qualities, non-mutating overlay, `findNextEmptySlot`, and commit/cancel behaviour.
3. `src/components/FrameRow.tsx`, `src/components/PerformModeView.tsx`, `src/App.tsx`, `src/styles/studio.css`: wire Trial state, `Tab` / `Arrow*` / `Enter` / `Esc`, dashed Butter `"Trial"` outline + compact inline Trial bar (`←/→` candidate, `↑/↓` variation, `Enter` Keep, `Esc` Cancel), and audition on change throttled at 250 ms.

Run `npm test` and `npm run build` before finishing.
