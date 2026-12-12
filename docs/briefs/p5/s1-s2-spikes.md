# Brief: Phase P5 Spikes S1, S2, S3 & S8 — Scheduler Timing, Double-Trigger, Audition & Velocity

## Goal
Inspect `node_modules/@strudel/core`, `node_modules/@strudel/webaudio`, `node_modules/superdough`, `src/engine/strudelRuntime.ts`, and `src/engine/compiler.ts` to answer 4 technical questions before Carbon High locks the P5 timing architecture:

1. **S1 (Double-trigger & Phase continuity on `evaluate(code, true)`):**
   - How does `evaluate(code, true)` update the active pattern on `Cyclist` (`scheduler.setPattern`)?
   - Does it preserve `scheduler.now()` / cycle phase without jumping?
   - If we add a cell mid-cycle, can `Cyclist`'s tick/lookahead (`latency: 0.2`) double-trigger or fire a late hap within the lookahead window? How does `pendingUntilCycle = Math.floor(cycleNow) + 1` prevent that?
2. **S2 (`eventTimeMs -> cyclePosition` mapping):**
   - Inspect `Cyclist.now()`, `Cyclist.cps`, `AudioContext.currentTime`, `AudioContext.getOutputTimestamp()` (`contextTime`, `performanceTime`), and Strudel's `latency: 0.2` lookahead.
   - Derive the exact formula mapping `eventTimeMs` (`performance.now()` domain) -> `compensatedAudioTime` -> `cyclePosition`, plus a clean fallback when `getOutputTimestamp()` returns `0` or is unsupported.
3. **S3 (Audition LFO/Transform feasibility):**
   - Can `audition()` cheaply reuse a frame's LFOs/transforms, or should we confirm the G10 fallback (static resolved `FrameParams` via `superdough`)?
4. **S8 (`.velocity(...)` support):**
   - Does `.velocity("...")` exist in `@strudel/core` / `superdough` controls (`gain`/`velocity` scaling) on `note()`, `n()`, and `s()` patterns, and what mini-notation does it expect (e.g. `0.8 1 0.5`)?
