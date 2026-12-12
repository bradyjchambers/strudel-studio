# Phase P4 User Gate & Sound Research Summary

> **Audience:** The user (product driver / non-coder).
> **Goal:** Verify Phase P4 (Explorer, Sound Index, Flagging, Search & Favourites) and review the Spike S4 sound map research.

---

## 1. Phase P4 Click-Through Checklist

Follow this click-through script to verify all Phase P4 features in Strudel Studio:

1. **Live library loading on startup**
   - Open Strudel Studio and look at the left Explorer panel.
   - Confirm it loads 71 drum kits, drum hits, synths, and live samples from the sound manifests.
   - *(If your computer is offline, confirm the offline banner appears cleanly without locking up the app).*

2. **Role-aware recommendations**
   - Click on a **Bass** frame in your Scene.
   - Confirm the Explorer automatically switches to the **Bass** chip, putting ★ Best Fit Bass synths at the very top.
   - Click on a **Drums** frame -> confirm the Explorer switches to the **Drums** chip, putting ★ Drum kits at the very top.

3. **"Show all" toggle**
   - In the Explorer search/filter header, locate the **"Show all"** toggle.
   - **Off**: Sounds are cleanly grouped into sections sorted by **★ Best fit** -> **○ Compatible** -> **Other**.
   - **On**: Shows a flat, alphabetical list of every available sound source across the library.

4. **Instant search & `/` shortcut**
   - Press the **`/`** key anywhere outside a text box.
   - Confirm focus jumps straight into the Explorer search box.
   - Type `"909"` and confirm matching drum machines appear instantly.
   - Click the **×** button inside the search bar to clear your search.

5. **Favourites**
   - Click the heart icon (`♥`) on any sound row in the Explorer.
   - Confirm a pinned **`♥ Favorites`** section instantly appears at the top of the Explorer list.
   - Refresh or reload the page and confirm your starred favourite sounds are saved and remain pinned at the top.

6. **Preview & Use**
   - Click any sound row or the play button (`▶`) next to it to hear an immediate audio preview.
   - Double-click the sound row or click the **`Use`** button to apply the sound directly to your currently selected frame.

7. **Drag & Drop**
   - **Kit to Frame:** Drag a drum kit from the Explorer onto a Drums frame in the Scene to update its kit bank.
   - **Hit to Lane:** Drag an individual hit sound onto a specific lane inside a Drums frame to replace that lane's sound.
   - **Sound to `+ Add Frame`:** Drag any sound onto the **`+ Add Frame`** button at the bottom of the Scene to create a brand-new frame pre-configured with its best-fit role.
   - **Off-Role Drop:** Drag an off-role sound (e.g., a synth lead onto a Drums frame) and drop it. Confirm it is fully allowed, and a neutral **`off-role`** badge appears in the frame header.

8. **Progressions (Chord/Pad/Arp frames)**
   - Select a **Chords**, **Pad**, or **Arp** frame.
   - Confirm that **`Progressions`** appears right below your Favourites section in the Explorer.
   - Click **`▶`** to preview a chord progression or **`Use`** to fill the frame's steps with the progression.

---

## 2. Spike S4 & Note #3 Sound Research Summary

Our deep dive into `@strudel/web` sound manifests and audio capabilities (`docs/spikes/s4-soundmap-report.md`) revealed the following:

### Why the sample list felt smaller than expected
- The 4 default loaded manifests (`tidal-drum-machines.json`, piano, EmuSP12, etc.) successfully load **71 drum machine banks** (all 10 catalog banks) and 24 sample/drum folders.
- However, the mirrored `dough-samples` repository subset (`dough-samples/Dirt-Samples.json`) currently contains only 9 sample folders (`casio`, `crow`, `insect`, `wind`, `jazz`, `metal`, `east`, `space`, `numbers`), meaning 15 classic `Dirt-Samples` folders frequently cited in older Strudel examples (such as `amen`, `moog`, `bass`, `stab`, `rave`, `tabla`) are absent from that specific small mirror.
- Phase P4's robust sound index filters out these missing entries cleanly so users only browse active, working assets.

### How to unlock deeper modern EDM sounds in a future update
- **Full Dirt-Samples & Packs:** Loading the complete upstream `tidalcycles/Dirt-Samples` library or curated EDM sample packs via `samples('github:...')`.
- **Advanced Built-In Synths & DSP:** Harnessing built-in `superdough` engines already present in Strudel:
  - **Synths:** `pulse` (PWM), `goabd` (Goa/psytrance kick), `bytebeat`, `zzfx`, and `user` (additive harmonics).
  - **EDM Controls:** `supersaw` with adjustable `unison` (1–100) and `spread`; 8-operator FM (`fmi`, `fmh`, `fmwave`); Moog-style resonant ladder filter (`ftype('ladder')`); DJ filter (`djf`); 9 distortion curves; transient shaper; and `duckorbit` sidechain compression ducking.
  - **Future expansions:** `@strudel/soundfonts` for 125+ General MIDI instruments (`gm_*`) and wavetable synthesis (`wt_*`).

### Tidal Cycles & other Uzulangs in the browser
- **Tidal Cycles (Haskell + SuperDirt OSC):** Requires a running desktop SuperDirt bridge over OSC/WebSockets, so it cannot run natively inside a sandboxed browser without a helper daemon.
- **Browser-Native Alternative:** Because Strudel uses a JavaScript pattern engine and Tidal mini-notation, future browser-native features can support **direct Tidal syntax import/transpilation** into Strudel JS, alongside the existing **`strudel.cc/#...` share-link import** feature.

---
*Verified against Phase P4 automated test suite (18 test files, 160 tests passing) and multi-breakpoint browser layout reviews.*
