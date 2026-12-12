# P5 Timing, Maturation, Audition & Velocity Architecture (S1, S2, S3, S8)

## 1. `eventTimeMs -> compensatedAudioTime -> cyclePos -> quantizedStep`

### Clock & Latency Math (Fixing S2 Double-Compensation & `clock.duration`)
- **Scheduler constants:** `Cyclist` (`cyclist.mjs:107`) triggers `onSchedule(hap, targetTime + scheduler.latency)`. `strudelRuntime.ts:255` passes `latency: 0.2`, which `repl.mjs:38-55` drops, so read `schedulerLatency = repl.scheduler?.latency ?? 0.1` (`0.1s`). `Cyclist.now()` (`cyclist.mjs:157`) computes `lastBegin + (ctx.currentTime - lastTick - clock.duration) * cps`, lagging `targetTime` by `clockDuration = repl.scheduler?.clock?.duration ?? 0` (`0.05s` on `Cyclist`).
- **`heardAudioTime` (`ctx.currentTime` of audio exiting speakers at `eventTimeMs`):**
  1. **Primary (`ts = ctx.getOutputTimestamp?.()`, valid if `ts.contextTime > 0 && ts.performanceTime > 0`):**
     `ts.contextTime` already shifts from `ctx.currentTime` to speaker-output time (removing hardware `outputLatency + baseLatency`):
     `heardAudioTime = ts.contextTime + (eventTimeMs - ts.performanceTime) / 1000`
     **Do NOT** subtract `prefs.input.latencyMs` (`150ms` default in `prefs.ts`) or `ctx.outputLatency` here—doing so double-compensates DAC latency. Only subtract an explicit user `inputTrimMs` (`0ms` default, e.g. Bluetooth/MIDI trim) if introduced.
  2. **Fallback (`ts` unsupported or zero):**
     `renderAtEvent = ctx.currentTime + (eventTimeMs - performance.now()) / 1000`
     `hwLatencySec = (ctx.outputLatency || 0) + (ctx.baseLatency || 0)`
     `heardAudioTime = renderAtEvent - (hwLatencySec > 0 ? hwLatencySec : prefs.input.latencyMs / 1000)`
     *(In explicit manual-calibration mode, use `renderAtEvent - prefs.input.latencyMs / 1000` and skip `getOutputTimestamp` / `hwLatencySec`.)*
- **Compensated target time & cycle position:**
  `ctxNow = ctx.currentTime`
  `compensatedAudioTime = heardAudioTime - schedulerLatency`
  `cyclePos = scheduler.now() + (compensatedAudioTime - ctxNow + clockDuration) * scheduler.cps`
  *(Adding `+ clockDuration` cancels `- clock.duration` in `Cyclist.now()`, removing the `-50ms` early bias.)*

### Cycle -> `(barIndex, stepIndex)` with 40% Forward Rounding
For `loopBars` (`1 | 2 | 4 | 8`), `stepsPerBar`, and `totalSteps = Math.min(256, loopBars * stepsPerBar)`:
- `rawStep = (cyclePos / loopBars) * totalSteps`
- `wrappedStep = ((rawStep % totalSteps) + totalSteps) % totalSteps`
- `baseStep = Math.floor(wrappedStep)`, `stepFrac = wrappedStep - baseStep`
- `stepIndex = (stepFrac >= 0.6 ? baseStep + 1 : baseStep) % totalSteps`
- `barIndex = Math.floor(stepIndex / stepsPerBar)` *(computed post-wrap so rounding forward on step `totalSteps - 1` lands on `barIndex = 0, stepIndex = 0`)*.

## 2. `pendingUntilCycle` Commit & Cycle-Boundary Maturation (D11)

- **Lookahead vs `targetHitCycle`:** `zyklus.mjs:35` advances `lastEnd` up to `0.2s` (`+ 0.05s` clock duration `+ 0.05s` live-eval throttle -> budget `0.35s`, i.e. `0.35 * cps` cycles) ahead of `now()`. From the hit:
  `roundedAbsStep = Math.floor(rawStep) + (stepFrac >= 0.6 ? 1 : 0)`
  `targetHitCycle = (roundedAbsStep / totalSteps) * loopBars`, `nextPassCycle = targetHitCycle + loopBars`.
- **Commit threshold:** Let `effectiveLoopCycles = loopBars / speedFactor` (`speedFactor = (tf.fast || 1) / (tf.slow || 1)`):
  `holdCycles = effectiveLoopCycles <= 0.35 * cps ? 0.5 * effectiveLoopCycles : Math.min(0.5, effectiveLoopCycles - 0.35 * cps)`
  `pendingUntilCycle = targetHitCycle + holdCycles` *(equals `targetHitCycle + 0.5` for standard `speedFactor = 1, bpm <= 240`)*.
  - **Near end of cycle `C` (`3.9375`):** suppressed through `4.4375` (no double-trigger); matures at `4.4375`, `0.5` cycles before `nextPassCycle = 4.9375`.
  - **Forward-wrap into step `0` of `C+1` (`targetHitCycle = 4.0`):** suppressed through `4.50` (never double-triggers at `4.0`); matures at `4.50`, `0.5` cycles ahead of `5.0` so `evaluate(code, true)` lands well before `Cyclist` lookahead queries `5.0`.
- **Maturation lifecycle (0 extra Undo steps):**
  1. `RECORD_NOTE` pushes 1 Undo step with `cell.pendingUntilCycle` set. When `hasPendingCells(project)` and `playing`, `useProject` compiles via `compileProject(project, { currentCycle: strudelRuntime.getCycleNow() })`, emitting `'~'` while `currentCycle < pendingUntilCycle` (`compiler.ts:133-138`).
  2. Each `useRuntime` rAF tick (unquantized `getCycleNow()`) checks `cycleNow >= earliestPendingUntilCycle` and dispatches a **non-history** `historyReducer` action `MATURE_PENDING_CELLS` (clears matured `pendingUntilCycle` on `present` without pushing `past` or wiping `future`).
  3. On `strudelRuntime.stop()`, dispatch non-history `CLEAR_PENDING_CELLS` stripping `pendingUntilCycle` across `present`, `past`, and `future` so stopped/undone cells never stay silent on restart.
  4. Maturation flips `compiledCode` (`'~'` -> note) and calls `updatePatternLive(compiledCode)` -> `evaluate(code, true)`. `Cyclist.setPattern` preserves phase without resetting `checkpoint`/`lastEnd` (`cyclist.mjs:189-198`, `repl.mjs:271`), so `nextPassCycle` plays seamlessly.

## 3. Final S3 & S8 Decisions

- **S3 (Audition):** Confirm **G10**. Keep `strudelRuntime.audition(params, durationSec)` calling `superdough(params, ctx.currentTime + 0.03, durationSec)` with static scalar `FrameParams` (including optional `velocity` in `0..1`); do not run `Pattern`/transpiler evaluation for one-shot previews.
- **S8 (`.velocity(...)` Emission Rule):**
  - Emit `.velocity("...")` on a lane (`compileLane`) or non-lane frame (`compileFrame`) **only when** `!useRawMini && !euclid.enabled` AND at least one active, non-pending cell has finite `velocity` with `Math.abs(clamp01(cell.velocity) - 1) > 0.01`. Otherwise emit nothing (all factory goldens remain byte-for-byte untouched).
  - Build the velocity mini-string with the exact same loop & `@len` rest-consumption logic as `compileCellsMini` (`1` on rests/inactive/pending/unset, `fmt(clamp(v, 0, 1), 2)` with `@len` on active cells) and append **before** `.slow(loopBars)` and transforms so velocities stay time-aligned.
