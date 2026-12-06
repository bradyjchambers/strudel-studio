# Phase P0 User Gate: Foundations Sign-Off

Welcome to Phase P0 completion of the Strudel Studio Overhaul! This checklist lets you verify that all foundational updates are fully in place and working smoothly before we merge `overhaul/p0-foundations` into `main` and proceed to Phase P1.

---

### What Changed From Your Perspective?
- **Visually & Acoustically Identical**: There are zero visual changes or audio regression. Everything looks and sounds exactly like it did before.
- **Robust Undo / Redo**: You can now undo and redo changes easily using standard keyboard shortcuts (`Ctrl+Z` / `Ctrl+Shift+Z` or `Cmd+Z` / `Cmd+Shift+Z`).
- **Smooth Knob Gestures**: Dragging sound knobs or sliders coalesces into a single undo step when you release.
- **Panel & App State Persistence**: Your open/closed panel states and app preferences are automatically remembered across reloads.

---

### Step-by-Step Verification Checklist

1. **Visual Baseline**: Open the app and verify it looks and sounds identical to before.
2. **Factory Project Playback**: Play a built-in project (e.g., *Berlin 909 Hypnotic Techno*) and confirm it sounds normal.
3. **Basic Editing**: Add a track, change some steps, and delete a track.
4. **Undo & Redo**: Press `Ctrl+Z` (or `Cmd+Z` on Mac) several times to undo each action step-by-step, then press `Ctrl+Shift+Z` (or `Cmd+Shift+Z` / `Ctrl+Y`) to redo them.
5. **Knob Coalescing**: Drag a sound knob smoothly from one value to another, release, and then press `Ctrl+Z` once — confirm the entire knob turn undoes in a single step.
6. **Scene & Panel Persistence**: Switch between Scenes (1–3), toggle some panels open and closed (Sound Browser / Code / FX Rack), and reload the page — confirm your edits and open/closed panel states are preserved.
7. **Export & Import**: Export your project to a file, make a quick edit, and import that file back to confirm it loads cleanly.

---

### Sign-Off
If all items check out smoothly, please reply **"approved"** so we can merge `overhaul/p0-foundations` into `main` and kick off Phase P1!
