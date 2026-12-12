# Spike Report: P6 `.arp()` & `.slice/.splice/.chop/.loopAt/.fit()` Semantics (S6, S7)

## S6 — `.arp()` & Multi-Bar `.slow(loopBars)`
- **Mechanics (`@strudel/pattern/pattern.mjs:1054-1093`):** `collect()` groups congruent haps into `Hap<Hap[]>`. `arpWith` maps via `reify(func(v))` and flattens with `.innerJoin()` (`bindWhole((_, b) => b)`). `arp` selects `haps[_mod(i, haps.length)]` (safe wrap for out-of-range indices on multi-octave chord stacks).
- **Time alignment:** `bindWhole` queries `indices` in global cycle time (`1 cycle = 1 bar`). Therefore:
  - Place `.slow(loopBars)` **BEFORE** `.arp(indices)` so multi-bar chord progressions hold each chord across its full bar span while `.arp(indices)` runs at the per-bar grid rate (`stepsPerBar * arp.rate` hits/bar).
  - Place `.arp(indices)` **before** DSP/FX and user transforms (`.fast()`, `.slow()`, `.rev()`, `.every()`, `.sometimesBy()`, `.off()`).
- **Random mode:** `reify(indices)` uses Strudel mini-notation; `"[0|1|2|3]*N"` applies `.fast(N)` over random choice, yielding `N` random chord-tone picks per cycle.

## S7 — `.slice/.splice/.chop/.loopAt/.fit()` & Built-In Synths
- **`chop(n)` (`controls.mjs:3877-3892`):** Subdivides each hap into `{ begin: i/n, end: (i+1)/n }`. Place `.slow(loopBars)` or `.loopAt(bars)` after.
- **`slice(n, pat)` (`controls.mjs:3953-3971`):** Triggers slices `0..n-1` with timing from `pat`.
- **`splice(n, pat)` (`controls.mjs:3983-4003`):** Wraps `slice` and sets `speed: (cps / v._slices / hap.whole.duration) * (v.speed || 1), unit: 'c'`.
  - **Crucial rules:**
    1. When `loopBars > 1`, pass `"${sliceMini}".slow(${loopBars})` inside `.splice(n, ...)` and **omit** trailing `.slow(loopBars)` (otherwise `splice` reads un-slowed `hap.whole.duration` and plays `loopBars`x too fast).
    2. **Omit** `.speed(...)` when `.splice()`, `.fit()`, or `.loopAt()` is active so their auto-time-stretch speed isn't overwritten.
- **`fit()` (`controls.mjs:4014-4027`):** Must come **after** `.slow(loopBars)` so `hap.whole.duration` includes `loopBars`.
- **`loopAt(bars)` (`controls.mjs:3926-3936`):** Calls `.speed((1 / factor) * cps).unit('c').slow(factor)` internally; **omit** trailing `.slow(loopBars)` and `.speed(...)`.
- **Built-in synths (`superdough.mjs:450-596`):** Safe, no throw — synths ignore `begin`/`end`/`unit`.

## Locked `compileFrame()` Chain Order
1. Source + bank: `note(...)` / `n(...).scale(...)` / `s(...)` -> `.s(...)` / `.bank(...)`
2. Slicers: `.slice(n, pat)` / `.splice(n, loopBars > 1 ? "${pat}".slow(${loopBars}) : "${pat}")` / `.chop(n)`
3. Loop scaling & fit/arp: `.slow(loopBars)` (omit if `.splice` or `.loopAt` already handles it) -> `.fit()` or `.loopAt(bars)` -> `.arp(indices)`
4. DSP/Params & `.velocity(...)` (omit `.speed(...)` when `.splice`/`.fit`/`.loopAt` active)
5. User transforms (`.fast()`, `.slow()`, `.rev()`, `.palindrome()`, `.degradeBy()`, `.early()/late()`, `.every()`, `.sometimesBy()`, `.off()`)
