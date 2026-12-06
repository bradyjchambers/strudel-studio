# STRUDEL STUDIO — Visual Algorithmic Groove Workstation

A DAW that uses **`@strudel/web`**. Functionality is delivered via a library/explorer in the left panel. A sound/scene sandbox in the center. Global, soft locked constants at the top, a sound inspector in the lower third, a code override station in the right panel and a modifier/manipulator library in the bottom. Hotkey functionality like undo, redo, clear, solo, mute, etc. are included. Web Midi interface included for live edits. A simple open-soure DAW UI running over Strudel. Fun to play with.

## Future Iterations

Working to add sound import functionality, midi controller support, and stage management/chaining.

## Quick Start

- **Windows 1-Click Launch:** Double-click **`Launch Strudel Studio.bat`**.
- **Terminal Launch:**
  ```powershell
  cd strudel-studio
  npm install
  npm run dev
  ```
- Open **`http://localhost:5173`** in Chrome or Edge.

## Architecture & Key Capabilities

1. **`@strudel/web` Engine (`src/engine/strudelRuntime.ts`)**:
   - Lazily initializes `initStrudel()` on first user gesture and prebakes official `felixroos/dough-samples` manifests (`tidal-drum-machines.json`, `Dirt-Samples.json`, `piano.json`, `EmuSP12.json`) with resilient fallback to built-in Strudel oscillators if offline.
   - Live parameter changes are throttled (`50ms` leading + trailing) into `evaluate()` for glitch-free knob sweeps while the clock is running.
   - Non-invasive `AudioContext.destination` tap drives the **real-time Spectrum / Oscilloscope analyzer** and **1-click `.webm` audio recorder (`REC`)**.

2. **5 Track Modes (`src/engine/compiler.ts`)**:
   - **DRUM (`s(...)`)**: Stamp drum hits (`bd`, `sd`, `cp`, `hh`, `oh`, `rim`, `lt`, `mt`, `ht`, `cb`, `rd`, `cr`) or Dirt Samples (`amen`, `jungbass`, `stab`, `vox`, etc.) with instant `.bank()` switching (`RolandTR909`, `RolandTR808`, `RolandTR707`, `LinnDrum`, `EmuSP12`, etc.).
   - **SCALE (`n(...).scale(...)`)**: Lock melodic patterns to the global Key & Scale (`C minor`, `F dorian`, `D minor pentatonic`, etc.).
   - **NOTE (`note(...)`)**: Chromatic piano pad stamping.
   - **CHORD (`note("[...]")`)**: Automatic polyphonic chord voicing expansion (`Cm9`, `Fm7`, `Abmaj7`, `G7`) + diatonic chord pads for the current key.
   - **RAW**: Direct Strudel code track.

3. **Step-Level Micro-Editing & Polyrhythms**:
   - Different step counts per track automatically create locked Strudel polyrhythms.
   - Click any step to toggle active/rest (`~`), or `Shift+Click` to inspect and adjust **Sample Variant (`:n`)**, **Ratchet (`*2..*8`)**, **Probability (`?10%..95%`)**, and **Cycle Alternation (`<a b c>`)**.
   - Built-in **Euclidean Rhythm Generator** (`k` pulses, `n` steps, `r` rotation) with 1-click **Bake to Steps**.

4. **Ableton-Style Device Chain & Signal LFOs (`~`)**:
   - Rotary knobs with vertical drag, `Shift` 10× fine-tuning, double-click reset, and **per-knob `~` LFO popover** compiling directly to `sine.range(min, max).slow(N)` / `perlin` / `rand`.
   - 6 horizontal modules: **Source/FM**, **Amp ADSR** (with live SVG curve), **Filter / 303 Acid Env / Vowel Formant**, **Drive / Lo-Fi**, **Space / Orbit Bus / `jux(rev)`**, and **Strudel Algorithmic Transformers** (`.fast`, `.slow`, `.rev`, `.palindrome`, `.degradeBy`, `.every(N, fn)`, `.sometimesBy(P, fn)`, `.off(time, +st)`).

5. **Scene Launcher & Live Code Inspector**:
   - Trigger up to 6 full arrangement scenes (`1–6` keys) or capture new snapshots (`+`).
   - Right drawer displays live compiled Strudel code, `Copy for strudel.cc`, `.strudel.js` export, and a **Live Code Override** mode (`Ctrl+Enter` to evaluate custom Strudel scripts).

## License & Credits

- **License:** Licensed under the **GNU Affero General Public License v3.0 or later (`AGPL-3.0-or-later`)** — see [LICENSE](./LICENSE).
- **Audio & Pattern Engine:** Powered by [Strudel (`@strudel/web`)](https://codeberg.org/uzu/strudel) (`AGPL-3.0-or-later`) by Felix Roos, Alex McLean, and contributors.
- **Runtime Sample Manifests:** Loaded at runtime from [`felixroos/dough-samples`](https://github.com/felixroos/dough-samples) (no audio samples are redistributed in this repository).
- **UI Libraries:** Built with React (`MIT`) and Lucide icons (`ISC`).
- **Disclaimer:** This is an independent community interface for Strudel and is not affiliated with or endorsed by any major DAW product.
