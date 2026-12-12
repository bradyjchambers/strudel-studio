# Brief: Phase P6 Spikes S6 & S7 — `.arp()` and `.slice/.splice/.chop/.loopAt/.fit()` in `@strudel/web@^1.4.0`

## Goal
Inspect `node_modules/@strudel/pattern/pattern.mjs`, `node_modules/@strudel/core/controls.mjs`, and `node_modules/superdough/superdough.mjs` to lock exact compilation semantics for:

1. **Spike S6 (`.arp()` & multi-bar `.slow(loopBars)`):**
   - Inspect `arp` / `arpWith` (`@strudel/pattern/pattern.mjs:1053-1094`):
     - How does `.arp(indices)` combine with `note("...")` stacked chords (`[c3,eb3,g3]`) and `.slow(loopBars)`?
     - Specifically: if a 2-bar `note("[c3,eb3,g3] [f3,ab3,c4]").slow(2).arp("0 1 2 3")` vs `note("[c3,eb3,g3] [f3,ab3,c4]").arp("0 1 2 3").slow(2)` is evaluated, what is the `whole` span of each congruent chord hap, and how does `innerJoin()` time-align `.arp(...)`?
     - Verify whether `reify(indices)` supports mini-notation strings like `"0 1 2 3"`, `"0 1 2 3 2 1"`, and random choice `"[0|1|2|3]*8"` (or `"0|1|2|3"`).
     - Verify how multi-octave chord stacks (`[c3,eb3,g3,c4,eb4,g4]`) interact with `_mod(i, haps.length)`.
2. **Spike S7 (`.slice` / `.splice` / `.chop` / `.loopAt` / `.fit`):**
   - Inspect `slice`, `splice`, `chop`, `loopAt`, `fit` (`@strudel/core/controls.mjs:3877-4025`) and `superdough`:
     - Exact chain ordering for `.slice(n, pat)`, `.splice(n, pat)`, `.chop(n)`, `.loopAt(bars)`, `.fit()`, `.bank(...)`, `.speed(...)`, `.velocity(...)`, and `.slow(loopBars)`.
     - Verify whether `.slice(n, ...)` or `.splice(n, ...)` throws or fails on built-in synths (like `sawtooth` offline fallback) — i.e., if `s("sawtooth").slice(8, "0 1 2")` sets `begin`/`end` on a synth, does `superdough` ignore `begin`/`end` harmlessly or fail?

Return a concise, implementation-ready summary (<= 45 lines).
