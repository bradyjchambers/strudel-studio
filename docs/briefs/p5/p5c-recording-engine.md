# Brief: Task P5c — Recording Engine, Pending Maturation & Velocity Compile (Checkpoint #3)

## Goal
Implement the complete Phase P5 recording engine (`src/engine/recordingEngine.ts`), exact S1/S2/S8 timing & velocity compilation per Carbon High's locked specification (`docs/spikes/s1-s2-timing-architecture.md`), non-history pending-cell maturation (`src/state/historyReducer.ts` / `src/state/projectReducer.ts`), and full live recording + takes UI wiring in `PerformModeView.tsx`, `useProject.ts`, `useRuntime.ts`, and `App.tsx`.

## Locked Architecture Reference
Follow `docs/spikes/s1-s2-timing-architecture.md` **verbatim** for:
1. **`eventTimeMs -> compensatedAudioTime -> cyclePos -> quantizedStep`:**
   - Primary (`ts = ctx.getOutputTimestamp?.()`, valid if `ts.contextTime > 0 && ts.performanceTime > 0`):
     `heardAudioTime = ts.contextTime + (eventTimeMs - ts.performanceTime) / 1000` (do NOT subtract `latencyMs` or `outputLatency` here!).
   - Fallback (`ts` unsupported or zero):
     `renderAtEvent = ctx.currentTime + (eventTimeMs - performance.now()) / 1000`
     `hwLatencySec = (ctx.outputLatency || 0) + (ctx.baseLatency || 0)`
     `heardAudioTime = renderAtEvent - (hwLatencySec > 0 ? hwLatencySec : latencyMs / 1000)`
   - Explicit manual-calibration mode (`manualCalibration?: boolean`):
     `heardAudioTime = renderAtEvent - latencyMs / 1000`
   - `compensatedAudioTime = heardAudioTime - schedulerLatency` (`repl.scheduler?.latency ?? 0.1`)
   - `cyclePos = schedulerNow + (compensatedAudioTime - ctxNow + clockDuration) * cps`
   - 40% forward rounding (`stepFrac >= 0.6` rounds forward, wrapping modulo `totalSteps`).
2. **`pendingUntilCycle` Commit & Maturation Lifecycle (D11):**
   - Compute `roundedAbsStep`, `targetHitCycle`, `holdCycles`, `pendingUntilCycle = targetHitCycle + holdCycles` per §2 of `docs/spikes/s1-s2-timing-architecture.md`.
   - When `hasPendingCells(project)` and `playing`, `useProject` compiles with `{ currentCycle: strudelRuntime.getCycleNow() }`.
   - `useRuntime` rAF loop checks `cycleNow >= earliestPendingUntilCycle` and dispatches non-history `MATURE_PENDING_CELLS` (clears expired `pendingUntilCycle` on `present` without pushing `past` or wiping `future`).
   - On `strudelRuntime.stop()`, dispatch non-history `CLEAR_PENDING_CELLS` stripping `pendingUntilCycle` across `present`, `past`, and `future`.
3. **S8 `.velocity(...)` Compile Rule (`src/engine/compiler.ts`):**
   - Emit `.velocity("...")` on a lane (`compileLane`) or non-lane frame (`compileFrame`) **only when** `!useRawMini && !euclid.enabled` AND at least one active, non-pending cell has finite `velocity` with `Math.abs(clamp01(cell.velocity) - 1) > 0.01` (or `> 0.01` from default `1` — note: check `0.8` keyboard hits vs `1.0` default so factory goldens with `velocity === undefined` emit NOTHING!).
   - Append `.velocity("...")` **before** `.slow(loopBars)` and transforms.

## Exact Files to Touch
1. `src/engine/recordingEngine.ts` (new):
   - Pure timing functions: `computeCyclePositionFromEvent(...)`, `quantizeCycleToStep(...)`, `computePendingUntilCycle(...)`, `computeHeldStepLength(...)`.
   - Pure recording cell writers: `applyRecordedNoteOn(...)`, `applyRecordedNoteLength(...)` supporting:
     - `fillRests` (default: write only if target cell is empty/inactive)
     - `overdub` (adds to existing cell: lane cell activated for drums/percussion; note appended cleanly into stack for melodic; sampler overwrites/activates)
     - `replace` (first hit on a cell in a take clears it and writes the new one)
   - Take manager helpers: `createTakeRecord(...)` (arm->disarm merges all loop passes into 1 take, keeps last 5 takes `{ id, timestamp, noteCount, frameId }`, and commits as a **single undoable snapshot** so `Backspace` / `Ctrl+Z` / `[Undo take]` removes the entire take!).
   - Optional 1-bar Count-in state machine (`countIn` enabled -> plays 1 bar of metronome clicks before arming/writing notes).
2. `src/engine/compiler.ts`:
   - Add S8 `.velocity(...)` emission helper matching `compileCellsMini` length/`@len` rest consumption, keeping all 15 factory goldens 100% unchanged.
3. `src/engine/strudelRuntime.ts`:
   - Export `getTimingContext(): TimingContextSnapshot` reading `audioCtx`, `getOutputTimestamp()`, `repl.scheduler?.now()`, `repl.scheduler?.cps`, `repl.scheduler?.latency`, `repl.scheduler?.clock?.duration`.
4. `src/state/projectReducer.ts` & `src/state/historyReducer.ts`:
   - Add `APPLY_LIVE_PROJECT` (or `BEGIN_TAKE` / `RECORD_STEP` / `COMMIT_TAKE`) so an armed take updates `present` live during recording and pushes **exactly 1 undo step** for the entire take on disarm/commit!
   - Add non-history `MATURE_PENDING_CELLS` (only clears `pendingUntilCycle <= currentCycle` on `present`) and `CLEAR_PENDING_CELLS` (strips `pendingUntilCycle` across `present`, `past`, `future`).
5. `src/hooks/useProject.ts`, `src/hooks/useRuntime.ts`, `src/components/PerformModeView.tsx`, `src/App.tsx`:
   - Wire `Arm` (`Enter` / button), `recordMode` (`Fill Rests`/`Overdub`/`Replace`), `countIn` checkbox, `[Undo take]` (`Backspace` / button), last-5 Takes list, held-note `noteOff` length tracking, and `MATURE_PENDING_CELLS` / `CLEAR_PENDING_CELLS`.
6. `src/engine/__tests__/recordingEngine.test.ts` (new):
   - Unit tests for timing/latency math (both `getOutputTimestamp` and fallback), 40% forward quantisation + loop wrap, `pendingUntilCycle` forward-wrap edge cases, `fillRests` / `overdub` / `replace`, held-note length, take merge & single-unit undo, velocity compile rule, AND a **scripted 8-loop synthetic `NoteEvent` E2E test** proving zero double-triggers!

Run `npm test` and `npm run build` before finishing.
