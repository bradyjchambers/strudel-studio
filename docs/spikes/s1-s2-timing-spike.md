# Spike Report: P5 Timing, Double-Trigger, Audition & Velocity (S1, S2, S3, S8)

## S1: Double-Trigger & Phase Continuity on `evaluate(code, true)`
- **Update path:** `src/engine/strudelRuntime.ts:298,346` -> `node_modules/@strudel/web/web.mjs:101-103` -> `node_modules/@strudel/core/repl.mjs:260-312` -> `setPattern()` (`repl.mjs:126-131`) -> `scheduler.setPattern(pat, autostart)` (`node_modules/@strudel/core/cyclist.mjs:189-194`).
- **Phase continuity:** When `this.started === true`, `Cyclist.setPattern` only reassigns `this.pattern = pat` (`cyclist.mjs:190`). It does not reset `checkpoint`, `lastTick`, `lastBegin`, `lastEnd`, or `num_ticks_since_checkpoint`, so `scheduler.now()` (`cyclist.mjs:153-159`) preserves cycle phase without jumping. `setCpm()` (`repl.mjs:156-159` -> `cyclist.mjs:195-201`) returns early without resetting `num_ticks_since_checkpoint` when `cps` is unchanged.
- **Lookahead & actual latency:** `createClock()` (`node_modules/@strudel/core/zyklus.mjs:17-46`) ticks every `interval = 0.1s` with `duration = 0.05s`, `overlap = 0.1s`, and `lookahead = t + 0.2s` (`zyklus.mjs:35`). **Important discrepancy:** `strudelRuntime.ts:255` passes `latency: 0.2` to `initStrudel`, but `repl.mjs:38-55,84-98` does not forward `latency` to `Cyclist`, so `scheduler.latency` is actually `0.1s` (`cyclist.mjs:18,42`).
- **Double-trigger & `pendingUntilCycle`:** `Cyclist` queries `[lastEnd, end]` monotonically (`cyclist.mjs:56-76`), so already-queried haps never double-trigger. However, `lastEnd` is up to `0.2s` ahead of `now()`, so adding a cell mid-cycle can miss or late-fire haps near the lookahead boundary. `src/engine/compiler.ts:133-138` emits `'~'` while `opts.currentCycle < cell.pendingUntilCycle` (`Math.floor(cycleNow) + 1`), guaranteeing silence for the rest of the current cycle regardless of lookahead.

## S2: `eventTimeMs -> cyclePosition` Mapping
- **Clock domain:** `webaudioRepl` (`node_modules/@strudel/webaudio/webaudio.mjs:223`) sets `getTime: () => audioContext.currentTime`. `Cyclist.now()` (`cyclist.mjs:153-159`) computes `this.lastBegin + (this.getTime() - this.lastTick - this.clock.duration) * this.cps`.
- **Scheduling offset:** `Cyclist` triggers `onSchedule(hap, targetTime + this.latency, ...)` (`cyclist.mjs:107`), so audio plays `scheduler.latency` (`0.1s`) after `targetTime`.
- **Exact formula (`eventTimeMs` in `performance.now()` ms -> `cyclePosition`):**
  1. Read `ts = ctx.getOutputTimestamp()`
  2. Primary (`ts.contextTime > 0 && ts.performanceTime > 0`):
     `audioTimeAtEvent = ts.contextTime + (eventTimeMs - ts.performanceTime) / 1000`
  3. Fallback (unsupported or `ts.contextTime === 0 || ts.performanceTime === 0`):
     `audioTimeAtEvent = ctx.currentTime + (eventTimeMs - performance.now()) / 1000 - (ctx.outputLatency || ctx.baseLatency || 0)`
  4. Compensate scheduler latency (read dynamically via `repl.scheduler?.latency ?? 0.1`):
     `compensatedAudioTime = audioTimeAtEvent - schedulerLatency`
  5. Map to cycle position:
     `cyclePosition = scheduler.now() + (compensatedAudioTime - ctx.currentTime) * scheduler.cps`

## S3: Audition LFO / Transform Feasibility
- **Finding:** `strudelRuntime.ts:375-386` calls `superdough(params, ctx.currentTime + 0.03, durationSec)`. `node_modules/superdough/superdough.mjs:490-512,598-625` only consumes resolved static scalar/string fields—it cannot evaluate `@strudel/core` `Signal` LFOs (`sine.range(...)`) or pattern transforms (`.every`, `.off`).
- **Decision:** Confirm G10 fallback. Keep `audition()` passing static resolved `FrameParams` to `superdough`; do not run a `Pattern`/transpiler evaluation for one-shot previews.

## S8: `.velocity(...)` Support
- **Finding:** Supported on `note()`, `n()`, and `s()` patterns via `Pattern.prototype.velocity` / `.vel` (`node_modules/@strudel/core/controls.mjs:535-547`: `registerControl('velocity', 'vel')`).
- **Superdough scaling:** `node_modules/superdough/superdough.mjs:208,605,620,622` defaults `velocity: 1`, applies `velocity = applyGainCurve(velocity)` (default identity `val => val` at `superdough.mjs:71-75`), and multiplies `gain *= velocity`.
- **Mini-notation:** Expects `0..1` space-separated mini-notation strings (e.g. `.velocity("0.8 1 0.5")`, `controls.mjs:545`).
