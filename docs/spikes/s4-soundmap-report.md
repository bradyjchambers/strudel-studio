# Spike S4 Report — Runtime `soundMap`, Manifests & Deeper EDM / Uzulang Research

## Executive Summary
1. **`soundMap` structure:** `soundMap` is a `nanostores` `map()` whose keys are **lowercased** (`rolandtr909_bd`). Values have `{ onTrigger, data }`, where `data.type` is `'synth'`, `'sample'` (`samples: string[] | Record<string, string[]>`), `'wavetable'`, or `'input'`.
2. **Preloading without `AudioContext` is safe:** `samples(url)` only fetches JSON and populates `soundMap` via `soundMap.setKey()`. `getAudioContext()` and `decodeAudioData()` are only called lazily when a sound triggers. `strudelRuntime.ts` can preload the 4 manifests on app mount before the user clicks Play.
3. **Soundfonts & Wavetables:** `@strudel/soundfonts` (`gm_*`) is **not** bundled or enabled in `@strudel/web@^1.4.0`. The wavetable DSP engine (`tables()`, `WavetableOscillatorProcessor`, 22 `Warpmode`s) **is** bundled, but zero `wt_*` assets are preloaded. Therefore, Explorer omits Soundfonts/Wavetables sections for P4.
4. **Live Inventory (707 manifest keys + built-ins):** `tidal-drum-machines.json` exposes **71 drum machine banks** (683 keys, all 10 catalog banks present). However, `felixroos/dough-samples/main/Dirt-Samples.json` only mirrors **9 sample folders** (`casio`, `crow`, `insect`, `wind`, `jazz`, `metal`, `east`, `space`, `numbers`), plus `piano.json` (`piano`: 29) and `EmuSP12.json` (14 unprefixed hits).
5. **G11 Dead Entries Confirmed:** 15 entries in `soundCatalog.ts` (`bass`, `bass3`, `jungbass`, `jvbass`, `moog`, `arpy`, `pluck`, `stab`, `rave`, `amen`, `breaks125`, `tabla`, `hand`, `vox`, `glitch`) do **not** exist in the 4 currently loaded manifests. Live `soundIndex` filtering removes dead entries when `sampleStatus === 'ready'`.

---

## User Note #3 Research — Deeper Modern EDM Sounds & Tidal Cycles / Uzulangs

### A. Unlocking Deeper Modern EDM Sounds in Strudel (Zero or Minimal New Deps)
1. **Why the sample library felt small:** `felixroos/dough-samples` `Dirt-Samples.json` is only a 9-folder subset, whereas `github:tidalcycles/Dirt-Samples` has 200+ classic folders (`amen`, `breaks125`, `moog`, `bass`, `stab`, `rave`, `tabla`, etc.). Adding `samples('github:tidalcycles/Dirt-Samples')` or curated EDM sample packs via `samples('github:...')` immediately expands the sample pool.
2. **Untapped Built-In `superdough` Synths & EDM DSP (already bundled today):**
   - **Synths:** `pulse` (PWM worklet), `goabd` (Goa/psytrance kick worklet), `sbd`, `bytebeat`, `zzfx` + `z_*` chiptune/noise generators, `user` (additive harmonics via `.partials()`/`.phases()`).
   - **Modern EDM Engine Controls already in `superdough`:** `supersaw` with `unison` (1–100) and `spread`; 8-operator FM matrix (`fmi`, `fmh`, `fmwave`, `fmattack..fmrelease`); `ftype('ladder')` Moog-style resonant filter; `djf` DJ filter; 9 distortion curves (`diode`, `chebyshev`, `fold`, etc.); `transient` shaper; and `duckorbit` sidechain ducking.
3. **Optional Future Expansion:** Adding `@strudel/soundfonts` (`registerSoundfonts()`) adds 125+ General MIDI instruments (`gm_piano`, `gm_synth_bass_1`, `gm_pad_warm`, etc.), and loading `github:tidalcycles/uzu-wavetables` enables `wt_*` wavetable synthesis.

### B. Other Uzulangs & Tidal Cycles Feasibility
- **Tidal Cycles (Haskell + SuperDirt OSC):** Cannot run natively inside a browser sandbox without either a local WebSocket-to-OSC desktop bridge (`strudel` <-> SuperDirt) or server-side execution.
- **Browser-Native Uzulang Support:** Strudel Studio already uses Strudel's JavaScript pattern engine and Tidal's mini-notation. Because `@strudel/transpiler` supports `tidal\`...\`` and custom language registration (`registerLanguage`), a future feature can support **importing/transpiling Tidal-style patterns** into Strudel JS, alongside the **`strudel.cc/#...` URL hash importer** from Note #2.
