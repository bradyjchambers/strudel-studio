# Brief: Phase P4 Spike S4 — SoundMap & Uzulang / EDM Library Research

## Goal
Inspect `@strudel/web` (`^1.4.0`), `superdough`, and the 4 sample manifests loaded in `src/engine/strudelRuntime.ts`:
- `https://raw.githubusercontent.com/felixroos/dough-samples/main/tidal-drum-machines.json`
- `https://raw.githubusercontent.com/felixroos/dough-samples/main/Dirt-Samples.json`
- `https://raw.githubusercontent.com/felixroos/dough-samples/main/piano.json`
- `https://raw.githubusercontent.com/felixroos/dough-samples/main/EmuSP12.json`

Also research User Note #3 (deeper modern EDM sounds in Strudel + Tidal Cycles / other Uzulangs).

## Questions to Answer
1. **Shape of `soundMap.get()` entries:** What are the keys, `data.type`, `data.samples` / variant counts, and bank naming convention (`<Bank>_<hit>`)?
2. **Preloading without unlocked `AudioContext`:** Inspect `samples()` in `node_modules/@strudel/web` / `superdough`. Can `samples(url)` run before `initAudio()` / user gesture so Explorer can hydrate live samples on mount, or does it require an AudioContext?
3. **Soundfonts & Wavetables:** Are General MIDI soundfonts (`gm_*` / `@strudel/soundfonts`) or wavetables (`wt_*`) bundled or auto-loaded in `@strudel/web@^1.4.0`?
4. **Catalog Validity Audit (G11):** Check which entries in `src/data/soundCatalog.ts` (`DRUM_BANKS`, `DRUM_HITS`, `DIRT_SAMPLES`, `SYNTH_VOICES`, including `vox`, `amen`, `breaks125`, `moog`, `piano`, `stab`, etc.) actually exist in the 4 manifests / built-in synths.
5. **User Note #3 Research:**
   - **Deeper modern EDM sound sources in Strudel:** What additional built-in or loadable Strudel sound sources exist (`@strudel/soundfonts` GM banks, `wt_*` wavetables, `supersaw`/FM/303/pluck synth recipes, community EDM packs via `samples('github:...')`, `zzfx`, `bytebeat`) and what would be needed to expose them in a future phase?
   - **Other Uzulangs / Tidal Cycles:** Concise feasibility summary of Tidal Cycles (Haskell/SuperDirt OSC desktop engine vs browser WebAudio) and other browser-runnable live-coding / Uzulang approaches (Strudel mini-notation, Tidal-syntax import/transpilation, OSC bridge).

## Deliverables
Write:
1. `docs/spikes/s4-soundmap-dump.json` (summarised manifest/soundMap inventory: counts, bank names, sample names, built-ins, soundfont/wavetable check, catalog validity audit).
2. `docs/spikes/s4-soundmap-report.md` (concise findings + Note #3 research memo, with a <=30-line executive summary at top).

Return a <=30-line summary of your findings.
